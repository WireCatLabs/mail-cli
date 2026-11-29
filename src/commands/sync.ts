import { CliError } from "@wirecat/cli-base"
import { annotate } from "@wirecat/cli-base/commands"
import { timezoneOf, zonedMoment } from "@wirecat/cli-base/query"
import type { NextStep } from "@wirecat/cli-base/standards"
import {
  answerEntity,
  answerLocally,
  baseContext,
  environmentOf,
  FETCH,
  itemOf,
  type MessageStore,
  outputFor,
  positiveCount,
  runBudgetOf,
} from "@wirecat/cli-core"
import {
  type MailSyncResult,
  mailAccountKey,
  SEARCH_REFUSED,
  scoreSenders,
  storedMailRuleSet,
  syncMail,
  syncMailServer,
} from "@wirecat/cli-core/mail"
import { Command } from "commander"
import * as v from "valibot"
import { configuration, DEFAULT_SYNC_SINCE, SYNC_WINDOW } from "../config.js"
import { IDENTITY } from "../identity.js"
import { knownAges, lookUpAges, rdapDeps } from "../mail/domain-age.js"
import { rethreadStored } from "../mail/rethread.js"
import { gmailAliases, readSendAs } from "../mail/send-as.js"
import { DEFAULT_SYNC, providerFor, type SyncFolders } from "../providers.js"
import { openMailStore } from "../store.js"
import { closing, contextOf, credentialOf, oauthKindOf, openMail, refuseOffline, repeatable } from "./context.js"
import { serverAccess } from "./server-search.js"

const DAY_MS = 86_400_000
const WINDOW_DAYS: Record<string, number> = { d: 1, w: 7, y: 365 }

interface SyncFlags {
  query?: string
  sinceTime?: string
  maxMessages?: number
  maxPages?: number
  folder?: string[]
  rescan?: boolean
  attachments?: boolean
  maxAttachmentMb?: number
}

const MB = 1024 * 1024

/** A time without a zone is read in `zone`, and a date alone starts at its local midnight (WC-TIME-3, WC-TIME-5). */
/** --timeout sets the request cap and --max-pages can only lower it, so a high --max-pages can look ignored. */
const stoppedText = (stopped: string | undefined, budget: { limit: number | null }) =>
  (stopped === "requests" || stopped === "deadline") && budget.limit !== null
    ? `the run stopped at its cap of ${budget.limit} requests (--timeout sets it, --max-pages only lowers it); `
    : ""

/** Without `--since-time`, the profile's `sync_since`: a window back from now, or a date read as `--since-time` is. */
export const sinceOf = (
  value: string | undefined,
  zone: string,
  now: number,
  setting: string = DEFAULT_SYNC_SINCE,
): Date => {
  if (value !== undefined) return momentOf(value, zone, now, "--since-time")
  const window = SYNC_WINDOW.exec(setting)
  if (!window) return momentOf(setting, zone, now, "sync_since")
  return new Date(now - Number(window[1]) * (WINDOW_DAYS[window[2] as string] ?? 1) * DAY_MS)
}

const momentOf = (value: string, zone: string, now: number, name: "--since-time" | "sync_since"): Date => {
  const refuse = () =>
    new CliError("validation_error", `${name} takes an ISO date or timestamp in the past`, {
      param: name === "--since-time" ? "since-time" : "sync_since",
    })
  let since: number
  try {
    since = zonedMoment(value, zone, { start: 0, end: value.length })
  } catch (error) {
    if (error instanceof CliError) throw refuse()
    throw error
  }
  if (since > now) throw refuse()
  return new Date(since)
}

const BUDGET_CODES = { requests: "rate_limited", deadline: "timeout", cancelled: "cancelled" } as const

