import { build, type Draft as Outgoing, type Person, peopleOf } from "./compose.js"
import type { Changes, ReadDraft } from "./drafts.js"

/** One header field as the message holds it, folded lines included. */
interface Field {
  name: string
  text: string
}

// latin1 keeps every byte as one character, so a header in raw UTF-8 comes back as it was.
const bytes = (text: string) => Buffer.from(text, "latin1")

const split = (raw: Uint8Array): { fields: Field[]; body: Buffer } => {
  const all = Buffer.from(raw)
  const text = all.toString("latin1")
  const end = /\r?\n\r?\n/.exec(text)
  const head = end ? text.slice(0, end.index) : text.replace(/\r?\n$/, "")
  return {
    fields: head
      .split(/\r?\n(?![ \t])/)
      .map((line) => ({ name: (line.split(":")[0] ?? "").trim().toLowerCase(), text: line })),
    body: end ? all.subarray(end.index + end[0].length) : Buffer.alloc(0),
  }
}

const joined = (fields: readonly Field[], body: Uint8Array): Uint8Array =>
  new Uint8Array(Buffer.concat([bytes(`${fields.map(({ text }) => text).join("\r\n")}\r\n\r\n`), body]))

/** `field` where the old one of its name was, else at the end; a repeated old one goes. */
const put = (fields: readonly Field[], field: Field): Field[] => {
  const at = fields.findIndex(({ name }) => name === field.name)
  if (at === -1) return [...fields, field]
  return fields.flatMap((one, index) => (index === at ? [field] : one.name === field.name ? [] : [one]))
}

/** What mail apps note for themselves in a draft: the folder for the copy, the identity, the editor's state. */
const APP_PRIVATE =
  /^(fcc|bcc-self|x-unsent|x-mozilla-.*|x-identity-key|x-account-key|x-evolution-.*|x-kmail-.*|x-claws-.*|x-apple-.*|x-uniform-type-identifier|x-gmail-.*|x-k9mail-.*)$/

const BLIND = new Set(["bcc", "resent-bcc"])

const line = (name: string, value: string): Field => ({ name: name.toLowerCase(), text: `${name}: ${value}` })

/**
 * A saved draft as it goes out: its own bytes, with a new Message-ID and Date, and without Bcc and what the mail app
 * noted for itself. The copy for Sent keeps Bcc, as `build` has it.
 */
export const sentVersion = (
  saved: Uint8Array,
  { messageId, date, from }: Pick<Outgoing, "messageId" | "date" | "from">,
): { raw: Uint8Array; copy: Uint8Array } => {
  const { fields, body } = split(saved)
  let head = fields.filter(({ name }) => !APP_PRIVATE.test(name))
  head = put(head, line("Message-ID", messageId))
  head = put(head, line("Date", date.toUTCString().replace(/GMT$/, "+0000")))
  if (!head.some(({ name }) => name === "from")) head = [line("From", from.address), ...head]
  return {
    raw: joined(
      head.filter(({ name }) => !BLIND.has(name)),
      body,
    ),
    copy: joined(head, body),
  }
}

/** Whether the draft has HTML of its own, beside what is attached. */
export const hasHtml = (raw: Uint8Array): boolean =>
  Buffer.from(raw)
    .toString("latin1")
    .split(/\r?\n\r?\n/)
    .some((part) => /^content-type:\s*text\/html/im.test(part) && !/^content-disposition:\s*attachment/im.test(part))

const isContent = ({ name }: Field) => name === "mime-version" || name.startsWith("content-")

/** The people of a saved draft, each address checked as one typed on the command line is. */
export const savedPeople = (people: readonly Person[], flag: string): Person[] =>
  people.flatMap(({ address, name }) => peopleOf([address], flag).map((one) => (name ? { ...one, name } : one)))

/**
 * The next version of a draft: only the header lines of what is given change, and a new text replaces the body, with
 * the attachments kept. Every other header and, without a new text, the body stay byte for byte.
 */
export const nextVersion = async (
  { draft, people, parts, raw }: ReadDraft,
  given: Changes,
  owner: string,
): Promise<Outgoing> => {
  const next: Outgoing = {
    from: people.from ?? { address: owner },
    to: given.to ?? people.to,
    cc: given.cc ?? people.cc,
    bcc: given.bcc ?? people.bcc,
    subject: given.subject ?? draft.subject,
    text: given.text ?? draft.text,
    messageId: `<${draft.id}>`,
    date: new Date(),
    files: [],
    parts,
  }
  const saved = split(raw)
  const built = split((await build({ ...next, ...(given.text === undefined ? { text: "", parts: [] } : {}) })).copy)
  const changed = new Set([
    "date",
    ...(["to", "cc", "bcc", "subject"] as const).filter((name) => given[name] !== undefined),
  ])
  let fields = saved.fields.filter(({ name }) => !(given.subject === "" && name === "subject"))
  for (const field of built.fields) if (changed.has(field.name)) fields = put(fields, field)
  if (given.text !== undefined) fields = [...fields.filter((one) => !isContent(one)), ...built.fields.filter(isContent)]
  const copy = joined(fields, given.text === undefined ? saved.body : built.body)
  return { ...next, saved: { raw: copy, copy } }
}
