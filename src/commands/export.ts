import { resolve } from "node:path"
import { CliError, isCliError } from "@wirecat/cli-base"
import { annotate } from "@wirecat/cli-base/commands"
import type { NextStep } from "@wirecat/cli-base/standards"
import {
  answerEntity,
  baseContext,
  deadlineMargin,
  environmentOf,
  FETCH,
  type FolderEmail,
  itemOf,
  outputFor,
  positiveCount,
  refusedPlace,
  renderAnswer,
  runBudgetOf,
} from "@wirecat/cli-core"
import { type Quick, searchMail } from "@wirecat/cli-core/mail"
import { Command, Option } from "commander"
import * as v from "valibot"
import { configuration } from "../config.js"
import type { ExportFormat } from "../export/format.js"
import { doneIdKey, doneKey, openJournal } from "../export/journal.js"
import { type Written, writeBatch } from "../export/write.js"
import { IDENTITY } from "../identity.js"
import { serverId } from "../mail/locate.js"
import { DEFAULT_SYNC, providerFor } from "../providers.js"
import { openMailStore } from "../store.js"
import { closing, contextOf, openMail, refuseOffline, repeatable } from "./context.js"
import { foldersFor } from "./folders.js"
import { worded } from "./words.js"

const PAGE = 100
const FETCH_SLICE = 50

interface ExportFlags {
  format: ExportFormat
  outputDir: string
  folder?: string[]
  maxMessages?: number
  maxPages?: number
  resume?: boolean
  replace?: boolean
}

const mailExport = v.strictObject({
  address: v.string(),
  format: v.picklist(["mbox", "maildir"]),
  destination: v.string(),
  folders: v.array(v.string()),
  state: v.picklist(["partial", "complete"]),
  stopped: v.optional(v.picklist(["requests", "deadline", "cancelled", "limit"])),
  matched: v.number(),
  exported: v.number(),
  already_exported: v.number(),
  not_on_server: v.number(),
  not_located: v.number(),
  in_other_folders: v.number(),
  unreadable: v.number(),
  complete: v.boolean(),
  hint: v.optional(v.string()),
})

interface Pending {
  folder: string
  validity: string
  email: Pick<FolderEmail, "uid" | "receivedAt" | "read" | "flagged">
  /** Gmail's own id, by which the server was asked for it. */
  id?: string
}