/** What the run left out, so `meta.complete` is false whenever any of it is there (WC-OUT-7). */
const issuesOf = (report: MailSyncResult) => [
  ...(report.unreadable?.length
    ? [{ code: "invalid_response" as const, reason: "mail.unreadable", source: "sync" }]
    : []),
  ...(report.deletionsSkipped
    ? [{ code: "outcome_unknown" as const, reason: "mail.deletions-skipped", source: "sync" }]
    : []),
  ...(report.stopped
    ? [{ code: BUDGET_CODES[report.stopped], reason: `budget.${report.stopped}`, source: "sync" }]
    : []),
  ...(report.refusedFolders?.length
    ? [{ code: "provider_error" as const, reason: SEARCH_REFUSED, source: "sync" }]
    : []),
]

/** Gmail's "send as" aliases, for a profile signed in to Google; an app password cannot call the Gmail API. */
const sendAsOf = async (context: ReturnType<typeof contextOf>, store: MessageStore, address: string) => {
  const { mailbox } = context.settings
  if (mailbox.auth !== "oauth" || oauthKindOf(mailbox) !== "google") return undefined
  const { credential } = await credentialOf(context)
  return gmailAliases(store, mailAccountKey(address), async () => {
    const login = await credential.login()
    if (!("accessToken" in login)) return []
    return readSendAs(login.accessToken, context.environment.fetch, context.environment.signal)
  })
}

/** The provider's folders by role (INBOX and Sent, All Mail on Gmail), unless the profile or `--folder` names some. */
export const foldersFor = async (
  explicit: string[] | undefined,
  configured: string[] | undefined,
  defaults: Pick<SyncFolders, "roles" | "otherwise">,
  list: () => Promise<{ path: string; role: string | null }[]>,
): Promise<string[]> => {
  if (explicit?.length) return explicit
  if (configured?.length) return configured
  const found = await list()
  const chosen = found.filter((folder) => folder.role && defaults.roles.includes(folder.role)).map(({ path }) => path)
  return chosen.length ? chosen : [defaults.otherwise]
}

const mailSync = v.strictObject({
  address: v.string(),
  /** With --query: what the server was asked. Such a run reads no window and no folder list of its own. */
  query: v.optional(v.string()),
  since: v.optional(v.string()),
  timezone: v.string(),
  folders: v.optional(v.array(v.string())),
  state: v.picklist(["partial", "complete"]),
  stopped: v.optional(v.picklist(["requests", "deadline", "cancelled", "limit"])),
  requests: v.number(),
  listed: v.number(),
  saved: v.number(),
  already_stored: v.number(),
  deleted: v.number(),
  complete: v.boolean(),
  remaining: v.number(),
  /** With --rescan: stored emails moved to the thread their References name. */
  rethreaded: v.optional(v.number()),
  unreadable: v.number(),
  /** Stored rules this build cannot read, left out of the run; a newer mail or memo may read them and decide otherwise. */
  rules_unread: v.optional(v.number()),
  /** What it does not know of them, such as `condition label`. */
  rules_unread_why: v.optional(v.array(v.string())),
  deletions_skipped: v.optional(v.string()),
  /** Folders whose server refused SEARCH: nothing of them was read, moved or marked deleted. */
  refused_folders: v.optional(v.array(v.string())),
  /**
   * Emails a server search stored text-first: read whole this run, still waiting for a later run, and given up on
   * because the server no longer gives them where they were stored (they stay readable without their attachments).
   */
  partial_emails: v.optional(v.strictObject({ completed: v.number(), left: v.number(), stuck: v.number() })),
  /** Senders scored from the stored mail, at most once a day; search ranks those with signs of fraud lower. */
  senders: v.optional(
    v.strictObject({ scored: v.number(), demoted: v.number(), domains_looked_up: v.number(), failed: v.number() }),
  ),
  /**
   * A Gmail OAuth profile: the "send as" aliases counted as the owner's beside `aliases`, and why Gmail's list could not
   * be read this run, when it could not; the list read last is used then.
   */
  send_as: v.optional(v.strictObject({ aliases: v.number(), unread: v.optional(v.string()) })),
  hint: v.optional(v.string()),
})

