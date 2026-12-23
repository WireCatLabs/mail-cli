import { CliError } from "@wirecat/cli-base"
import { annotate } from "@wirecat/cli-base/commands"
import {
  answerEntity,
  baseContext,
  bufferedInput,
  environmentOf,
  itemOf,
  levelFor,
  newOperationId,
  outputFor,
  ownerOnlyOption,
  REMOTE_WRITE,
  readUpload,
  renderAnswer,
} from "@wirecat/cli-core"
import { htmlToText } from "@wirecat/cli-core/mail"
import { Command } from "commander"
import * as v from "valibot"
import { configuration, SEND_OTHERS_KEY } from "../config.js"
import { IDENTITY } from "../identity.js"
import {
  type Draft,
  forgotAttachment,
  forwardSubject,
  messageIdFor,
  originalOf,
  type Person,
  peopleOf,
  quoted,
  referencesOf,
  replyCopies,
  replyPeople,
  replySubject,
} from "../mail/compose.js"
import { everyone, fetchOriginal, type Outgoing, othersOf, type Sending, type Sent, sendOut } from "../mail/send.js"
import { DEFAULT_SYNC, providerFor } from "../providers.js"
import { contextOf, repeatable } from "./context.js"
import { foldersFor } from "./folders.js"
import { type Opened, organising, writeSchema } from "./organising.js"