export const exportLeaf = (): Command =>
  answerEntity(
    annotate(new Command("export"), {
      effects: FETCH,
      cooperative: true,
      partial: true,
      examples: [
        `${IDENTITY.command} personal messages export 'from:ann@example.com' --output-dir ~/mail-backup`,
        `${IDENTITY.command} personal messages export --folder INBOX --format maildir --output-dir ~/Maildir`,
        `${IDENTITY.command} personal messages export 'date>30d' --max-messages 500 --output-dir ~/mail-backup --resume`,
      ],
    }),
    "mail_export",
    mailExport,
  )
    .summary("write stored mail to mbox or Maildir files")
    .description(
      "copy the original messages of stored mail that match a query into mbox files (one per folder) or a Maildir++ " +
        "tree, for backup or for mu and notmuch. The store keeps text, not the original source, so each message is " +
        "read from the server again; the destination folder is private (mode 700, files 600)",
    )
    .argument("[query...]", "which stored mail: the same query as `search messages`; all of it if left out")
    .addOption(
      new Option("--format <format>", "mbox files or a Maildir++ tree").choices(["mbox", "maildir"]).default("mbox"),
    )
    .requiredOption(
      "--output-dir <dir>",
      "the folder to write the export into (not one file); made private if it does not exist",
    )
    .addOption(
      repeatable(
        "--folder <folder>",
        "only mail filed in this folder; repeat it for more (default: the folders sync reads)",
      ),
    )
    .option(
      "--max-messages <n>",
      "write at most this many messages in this run, newest first",
      positiveCount("--max-messages"),
    )
    .option(
      "--max-pages <pages>",
      "read messages in at most this many requests to the mail server; as many as fit the deadline if not given",
      positiveCount("--max-pages"),
    )
    .option("--resume", "go on with the export already in the folder, skipping what it holds")
    .option("--replace", "write into a folder that has something in it, over files of the same name")
    .addHelpText(
      "after",
      "\nWhat is written: the original bytes of each message, in each folder it is filed in, with its read and starred " +
        "state in the Maildir file name. A message the server no longer has is counted as not_on_server, one the " +
        "store has no UID for as not_located (sync again), and one filed only in folders this export does not read as " +
        "in_other_folders. Gmail files a message under All Mail and INBOX both: pass " +
        "--folder to export one. Without --resume or --replace a folder with something in it is refused.",
    )
    .action(async function (this: Command, query: string[], args: ExportFlags) {
      const context = contextOf(this)
      refuseOffline(context.flags)
      const address = context.settings.mailbox.address
      if (!address) throw new CliError("configuration_error", `profile ${context.profile} has no address`)
      if (args.resume && args.replace)
        throw new CliError("validation_error", "--resume and --replace cannot be used together", { param: "replace" })
      const destination = resolve(args.outputDir)
      if (refusedPlace(destination, IDENTITY, context.env))
        throw new CliError(
          "validation_error",
          `will not export into ${args.outputDir}: credential folders and the WireCat apps' folders are not written to`,
          { param: "output" },
        )
      const account = address.toLowerCase()
      const journal = await worded(context.profile, () =>
        openJournal({
          path: destination,
          format: args.format,
          account,
          mode: args.resume ? "resume" : args.replace ? "replace" : "new",
        }),
      )
      const budget = runBudgetOf(this, args.maxPages)
      const { backend } = await openMail(context, { canRetry: () => budget.take() === null })
      const result = await closing(backend, () =>
        baseContext(this, configuration.resolveSettings).run(async () => {
          const { mailbox } = context.settings
          const defaults = providerFor(address, mailbox.host)?.sync ?? DEFAULT_SYNC
          const folders = await foldersFor(args.folder, mailbox.folders, defaults, () => backend.folderList())
          const store = await openMailStore(context.env)
          environmentOf(this).trackCloseable?.(store)
          try {
            const stored = await store.accounts.storedAccount({ provider: "email", account }).catch(() => null)
            if (stored === null)
              throw new CliError(
                "not_found",
                `no mail is stored yet; run \`${IDENTITY.command} ${context.profile} sync\` first`,
              )
            const located = new Map<string, Map<string, Pending[]>>()
            /** Per folder, the UIDs whose mail is neither exported nor found yet: with none left, nobody is asked. */
            const unknown = new Map<string, Set<number>>()
            for (const folder of folders) {
              const searched = await backend.search?.(new Date(0), folder)
              const validity = searched?.validity
              if (!validity) continue
              const uids = searched.uids.map(Number)
              unknown.set(folder, new Set(uids.filter((uid) => !journal.done.has(doneKey(folder, validity, uid)))))
              const byMessage = new Map<string, Pending[]>()
              for (const email of await store.mail.folderEmails(stored.id, folder, validity)) {
                const list = byMessage.get(email.externalId)
                const entry = { folder, validity, email }
                if (list) list.push(entry)
                else byMessage.set(email.externalId, [entry])
              }
              located.set(folder, byMessage)
            }

            let matched = 0
            let already = 0
            let absent = 0
            let unreadable = 0
            let unlocated = 0
            let elsewhere = 0
            let exported = 0
            let stopped: "requests" | "deadline" | "cancelled" | "limit" | undefined
            let more = false
            let waiting: Pending[] = []
            const room = () =>
              args.maxMessages === undefined ? Number.POSITIVE_INFINITY : args.maxMessages - exported - waiting.length

            const flush = async (): Promise<boolean> => {
              while (waiting.length > 0) {
                const reason = budget.take()
                if (reason) {
                  stopped = reason
                  return false
                }
                const slice = waiting.slice(0, FETCH_SLICE)
                waiting = waiting.slice(FETCH_SLICE)
                const items: Quick[] = slice.map(({ folder, email }) => ({
                  uid: String(email.uid),
                  folder,
                  receivedAt: new Date(email.receivedAt ?? 0).toISOString(),
                }))
                const raws = await backend.fetchRaw(items)
                const byFolder = new Map<string, Written[]>()
                for (const [at, entry] of slice.entries()) {
                  const raw = raws[at]
                  if (!(raw instanceof Uint8Array)) {
                    if (isCliError(raw) && raw.code === "not_found") absent++
                    else unreadable++
                    continue
                  }
                  const group = byFolder.get(entry.folder) ?? []
                  group.push({
                    folder: entry.folder,
                    validity: entry.validity,
                    uid: entry.email.uid,
                    receivedAt: entry.email.receivedAt,
                    read: entry.email.read,
                    flagged: entry.email.flagged,
                    raw,
                    ...(entry.id === undefined ? {} : { id: entry.id }),
                  })
                  byFolder.set(entry.folder, group)
                }
                for (const [folder, batch] of byFolder) {
                  const [first] = batch
                  if (!first) continue
                  await writeBatch(
                    args.format,
                    destination,
                    journal,
                    folder,
                    first.validity,
                    batch,
                    Boolean(args.replace),
                  )
                  exported += batch.length
                }
              }
              return true
            }

            // A lookup is no request of --max-pages: with a limit of 1 no message would ever be read after it.
            const late = () => {
              const { deadline, signal } = context.environment
              const end = deadline?.()
              if (signal?.aborted) return "cancelled"
              return end && Date.now() > end.endsAt - deadlineMargin(end) ? "deadline" : undefined
            }

            /** Gmail's mail has no UID in the store, but the server finds it by its own id. False: no time is left. */
            const findOnServer = async (ids: string[]): Promise<boolean> => {
              const { writes } = backend
              if (!writes) return true
              for (const folder of folders) {
                const known = located.get(folder) ?? new Map<string, Pending[]>()
                located.set(folder, known)
                const emailIds = ids.filter(
                  (id) => serverId(id) && !known.has(id) && !journal.doneIds.has(doneIdKey(folder, id)),
                )
                const left = unknown.get(folder)
                if (emailIds.length === 0 || !left?.size) continue
                stopped = late()
                if (stopped) return false
                const { validity, uids } = await writes.locate(folder, { emailIds })
                for (const [id, uid] of uids) {
                  left.delete(uid)
                  const email = await store.mail.email(stored.id, id)
                  if (email === null) continue
                  const { receivedAt, read, flagged } = email
                  known.set(id, [{ folder, validity, id, email: { uid, receivedAt, read, flagged } }])
                }
              }
              return true
            }

            /** Why a matched email has nothing to read: every one is counted, so none is left out unsaid. */
            const countUnread = async (id: string) => {
              const email = await store.mail.email(stored.id, id)
              if (!email?.mailboxes.some(({ externalId, kind }) => kind === null && folders.includes(externalId)))
                elsewhere++
              else if (serverId(id)) absent++
              else unlocated++
            }

            const text = query.join(" ")
            let offset = 0
            selecting: for (;;) {
              const page = text
                ? await searchMail(
                    store,
                    { provider: "email", account },
                    {
                      text,
                      limit: PAGE,
                      offset,
                      mailAccount: account,
                      newest: true,
                    },
                  )
                : await (async () => {
                    const rows = await store.mail.emails({ accountId: stored.id, limit: PAGE + 1, offset })
                    return {
                      items: rows.slice(0, PAGE).map(({ externalId }) => ({ id: externalId })),
                      hasMore: rows.length > PAGE,
                      nextOffset: offset + PAGE,
                    }
                  })()
              if (!(await findOnServer(page.items.map(({ id }) => id)))) {
                more = true
                break
              }
              for (const hit of page.items) {
                matched++
                const before = folders.filter((folder) => journal.doneIds.has(doneIdKey(folder, hit.id)))
                already += before.length
                if (!before.length && !folders.some((folder) => located.get(folder)?.has(hit.id)))
                  await countUnread(hit.id)
                for (const folder of folders) {
                  for (const entry of located.get(folder)?.get(hit.id) ?? []) {
                    if (journal.done.has(doneKey(entry.folder, entry.validity, entry.email.uid))) {
                      already++
                      continue
                    }
                    if (room() <= 0) {
                      stopped = "limit"
                      more = true
                      break selecting
                    }
                    waiting.push(entry)
                  }
                }
                if (waiting.length >= FETCH_SLICE && !(await flush())) {
                  more = true
                  break selecting
                }
              }
              if (!page.hasMore) break
              offset = page.nextOffset ?? offset + PAGE
            }
            if ((stopped === undefined || stopped === "limit") && !(await flush())) more = true
            if (stopped) more = true
            return { folders, matched, already, absent, unlocated, elsewhere, unreadable, exported, stopped, more }
          } finally {
            await store.close()
          }
        }),
      )
      const partial = result.more
      const next: NextStep[] = partial
        ? [
            {
              kind: "command",
              step: "mail.messages.export",
              command: "messages export",
              args: {
                query: query.join(" ") || undefined,
                format: args.format,
                output_dir: args.outputDir,
                resume: true,
                ...(args.folder?.length ? { folder: args.folder } : {}),
                ...(args.maxMessages === undefined ? {} : { max_messages: args.maxMessages }),
              },
              why:
                result.stopped === "limit"
                  ? `the run wrote the ${args.maxMessages} messages --max-messages allows; --resume writes the next ones`
                  : "the export stopped before its end to answer in time; --resume goes on from where it stopped",
              safe_to_auto_execute: false,
            },
          ]
        : []
      const hint = partial
        ? result.stopped === "limit"
          ? "more messages match; run it again with --resume to write the next ones"
          : "run it again with --resume to go on"
        : result.unreadable > 0
          ? `${result.unreadable} messages could not be read; --resume tries them again`
          : result.unlocated > 0
            ? `the store has no place on the server for ${result.unlocated} messages; run sync --rescan, then this again with --resume`
            : result.elsewhere > 0
              ? `${result.elsewhere} matching messages are in other folders; name those with --folder to export them`
              : undefined
      const issues = [
        ...(result.unreadable > 0
          ? [{ code: "outcome_unknown" as const, reason: "mail.export-unreadable", source: "export" }]
          : []),
        ...(result.unlocated > 0
          ? [{ code: "outcome_unknown" as const, reason: "mail.export-not-located", source: "export" }]
          : []),
        ...(result.stopped && result.stopped !== "limit"
          ? [
              {
                code: ({ requests: "rate_limited", deadline: "timeout", cancelled: "cancelled" } as const)[
                  result.stopped
                ],
                reason: `budget.${result.stopped}`,
                source: "export",
              },
            ]
          : []),
      ]
      renderAnswer(
        this,
        outputFor(this),
        itemOf(
          {
            address: account,
            format: args.format,
            destination,
            folders: result.folders,
            state: partial ? "partial" : "complete",
            ...(result.stopped ? { stopped: result.stopped } : {}),
            matched: result.matched,
            exported: result.exported,
            already_exported: result.already,
            not_on_server: result.absent,
            not_located: result.unlocated,
            in_other_folders: result.elsewhere,
            unreadable: result.unreadable,
            complete: !partial && issues.length === 0,
            ...(hint ? { hint } : {}),
          },
          { next, meta: { complete: !partial && issues.length === 0, ...(issues.length ? { issues } : {}) } },
        ),
      )
    })