export const syncCommand = (): Command =>
  answerEntity(
    annotate(new Command("sync"), {
      effects: FETCH,
      // The run stops on its own before its deadline, keeps what it read and says how to go on (WC-LIFE-16).
      cooperative: true,
      partial: true,
      examples: [
        `${IDENTITY.command} personal sync`,
        `${IDENTITY.command} personal sync --since-time 2026-10-01 --max-messages 200`,
        `${IDENTITY.command} personal sync --folder INBOX`,
        `${IDENTITY.command} personal sync --query 'invoice from:ann@example.com'`,
      ],
    }),
    "mail_sync",
    mailSync,
  )
    .description("read mail from the server into the shared store; mail already stored is skipped")
    .option(
      "--query <query>",
      "store only what the server finds for this search query, as search messages shows it; takes no other option",
    )
    .option(
      "--since-time <time>",
      "only mail received since this date or time; a date alone starts at local midnight, a time without a zone is local (default: the profile's sync_since, else 30d)",
    )
    .option(
      "--max-messages <n>",
      "save at most this many new emails in this run, newest first",
      positiveCount("--max-messages"),
    )
    .option(
      "--max-pages <pages>",
      "at most this many requests to the mail server in this run; as many as fit the deadline if not given",
      positiveCount("--max-pages"),
    )
    .addOption(
      repeatable(
        "--folder <folder>",
        "a folder to read; repeat it for more (default: the profile's folders, else INBOX and Sent; All Mail on Gmail)",
      ),
    )
    .option("--attachments", "read attachments into the search index this run, whatever the profile's read_attachments")
    .option("--no-attachments", "read no attachment this run; each is stored with its name and size, without text")
    .option(
      "--max-attachment-mb <mb>",
      "the largest attachment to read this run, in MB (default: the profile's max_attachment_mb, else 10)",
      positiveCount("--max-attachment-mb"),
    )
    .option(
      "--rescan",
      "list the whole window again; also moves stored replies into their thread where the server has no thread ids",
    )
    .action(async function (this: Command, args: SyncFlags) {
      if (args.query !== undefined) return syncByQuery(this, args.query)
      const context = contextOf(this)
      refuseOffline(context.flags)
      const address = context.settings.mailbox.address
      if (!address) throw new CliError("configuration_error", `profile ${context.profile} has no address`)
      const zone = timezoneOf()
      const since = sinceOf(args.sinceTime, zone, Date.now(), context.settings.mailbox.syncSince)
      const { signal } = environmentOf(this)
      const budget = runBudgetOf(this, args.maxPages)
      // A retry is a request of the budget; openMail keeps it from ending after the deadline.
      const { backend } = await openMail(context, { canRetry: () => budget.take() === null })
      const { report, rethreaded, unreadable, senders, sendAs } = await closing(backend, () =>
        baseContext(this, configuration.resolveSettings).run(async () => {
          const { mailbox } = context.settings
          const defaults = providerFor(address, mailbox.host)?.sync ?? DEFAULT_SYNC
          const folders = await foldersFor(args.folder, mailbox.folders, defaults, () => backend.folderList())
          const store = await openMailStore(context.env)
          environmentOf(this).trackCloseable?.(store)
          try {
            // The stored rules, as memo passes them: the saved position holds their fingerprint, so both must agree.
            const { rules, unreadable } = await storedMailRuleSet(store, { address })
            const sendAs = await sendAsOf(context, store, address)
            const addresses = [...new Set([...(mailbox.aliases ?? []), ...(sendAs?.aliases ?? [])])]
            const report = await syncMail(backend, store, {
              account: { address, mode: defaults.mode ?? "imap", folders, rules, addresses },
              since,
              ages: knownAges(context.env),
              budget,
              ...(args.maxMessages === undefined ? {} : { max: args.maxMessages }),
              ...(args.rescan ? { rescan: true } : {}),
              attachments: {
                read: args.attachments ?? mailbox.attachments.read,
                maxBytes: (args.maxAttachmentMb ?? mailbox.attachments.maxMb) * MB,
              },
              ...(signal ? { signal } : {}),
            })
            const key = mailAccountKey(address)
            const rethreaded =
              args.rescan && !report.stopped
                ? await rethreadStored(backend, store, key, folders, since, () => budget.take() === null)
                : undefined
            const endsAt = context.environment.deadline?.()?.endsAt
            const senders = report.stopped
              ? undefined
              : await scoreSenders(
                  store,
                  address,
                  {
                    known: () => knownAges(context.env),
                    // A registry that does not answer leaves the domain unaged; the sync still succeeds.
                    lookUp: (domains) =>
                      lookUpAges(context.env, domains, rdapDeps(context.environment.rdap), endsAt).catch(() => ({
                        looked: 0,
                        failed: domains.length,
                      })),
                  },
                  Date.now(),
                  rules,
                )
            return { report, rethreaded, unreadable, senders, sendAs }
          } finally {
            await store.close()
          }
        }),
      )
      const issues = [
        ...issuesOf(report),
        ...(unreadable.length
          ? [{ code: "configuration_error" as const, reason: "mail.rules-unreadable", source: "rules" }]
          : []),
      ]
      // cli-core reports a run its `max` cut short as incomplete with what it left, but with no reason.
      const limited =
        args.maxMessages !== undefined && !report.complete && !report.stopped && report.saved >= args.maxMessages
      const stopped = report.stopped ?? (limited ? "limit" : undefined)
      const unthreaded = rethreaded !== undefined && !rethreaded.complete
      const partial =
        (report.state ?? (report.complete ? "complete" : "partial")) === "partial" || limited || unthreaded
      const moved = report.saved + report.alreadyStored + report.skipped + report.envelopes > 0 || unthreaded
      const timeout = this.optsWithGlobals<{ timeout?: string }>().timeout
      const refused = report.refusedFolders ?? []
      const next: NextStep[] =
        partial && moved && refused.length === 0
          ? [
              {
                kind: "command",
                step: "mail.sync",
                command: "sync",
                args: Object.fromEntries(
                  Object.entries({
                    since_time: args.sinceTime,
                    max_messages: args.maxMessages,
                    max_pages: args.maxPages,
                    timeout,
                    folder: args.folder?.length ? args.folder : undefined,
                    rescan: unthreaded ? true : undefined,
                    max_attachment_mb: args.maxAttachmentMb,
                  }).filter(([, value]) => value !== undefined),
                ),
                why: limited
                  ? `the run saved the ${args.maxMessages} new emails --max-messages allows and left ${report.remaining ?? 0}; running it again saves the next ones`
                  : unthreaded
                    ? "the run stopped while it moved stored replies into their threads; --rescan again goes on"
                    : args.rescan
                      ? "the rescan stopped before its end; this command without --rescan goes on from where it stopped"
                      : "the sync stopped before its end to answer in time; running it again goes on from where it stopped",
                safe_to_auto_execute: true,
              },
            ]
          : []
      const hint = !partial
        ? undefined
        : refused.length
          ? `the server refused to search ${refused.join(", ")}; nothing there was read or marked deleted — run sync again later, or name the other folders with --folder`
          : limited
            ? `${report.remaining ?? 0} new emails are left; run sync again to save the next ${args.maxMessages}`
            : moved
              ? `${stoppedText(stopped, budget)}${args.rescan ? "run sync again WITHOUT --rescan to continue: --rescan starts over from the newest mail" : "run sync again to continue"}; ${IDENTITY.command} ${context.profile} status shows how far it is`
              : "this run moved nothing on: raise --timeout or --max-pages, then run sync again"
      answerLocally(
        this,
        outputFor(this),
        itemOf(
          {
            address: report.account,
            since: report.since,
            timezone: zone,
            folders: report.coverage?.folders ?? [],
            state: partial ? "partial" : "complete",
            ...(stopped ? { stopped } : {}),
            requests: report.requests ?? 0,
            listed: report.listed,
            saved: report.saved,
            already_stored: report.alreadyStored,
            deleted: report.deleted,
            complete: report.complete,
            remaining: report.remaining ?? 0,
            ...(rethreaded ? { rethreaded: rethreaded.moved } : {}),
            unreadable: report.unreadable?.length ?? 0,
            ...(unreadable.length
              ? {
                  rules_unread: unreadable.length,
                  rules_unread_why: [...new Set(unreadable.map(({ why }) => why))],
                }
              : {}),
            ...(report.deletionsSkipped ? { deletions_skipped: report.deletionsSkipped } : {}),
            ...(refused.length ? { refused_folders: refused } : {}),
            ...(report.partial ? { partial_emails: report.partial } : {}),
            ...(sendAs
              ? { send_as: { aliases: sendAs.aliases.length, ...(sendAs.unread ? { unread: sendAs.unread } : {}) } }
              : {}),
            ...(senders
              ? {
                  senders: {
                    scored: senders.scored,
                    demoted: senders.demoted,
                    domains_looked_up: senders.looked,
                    failed: senders.failed,
                  },
                }
              : {}),
            ...(hint ? { hint } : {}),
          },
          {
            next,
            meta: {
              complete: report.complete && issues.length === 0,
              ...(issues.length ? { issues } : {}),
              timezone: zone,
              window: { since: since.toISOString() },
            },
          },
        ),
      )
    })