const OPERATION_ID = /^-?[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/

interface SendFlags {
  to?: string[]
  cc?: string[]
  bcc?: string[]
  subject?: string
  file?: string[]
  replyTo?: string
  replyAll?: boolean
  html?: boolean
  operationId?: string
  allowAnyFile?: boolean
  dryRun?: boolean
}

export const mailSend = v.looseObject({
  sent: v.boolean(),
  already_sent: v.optional(v.boolean()),
  operation_id: v.string(),
  message_id: v.string(),
  from: v.string(),
  to: v.array(v.string()),
  cc: v.array(v.string()),
  bcc: v.array(v.string()),
  subject: v.string(),
  attachments: v.array(v.strictObject({ name: v.string(), bytes: v.number() })),
  text_chars: v.number(),
  html_chars: v.optional(v.number()),
  html: v.optional(v.boolean()),
  reply_to: v.optional(v.array(v.string())),
  accepted: v.optional(v.number()),
  rejected: v.optional(v.number()),
  refused: v.optional(v.array(v.string())),
  sent_copy: v.optional(v.nullable(v.string())),
  stored: v.optional(v.boolean()),
  marked_original: v.optional(v.nullable(v.boolean())),
  hint: v.optional(v.string()),
  writes: v.optional(v.array(writeSchema)),
})

export const operationIdOf = (given: string | undefined) => {
  if (given === undefined) return newOperationId()
  if (!OPERATION_ID.test(given))
    throw new CliError("validation_error", "--operation-id is the operation_id an outcome_unknown answer named", {
      param: "operation-id",
    })
  return given
}

/** The owner's own addresses: the profile's address and a login that is an address too. */
export const ownerOf = (opened: Opened, command: Command): Set<string> => {
  const { mailbox } = contextOf(command).settings
  return new Set(
    [mailbox.address, mailbox.login]
      .filter((one): one is string => typeof one === "string" && one.includes("@"))
      .map((one) => one.toLowerCase())
      .concat(opened.mailbox.key.account),
  )
}

const sendingOf = (opened: Opened, command: Command): Sending => {
  const { settings, environment } = contextOf(command)
  const address = opened.mailbox.key.account
  const provider = providerFor(address, settings.mailbox.host)
  return {
    mailbox: opened.mailbox,
    backend: opened.backend,
    guard: opened.guard,
    profile: opened.profile,
    env: opened.env,
    owner: ownerOf(opened, command),
    aliases: settings.mailbox.aliases ?? [],
    savesSent: provider?.smtp.savesSent === true,
    syncFolders: async () => {
      const defaults = provider?.sync ?? DEFAULT_SYNC
      const folders = await foldersFor(undefined, settings.mailbox.folders, defaults, () => opened.mailbox.folders())
      return { folders, mode: defaults.mode ?? "imap" }
    },
    warn: (message, stores) =>
      outputFor(command).renderer.warn(
        stores ? `${message}; \`${IDENTITY.command} ${opened.profile} ${stores}\` stores it` : message,
      ),
    agentWithoutOthers: environmentOf(command).agent !== undefined && !othersSetInConfig(command),
    ...(environment.sendClock ? { clock: environment.sendClock } : {}),
  }
}

/** Only the config file opens mail to others for an agent: an `mcp serve --permission` level arrives as a flag. */
const othersSetInConfig = (command: Command): boolean => {
  const { settings } = baseContext(command, configuration.resolveSettings)
  const { key } = levelFor(settings.permissions, SEND_OTHERS_KEY, configuration.permissions?.defaults ?? {})
  const from = key ? settings.permissionSources[key] : undefined
  return key !== undefined && key !== null && key.startsWith(SEND_OTHERS_KEY) && from !== undefined && from !== "flag"
}

export const filesOf = async (command: Command, paths: readonly string[], anyFile: boolean) => {
  const { env } = contextOf(command)
  const files: Draft["files"] = []
  for (const path of paths) {
    const upload = await readUpload("file", path, { app: IDENTITY, env, anyFile })
    if (upload.source.kind !== "file") continue
    files.push({ name: upload.name, path: upload.source.path, bytes: upload.source.size })
  }
  return files
}

const shownPerson = ({ address, name }: Person) => (name ? `${name} <${address}>` : address)

const summaryOf = (draft: Draft) => ({
  from: shownPerson(draft.from),
  to: draft.to.map(shownPerson),
  cc: draft.cc.map(shownPerson),
  bcc: draft.bcc.map(shownPerson),
  ...(draft.replyTo?.length ? { reply_to: draft.replyTo.map(shownPerson) } : {}),
  subject: draft.subject,
  attachments: [
    ...draft.files.map(({ name, bytes }) => ({ name, bytes })),
    ...(draft.parts ?? []).map(({ name, bytes }) => ({ name, bytes: bytes.byteLength })),
    ...(draft.message ? [{ name: draft.message.name, bytes: draft.message.raw.byteLength }] : []),
  ],
  text_chars: draft.text.length,
  ...(draft.html === undefined ? {} : { html_chars: draft.html.length }),
  ...(draft.savedHtml ? { html: true } : {}),
})

/** What the y/N question shows: everything that leaves, and the start of the text, so a yes is a yes to this mail. */
const summaryText = (draft: Draft) => {
  const summary = summaryOf(draft)
  const lines = draft.text.split("\n").slice(0, 6)
  return [
    "About to send:",
    `  From:    ${summary.from}`,
    `  To:      ${summary.to.join(", ") || "-"}`,
    ...(summary.cc.length ? [`  Cc:      ${summary.cc.join(", ")}`] : []),
    ...(summary.bcc.length ? [`  Bcc:     ${summary.bcc.join(", ")}`] : []),
    ...(summary.reply_to ? [`  Reply-To: ${summary.reply_to.join(", ")}`] : []),
    `  Subject: ${summary.subject}`,
    ...summary.attachments.map(({ name, bytes }) => `  Attach:  ${name} (${bytes} bytes)`),
    ...(draft.savedHtml ? ["  Format:  HTML, as saved; below is its plain text"] : []),
    "  ----",
    ...lines.map((line) => `  ${line}`),
    ...(draft.text.split("\n").length > lines.length ? ["  …"] : []),
    "",
  ].join("\n")
}

/** The summary before the terminal's question, only when there is one; an agent's or a `--yes` run asks nothing. */
const showBeforeAsking = (command: Command, draft: Draft, key: string, owner: ReadonlySet<string>) => {
  const given = command.optsWithGlobals<{ yes?: boolean; json?: boolean; jsonl?: boolean }>()
  if (environmentOf(command).agent || given.yes || given.json || given.jsonl) return
  const settings = configuration.resolveSettings(command.optsWithGlobals(), { env: contextOf(command).env })
  const defaults = configuration.permissions?.defaults ?? {}
  const asks = [key, ...(othersOf(draft, owner).length ? [SEND_OTHERS_KEY] : [])].some(
    (one) => levelFor(settings.permissions, one, defaults).level === "ask",
  )
  if (asks) outputFor(command).streams.diagnostic(summaryText(draft))
}

const REFUSED = { code: "provider_error" as const, reason: "mail.recipient-refused", source: "send" }

const answer = (
  command: Command,
  opened: Opened,
  draft: Draft,
  outcome: Record<string, unknown>,
  { accepted = 0, refused = [] }: Partial<Pick<Sent, "accepted" | "refused">> = {},
) =>
  opened.answer(() =>
    renderAnswer(
      command,
      outputFor(command),
      itemOf(
        { ...outcome, message_id: draft.messageId, ...summaryOf(draft) },
        refused.length ? { meta: { complete: false, issues: [REFUSED] } } : {},
      ),
      () =>
        outcome.sent
          ? `sent to ${accepted} ${accepted === 1 ? "recipient" : "recipients"}: ${draft.subject}\n` +
            (refused.length ? `not sent to ${refused.join(", ")}: the server refused the address\n` : "")
          : `${String(outcome.hint ?? "not sent")}\n`,
    ),
  )

/**
 * Checks, previews or sends, and answers; the outcome of a send that left, for what the caller does after. `after`
 * runs once the mail went, and what it gives joins the answer.
 */
export const go = async (
  command: Command,
  opened: Opened,
  outgoing: Outgoing,
  dryRun: boolean,
  after?: (sent: Sent) => Promise<Record<string, unknown>>,
) => {
  const { draft } = outgoing
  if (everyone(draft).length === 0)
    throw new CliError("validation_error", "the message has nobody to go to; give --to", { param: "to" })
  if (forgotAttachment(draft.text, draft.files.length > 0 || !!draft.parts?.length || draft.message !== undefined))
    outputFor(command).renderer.warn("the text speaks of an attachment, and nothing is attached (--file)")
  if (dryRun) {
    answer(command, opened, draft, {
      sent: false,
      operation_id: outgoing.operationId,
      hint: "a preview: nothing was sent; the same command without --dry-run sends it",
    })
    return undefined
  }
  const sending = sendingOf(opened, command)
  showBeforeAsking(command, draft, outgoing.key, sending.owner)
  const sent = await sendOut(sending, outgoing)
  opened.sent(sent.operationId)
  const more = (await after?.(sent)) ?? {}
  answer(
    command,
    opened,
    draft,
    {
      sent: !sent.alreadySent,
      already_sent: sent.alreadySent,
      operation_id: sent.operationId,
      accepted: sent.accepted,
      rejected: sent.refused.length,
      ...(sent.refused.length ? { refused: sent.refused } : {}),
      sent_copy: sent.sentCopy,
      stored: sent.stored,
      marked_original: sent.markedOriginal,
      ...(sent.alreadySent
        ? { hint: "Sent already holds this message: it went the first time, and nothing was sent again" }
        : {}),
      ...more,
    },
    sent,
  )
  return sent
}

const sendAction = async function (this: Command, text: string | undefined, flags: SendFlags) {
  if (flags.replyAll && flags.replyTo === undefined)
    throw new CliError("validation_error", "--reply-all answers the message --reply-to names", { param: "reply-all" })
  if (flags.replyTo === undefined && flags.subject === undefined)
    throw new CliError("validation_error", "a new message needs --subject", { param: "subject" })
  if (flags.html && flags.replyTo !== undefined)
    throw new CliError("validation_error", "--html sends a new message; a reply quotes its original as plain text", {
      param: "html",
    })
  const operationId = operationIdOf(flags.operationId)
  const body = text ?? (await readText(this))
  if (!body.trim() && !flags.file?.length)
    throw new CliError("validation_error", "the message has no text: give it, or pipe it on stdin", { param: "text" })
  const files = await filesOf(this, flags.file ?? [], flags.allowAnyFile === true)
  await organising(this, async (opened) => {
    const from: Person = { address: opened.mailbox.key.account }
    const owner = ownerOf(opened, this)
    const given = {
      to: peopleOf(flags.to ?? [], "--to"),
      cc: peopleOf(flags.cc ?? [], "--cc"),
      bcc: peopleOf(flags.bcc ?? [], "--bcc"),
    }
    let draft: Draft
    let original: Outgoing["original"]
    if (flags.replyTo !== undefined) {
      const fetched = await fetchOriginal(opened.mailbox, opened.backend, flags.replyTo)
      const parent = await originalOf(fetched.raw)
      const to = given.to.length ? given.to : replyPeople(parent, owner, false)
      draft = {
        from,
        to,
        cc: [...(flags.replyAll ? replyCopies(parent, owner, to) : []), ...given.cc],
        bcc: given.bcc,
        subject: flags.subject ?? replySubject(parent.subject),
        text: quoted(body, parent),
        messageId: messageIdFor(operationId, from.address),
        date: new Date(),
        ...(parent.messageId ? { inReplyTo: parent.messageId } : {}),
        references: referencesOf(parent),
        files,
      }
      original = { folder: fetched.folder, validity: fetched.validity, uid: fetched.uid, flag: "\\Answered" }
    } else {
      draft = {
        from,
        ...given,
        subject: flags.subject ?? "",
        ...(flags.html ? { text: htmlToText(body), html: body } : { text: body }),
        messageId: messageIdFor(operationId, from.address),
        date: new Date(),
        files,
      }
    }
    await go(
      this,
      opened,
      {
        draft,
        kind: "message",
        key: "messages.send",
        operationId,
        retry: flags.operationId !== undefined,
        ...(original ? { original } : {}),
      },
      flags.dryRun === true,
    )
  })
}

const readText = async (command: Command): Promise<string> => {
  const input = environmentOf(command).stdin ?? process.stdin
  if ("isTTY" in input && input.isTTY === true) return ""
  return (await bufferedInput(input)).toString("utf8")
}

const recipients = (command: Command) =>
  command
    .addOption(
      repeatable(
        "--to <address>",
        "who it goes to: an address, or several split by commas; repeat it for more (a reply: instead of its sender)",
      ),
    )
    .addOption(repeatable("--cc <address>", "a copy to this address; repeat it for more"))
    .addOption(repeatable("--bcc <address>", "a hidden copy to this address; repeat it for more"))

const sending = (command: Command) =>
  command
    .addOption(repeatable("--file <file>", "attach this file, as named, never a pattern; repeat it for more"))
    .addOption(
      ownerOnlyOption("--allow-any-file", "attach a file even from credential folders or this CLI's own folders"),
    )
    .option("--operation-id <id>", "repeat a send whose outcome was unknown; Sent is checked first, so it goes once")
    .option("--yes", "answer the question before sending to anyone but you")
    .option("--dry-run", "build the message and show what would go; send nothing")

export const sendCommand = (): Command =>
  answerEntity(
    sending(
      recipients(
        annotate(new Command("send"), {
          effects: REMOTE_WRITE,
          partial: true,
          examples: [
            `${IDENTITY.command} personal messages send --to ann@example.com --subject "Lunch" --html "<p>See you at <b>noon</b>.</p>"`,
            `${IDENTITY.command} personal messages send --reply-to 'msg:email/me%40example.com/thread-1/1001' "Thanks, done."`,
            `${IDENTITY.command} personal messages send --to ann@example.com --subject Report --file ./report.pdf "The report."`,
          ],
        }),
      ),
    ),
    "mail_send",
    mailSend,
  )
    .summary("send an email, or reply to one, over SMTP")
    .description(
      "send an email from this profile's address over its SMTP server, with the same app password; without [text] " +
        "the text is read from stdin. Mail to anyone but you asks first (permissions.messages.send.others). " +
        "Sent gets a copy where the provider does not file one itself",
    )
    .argument("[text]", "the text of the message; read from stdin when left out")
    .option("--subject <text>", "the subject; a reply takes the original's with Re:")
    .option("--reply-to <message>", "answer this msg:email/… reference: In-Reply-To, References, Re: and the quote")
    .option("--reply-all", "with --reply-to, also to everyone the original went to, except you")
    .option("--html", "the text is HTML; the plain-text alternative is made from it")
    .action(sendAction)

const forwardAction = async function (this: Command, reference: string, text: string | undefined, flags: SendFlags) {
  const files = await filesOf(this, flags.file ?? [], flags.allowAnyFile === true)
  await organising(this, async (opened) => {
    const operationId = operationIdOf(flags.operationId)
    const fetched = await fetchOriginal(opened.mailbox, opened.backend, reference)
    const parent = await originalOf(fetched.raw)
    const from: Person = { address: opened.mailbox.key.account }
    const subject = flags.subject ?? forwardSubject(parent.subject)
    const draft: Draft = {
      from,
      to: peopleOf(flags.to ?? [], "--to"),
      cc: peopleOf(flags.cc ?? [], "--cc"),
      bcc: peopleOf(flags.bcc ?? [], "--bcc"),
      subject,
      text: text ?? "",
      messageId: messageIdFor(operationId, from.address),
      date: new Date(),
      files,
      message: {
        name: `${(parent.subject || "message").replace(/[\\/:*?"<>|\0]/g, "_").slice(0, 80)}.eml`,
        raw: fetched.raw,
      },
    }
    await go(
      this,
      opened,
      {
        draft,
        kind: "forward",
        key: "messages.forward",
        operationId,
        retry: flags.operationId !== undefined,
        original: { folder: fetched.folder, validity: fetched.validity, uid: fetched.uid, flag: "$Forwarded" },
      },
      flags.dryRun === true,
    )
  })
}

export const forwardCommand = (): Command =>
  answerEntity(
    sending(
      recipients(
        annotate(new Command("forward"), {
          effects: REMOTE_WRITE,
          partial: true,
          examples: [
            `${IDENTITY.command} personal messages forward 'msg:email/me%40example.com/thread-1/1001' --to bob@example.com`,
            `${IDENTITY.command} personal messages forward 'msg:email/me%40example.com/thread-1/1001' --to bob@example.com "FYI"`,
          ],
        }),
      ),
    ),
    "mail_send",
    mailSend,
  )
    .summary("forward an email, attached whole, over SMTP")
    .description(
      "forward a stored email to other people: the original goes as an attached message with its own attachments, " +
        "Fwd: before its subject. Mail to anyone but you asks first (permissions.messages.send.others)",
    )
    .argument("<message>", "the msg:email/… reference search messages shows")
    .argument("[text]", "a few words above the forwarded message")
    .option("--subject <text>", "the subject instead of the original's with Fwd:")
    .action(forwardAction)