const FAILED = {
  rate_limited: { code: "rate_limited", reason: "search.server-rate-limited" },
  search_failed: { code: "provider_unavailable", reason: "search.server-failed" },
  time_or_abort_bound: { code: "timeout", reason: "search.server-timeout" },
} as const

/**
 * `sync --query`: the server's search, asked as `search messages` asks it, and what it finds stored. The search shows
 * these finds without storing them and names this command for that.
 */
const syncByQuery = async (command: Command, query: string) => {
  const typed = command.options.filter((option) => command.getOptionValueSource(option.attributeName()) === "cli")
  if (typed.some((option) => option.attributeName() !== "query"))
    throw new CliError("validation_error", "--query takes no other sync option", { param: "query" })
  if (!query.trim()) throw new CliError("validation_error", "--query needs a search query", { param: "query" })
  const context = contextOf(command)
  refuseOffline(context.flags)
  const address = context.settings.mailbox.address
  if (!address) throw new CliError("configuration_error", `profile ${context.profile} has no address`)
  const zone = timezoneOf()
  const { signal } = environmentOf(command)
  const deadline = context.environment.deadline?.()
  const { report } = await baseContext(command, configuration.resolveSettings).run(async () => {
    const store = await openMailStore(context.env)
    environmentOf(command).trackCloseable?.(store)
    try {
      return await syncMailServer(store, mailAccountKey(address), serverAccess(command), {
        text: query,
        timeMs: 60_000,
        ...(deadline ? { deadline } : {}),
        ...(signal ? { signal } : {}),
      })
    } finally {
      await store.close()
    }
  })
  const issues = [
    ...[...new Set(report.failed.map(({ reason }) => reason))].map((reason) => ({ ...FAILED[reason], source: "sync" })),
    ...(report.partial ? [{ code: "outcome_unknown" as const, reason: "search.server-partial", source: "sync" }] : []),
  ]
  const next: NextStep[] = report.partial
    ? [
        {
          kind: "command",
          step: "mail.sync",
          command: "sync",
          args: {},
          why: `${report.partial} big emails were stored from their first bytes; a full sync reads them whole`,
          safe_to_auto_execute: true,
        },
      ]
    : []
  answerLocally(
    command,
    outputFor(command),
    itemOf(
      {
        address,
        query,
        timezone: zone,
        state: report.complete ? "complete" : "partial",
        requests: report.calls,
        listed: report.returned,
        saved: report.new,
        already_stored: report.returned - report.new,
        deleted: 0,
        complete: report.complete,
        remaining: 0,
        unreadable: 0,
        ...(report.complete
          ? {}
          : { hint: "the server answered in part; run the same sync --query again, or a full sync" }),
      },
      {
        next,
        meta: {
          complete: report.complete && issues.length === 0,
          ...(issues.length ? { issues } : {}),
          timezone: zone,
        },
      },
    ),
  )
}
