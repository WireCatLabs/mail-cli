import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { memoryKeyring } from "@wirecat/cli-base"
import { afterEach, describe, expect, it } from "vitest"
import type { MailEnvironment } from "./commands/context.js"
import { INFO_SEPARATOR } from "./export/format.js"
import type { MailCredential, MailEndpoint, RunBounds } from "./mail/backend.js"
import { imapBackend } from "./mail/imap/index.js"
import { run } from "./program.js"
import { type FakeFolder, type FakeImap, startFakeImap } from "./testing/fake-imap.js"
import { harness } from "./testing/mailbox.js"

const PASSWORD = "fixture-app-password-4Rt9"
const ADDRESS = "me@example.com"

const raw = (id: string, subject: string, body: string, date = "Tue, 27 Oct 2026 10:00:00 +0000") =>
  `Message-ID: <${id}@example.com>\r\nDate: ${date}\r\nFrom: Ann <ann@example.com>\r\nTo: ${ADDRESS}\r\n` +
  `Subject: ${subject}\r\n\r\n${body}\r\n`

const MAILS = {
  invoice: raw("invoice", "Invoice October", "Please pay.\r\nFrom here on it is due.\r\n>From a quote"),
  lunch: raw("lunch", "Lunch", "Noon?", "Wed, 28 Oct 2026 10:00:00 +0000"),
  trip: raw("trip", "Trip plan", "Train at nine.", "Thu, 29 Oct 2026 10:00:00 +0000"),
  sent: raw("sent", "Sent invoice", "Here it is.", "Fri, 30 Oct 2026 10:00:00 +0000"),
}

let fake: FakeImap | undefined
afterEach(async () => {
  await fake?.close()
  fake = undefined
})

const crowd = (count: number) =>
  Array.from({ length: count }, (_, at) => ({
    uid: at + 1,
    raw: raw(`m${at}`, `Mail ${at}`, `Body ${at}`, "Tue, 27 Oct 2026 10:00:00 +0000"),
    flags: [] as string[],
    date: "27-Oct-2026 10:00:00 +0000",
  }))

const setup = async (crowded = 0) => {
  fake = await startFakeImap({
    login: ADDRESS,
    password: PASSWORD,
    capabilities: ["CONDSTORE"],
    folders: [
      {
        name: "INBOX",
        messages: crowded
          ? crowd(crowded)
          : [
              { uid: 1, raw: MAILS.invoice, flags: ["\\Seen", "\\Flagged"], date: "27-Oct-2026 10:00:00 +0000" },
              { uid: 2, raw: MAILS.lunch, flags: [], date: "28-Oct-2026 10:00:00 +0000" },
              { uid: 3, raw: MAILS.trip, flags: ["\\Seen"], date: "29-Oct-2026 10:00:00 +0000" },
            ],
      },
      {
        name: "Sent",
        attributes: ["\\Sent"],
        messages: [{ uid: 1, raw: MAILS.sent, flags: ["\\Seen"], date: "30-Oct-2026 10:00:00 +0000" }],
      },
    ],
  })
  const port = fake.port
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    WCMAIL_CONFIG_DIR: mkdtempSync(join(tmpdir(), "config-")),
    WCMAIL_STATE_DIR: mkdtempSync(join(tmpdir(), "state-")),
    MESSAGING_STORE: join(mkdtempSync(join(tmpdir(), "store-")), "wirecat.db"),
  }
  delete env.CI
  const keyring = memoryKeyring()
  const mail = async (argv: string[], password?: string) => {
    const out: string[] = []
    const err: string[] = []
    const options: MailEnvironment & Record<string, unknown> = {
      streams: { data: (text) => out.push(text), diagnostic: (text) => err.push(text) },
      tty: false,
      env: password === undefined ? env : { ...env, WCMAIL_PASSWORD: password },
      keyring,
      himalaya: async () => undefined,
      discovery: { mx: async () => ["mx.yandex.net"], fetch: async () => new Response("", { status: 404 }) },
      backend: (endpoint: MailEndpoint, secret: MailCredential, bounds: RunBounds = {}) =>
        imapBackend({ ...endpoint, host: "127.0.0.1", port, security: "plain" }, secret, {
          sleep: async () => {},
          ...bounds,
        }),
    }
    const code = await run(argv, options)
    return { code, out: out.join("\n"), err: err.join("\n") }
  }
  expect((await mail(["ya", "session", "start", "--address", ADDRESS, "--json"], PASSWORD)).code).toBe(0)
  expect((await mail(["ya", "session", "end", "--json"])).code).toBe(0)
  expect((await mail(["ya", "session", "start", "--json"], PASSWORD)).code).toBe(0)
  expect((await mail(["ya", "sync", "--since-time", "2026-10-01", "--json"])).code).toBe(0)
  const exported = async (...argv: string[]) => {
    const answer = await mail(["ya", "messages", "export", ...argv, "--json"])
    return { ...answer, item: answer.out ? JSON.parse(answer.out).item : undefined }
  }
  return { mail, exported }
}

const folderOf = () => mkdtempSync(join(tmpdir(), "export-"))
// Windows ignores POSIX modes (WC-SECR-10).
const mode = (path: string, wanted: number) => (process.platform === "win32" ? wanted : statSync(path).mode & 0o777)

describe("messages export", () => {
  it("writes the original bytes of the matching mail to one private mbox per folder, mboxrd-escaped", async () => {
    const { exported } = await setup()
    const out = join(folderOf(), "backup")
    const answer = await exported("invoice", "--output-dir", out)
    expect(answer.code, answer.err).toBe(0)
    expect(answer.item).toMatchObject({ format: "mbox", matched: 2, exported: 2, complete: true, unreadable: 0 })

    expect(readdirSync(out).sort()).toEqual([".mail-export.jsonl", "INBOX.mbox", "Sent.mbox"])
    expect(mode(out, 0o700)).toBe(0o700)
    expect(mode(join(out, "INBOX.mbox"), 0o600)).toBe(0o600)
    expect(mode(join(out, ".mail-export.jsonl"), 0o600)).toBe(0o600)

    const inbox = readFileSync(join(out, "INBOX.mbox"), "latin1")
    expect(inbox).toMatch(/^From MAILER-DAEMON Tue Oct 27 10:00:00 2026\r\nMessage-ID: <invoice@example.com>/)
    expect(inbox).toContain("\r\n>From here on it is due.")
    expect(inbox).toContain("\r\n>>From a quote")
    expect(inbox).not.toContain("Lunch")
    expect(readFileSync(join(out, "Sent.mbox"), "latin1")).toContain("Subject: Sent invoice")
  })

  it("writes a Maildir++ tree with the read and starred state in the file names", async () => {
    const { exported } = await setup()
    const out = join(folderOf(), "Maildir")
    const answer = await exported("--format", "maildir", "--output-dir", out)
    expect(answer.item).toMatchObject({ format: "maildir", exported: 4, complete: true })
    expect(readdirSync(out).sort()).toEqual([".Sent", ".mail-export.jsonl", "cur", "new", "tmp"])
    const names = readdirSync(join(out, "cur")).sort()
    expect(names).toHaveLength(3)
    expect(names.map((name) => name.split(`${INFO_SEPARATOR}2,`)[1]).sort()).toEqual(["", "FS", "S"])
    const flagged = names.find((name) => name.endsWith(`${INFO_SEPARATOR}2,FS`)) as string
    expect(readFileSync(join(out, "cur", flagged), "latin1")).toBe(MAILS.invoice)
    expect(mode(join(out, "cur", flagged), 0o600)).toBe(0o600)
    expect(readdirSync(join(out, ".Sent", "cur"))).toHaveLength(1)
    expect(readdirSync(join(out, "tmp"))).toEqual([])
  })

  it("stops at --max-messages, newest first, and --resume writes the rest without repeating a message", async () => {
    const { exported } = await setup()
    const out = join(folderOf(), "backup")
    const first = await exported("--folder", "INBOX", "--max-messages", "2", "--output-dir", out)
    expect(first.item).toMatchObject({ exported: 2, state: "partial", stopped: "limit", complete: false })
    expect(readFileSync(join(out, "INBOX.mbox"), "latin1")).not.toContain("Invoice October")

    const second = await exported("--folder", "INBOX", "--resume", "--output-dir", out)
    expect(second.item).toMatchObject({ exported: 1, already_exported: 2, state: "complete", complete: true })
    const inbox = readFileSync(join(out, "INBOX.mbox"), "latin1")
    expect(inbox.match(/^From MAILER-DAEMON/gm)).toHaveLength(3)

    const third = await exported("--folder", "INBOX", "--resume", "--output-dir", out)
    expect(third.item).toMatchObject({ exported: 0, already_exported: 3, complete: true })
  })

  it("stops at --max-pages after a slice of 50, and --resume writes the next slice", async () => {
    const { exported } = await setup(120)
    const out = join(folderOf(), "backup")
    const first = await exported("--folder", "INBOX", "--max-pages", "1", "--output-dir", out)
    expect(first.item).toMatchObject({ exported: 50, state: "partial", stopped: "requests", complete: false })
    expect(first.item.hint).toContain("--resume")
    const second = await exported("--folder", "INBOX", "--resume", "--output-dir", out)
    expect(second.item).toMatchObject({ exported: 70, already_exported: 50, complete: true })
    expect(readFileSync(join(out, "INBOX.mbox"), "latin1").match(/^From MAILER-DAEMON/gm)).toHaveLength(120)
  })

  it("cuts a half-written message after a crash before it goes on", async () => {
    const { exported } = await setup()
    const out = join(folderOf(), "backup")
    await exported("--folder", "INBOX", "--max-messages", "1", "--output-dir", out)
    writeFileSync(join(out, "INBOX.mbox"), "From MAILER-DAEMON torn", { flag: "a" })
    await exported("--folder", "INBOX", "--resume", "--output-dir", out)
    const inbox = readFileSync(join(out, "INBOX.mbox"), "latin1")
    expect(inbox).not.toContain("torn")
    expect(inbox.match(/^From MAILER-DAEMON/gm)).toHaveLength(3)
  })

  it("never exports into a credential folder", async () => {
    const { exported } = await setup()
    const ssh = join(folderOf(), ".ssh")
    const refused = await exported("--output-dir", ssh)
    expect(refused.code).toBe(2)
    expect(refused.err).toContain("will not export into")
    expect(existsSync(ssh)).toBe(false)
  })

  it("never writes into a folder that has something in it without --resume or --replace", async () => {
    const { exported } = await setup()
    const taken = folderOf()
    writeFileSync(join(taken, "mine.txt"), "keep")
    const refused = await exported("--output-dir", taken)
    expect(refused.code).toBe(2)
    expect(refused.err + refused.out).toContain("--replace")
    expect(readFileSync(join(taken, "mine.txt"), "utf8")).toBe("keep")

    const replaced = await exported("--folder", "INBOX", "--replace", "--output-dir", taken)
    expect(replaced.item).toMatchObject({ exported: 3 })
    expect(readFileSync(join(taken, "mine.txt"), "utf8")).toBe("keep")

    const again = await exported("--folder", "INBOX", "--output-dir", taken)
    expect(again.err + again.out).toContain("--resume")
    mkdirSync(join(taken, "x"), { recursive: true })
    const nothing = await exported("--resume", "--output-dir", join(folderOf(), "none"))
    expect(nothing.code).not.toBe(0)
  })
})

const mbox = (dir: string, file: string) => readFileSync(join(dir, file), "latin1").match(/^Subject: .*(?=\r)/gm)

describe("messages export of folders whose names map to one file", () => {
  const FOLDERS: FakeFolder[] = [
    ["A/B", "Alpha"],
    ["A.B", "Beta"],
    ["a.b", "Gamma"],
    ["A.B (2)", "Delta"],
  ].map(([name = "", subject = ""], at) => ({
    name,
    uidValidity: 21,
    messages: [{ uid: 1, raw: raw(`c${at}`, subject, "text"), flags: [], date: "27-Oct-2026 10:00:00 +0000" }],
  }))
  const chosen = FOLDERS.flatMap(({ name }) => ["--folder", name])
  const synced = async () => {
    const opened = await harness({ folders: [{ name: "INBOX", messages: [] }, ...FOLDERS] })
    await opened.json("sync", "--since-time", "2026-01-01", ...chosen)
    return opened
  }

  it("keeps each folder in its own mbox, and --resume goes on with the same files", async () => {
    const { json } = await synced()
    const out = join(folderOf(), "backup")
    const first = await json("messages", "export", ...chosen, "--max-messages", "3", "--output-dir", out)
    expect(first.item).toMatchObject({ exported: 3 })
    const { item } = await json("messages", "export", ...chosen, "--resume", "--output-dir", out)
    expect(item).toMatchObject({ exported: 1, already_exported: 3, complete: true })
    const files = readdirSync(out).filter((name) => name.endsWith(".mbox"))
    expect(new Set(files.map((name) => name.toLowerCase())).size).toBe(4)
    expect(files.flatMap((name) => mbox(out, name)).sort()).toEqual([
      "Subject: Alpha",
      "Subject: Beta",
      "Subject: Delta",
      "Subject: Gamma",
    ])
  })

  it("keeps each folder in its own Maildir directory, though their mail has the same UIDs", async () => {
    const { json } = await synced()
    const out = join(folderOf(), "Maildir")
    await json("messages", "export", ...chosen, "--format", "maildir", "--output-dir", out)
    const dirs = readdirSync(out).filter((name) => name.startsWith(".A") || name.startsWith(".a"))
    expect(dirs).toHaveLength(4)
    for (const dir of dirs) expect(readdirSync(join(out, dir, "cur"))).toHaveLength(1)
  })

  it("exports again what an earlier version wrote over in one file", async () => {
    const { json } = await synced()
    const out = join(folderOf(), "backup")
    mkdirSync(out)
    writeFileSync(join(out, "A.B.mbox"), "From MAILER-DAEMON\r\nSubject: Beta\r\n\r\n")
    const lines = [
      { v: 1, format: "mbox", account: ADDRESS },
      { folder: "A/B", validity: "21", uids: [1], size: 40 },
      { folder: "A.B", validity: "21", uids: [1], size: 41 },
    ]
    writeFileSync(join(out, ".mail-export.jsonl"), lines.map((line) => `${JSON.stringify(line)}\n`).join(""))
    const { item } = await json(
      "messages",
      "export",
      "--folder",
      "A/B",
      "--folder",
      "A.B",
      "--resume",
      "--output-dir",
      out,
    )
    expect(item).toMatchObject({ exported: 2, already_exported: 0 })
    expect([mbox(out, "A.B.mbox"), mbox(out, "A.B (2).mbox")].flat().sort()).toEqual([
      "Subject: Alpha",
      "Subject: Beta",
    ])
  })
})

describe("messages export accounts for every matched email", () => {
  const COUNTS = ["exported", "already_exported", "not_on_server", "not_located", "in_other_folders", "unreadable"]
  const sum = (item: Record<string, number>) => COUNTS.reduce((total, name) => total + (item[name] ?? Number.NaN), 0)
  const letter = (uid: number, more: object = {}) => ({
    uid,
    raw: raw(`g${uid}`, `Letter ${uid}`, "text"),
    flags: [] as string[],
    date: "27-Oct-2026 10:00:00 +0000",
    ...more,
  })
  const gmail = (): FakeFolder[] => [
    { name: "INBOX", uidValidity: 1, messages: [letter(7, { emailId: "1001", threadId: "2001" })] },
    {
      name: "[Gmail]/All Mail",
      attributes: ["\\All"],
      uidValidity: 2,
      messages: [
        letter(1, { emailId: "1001", threadId: "2001", labels: ["\\Inbox"] }),
        letter(2, { emailId: "1002", threadId: "2002", labels: [] }),
      ],
    },
    { name: "[Gmail]/Trash", attributes: ["\\Trash"], uidValidity: 3, messages: [] },
  ]

  it("finds Gmail's mail by its id, which the store has no UID for", async () => {
    const folders = gmail()
    const { json } = await harness({ folders, provider: "gmail", gmail: true })
    const out = join(folderOf(), "backup")
    const { item, meta } = await json("messages", "export", "--output-dir", out)
    expect(item).toMatchObject({ matched: 2, exported: 2, complete: true })
    expect(meta.complete).toBe(true)
    expect(mbox(out, "[Gmail].All Mail.mbox")).toHaveLength(2)
    expect((await json("messages", "export", "--resume", "--output-dir", out)).item).toMatchObject({
      exported: 0,
      already_exported: 2,
    })

    folders[1]?.messages.pop()
    const gone = (await json("messages", "export", "--output-dir", join(folderOf(), "gone"))).item
    expect(gone).toMatchObject({ matched: 2, exported: 1, not_on_server: 1 })
    const inbox = (await json("messages", "export", "--folder", "INBOX", "--output-dir", join(folderOf(), "inbox")))
      .item
    expect(inbox).toMatchObject({ matched: 2, exported: 1, in_other_folders: 1 })
    for (const one of [item, gone, inbox]) expect(sum(one)).toBe(one.matched)
  })

  it("goes on with --resume on Gmail, and asks the server only for mail it has not written", async () => {
    const folders = gmail()
    const all = folders[1] as FakeFolder
    all.messages = Array.from({ length: 120 }, (_, at) =>
      letter(at + 1, { emailId: String(5000 + at), threadId: String(9000 + at), labels: [] }),
    )
    const { json, commands } = await harness({ folders, provider: "gmail", gmail: true })
    const out = join(folderOf(), "backup")
    const pass = async (...more: string[]) => (await json("messages", "export", "--output-dir", out, ...more)).item
    expect(await pass("--max-pages", "1")).toMatchObject({ exported: 50, state: "partial", complete: false })
    expect(await pass("--resume")).toMatchObject({ exported: 70, already_exported: 50, complete: true })
    const asked = commands().filter((line) => /SEARCH.*X-GM-MSGID/.test(line)).length
    expect(asked).toBeGreaterThan(0)
    expect(await pass("--resume")).toMatchObject({ exported: 0, already_exported: 120, complete: true })
    expect(commands().filter((line) => /SEARCH.*X-GM-MSGID/.test(line))).toHaveLength(asked)
    expect(mbox(out, "[Gmail].All Mail.mbox")).toHaveLength(120)
  })

  it("asks no more once it knows every message of the folder, and stops in time when it does not", async () => {
    const folders = gmail()
    const all = folders[1] as FakeFolder
    all.messages = Array.from({ length: 350 }, (_, at) =>
      letter(at + 1, {
        emailId: String(5000 + at),
        threadId: String(9000 + at),
        labels: [],
        ...(at === 349 ? { raw: raw("newest", "Newest", "text", "Wed, 28 Oct 2026 10:00:00 +0000") } : {}),
      }),
    )
    const inbox = folders[0] as FakeFolder
    inbox.messages = [letter(7, { emailId: "5349", threadId: "9349" })]
    const { json, commands } = await harness({ folders, provider: "gmail", gmail: true })
    const asked = () => commands().filter((line) => /SEARCH.*X-GM-MSGID/.test(line)).length
    const out = join(folderOf(), "inbox")
    const { item } = await json("messages", "export", "--folder", "INBOX", "--output-dir", out)
    expect(item).toMatchObject({ matched: 350, exported: 1, in_other_folders: 349, complete: true })
    expect(asked()).toBe(1)

    const before = asked()
    // Mail the store does not hold is never found, so only the deadline ends the search for it.
    inbox.messages.push(letter(8, { emailId: "7777", threadId: "7777" }))
    const short = ["--timeout", "5s", "--output-dir", join(folderOf(), "short")]
    const late = await json("messages", "export", "--folder", "INBOX", ...short)
    expect(late.item).toMatchObject({ state: "partial", stopped: "deadline", complete: false })
    expect(asked()).toBe(before)
  })

  it("counts mail in folders it does not read, and is not complete when the store lost a folder's UIDs", async () => {
    const folders: FakeFolder[] = [
      { name: "INBOX", uidValidity: 1, messages: [letter(1), letter(2)] },
      { name: "Sent", attributes: ["\\Sent"], uidValidity: 2, messages: [letter(3)] },
    ]
    const { json } = await harness({ folders })
    const some = (await json("messages", "export", "--folder", "INBOX", "--output-dir", join(folderOf(), "a"))).item
    expect(some).toMatchObject({ matched: 3, exported: 2, in_other_folders: 1, complete: true })
    if (folders[0]) folders[0].uidValidity = 9
    const { item, meta } = await json("messages", "export", "--output-dir", join(folderOf(), "b"))
    expect(item).toMatchObject({ matched: 3, exported: 1, not_located: 2, complete: false })
    expect(meta).toMatchObject({ complete: false, issues: [{ reason: "mail.export-not-located" }] })
    for (const one of [some, item]) expect(sum(one)).toBe(one.matched)
  })
})

describe("stats messages top", () => {
  it("groups the stored mail by sender, list or domain, biggest first", async () => {
    const { mail } = await setup()
    const by = async (group: string) => {
      const answer = await mail(["ya", "stats", "messages", "top", "--by", group, "--limit", "5", "--json"])
      expect(answer.code, answer.err).toBe(0)
      return JSON.parse(answer.out).items
    }
    expect((await by("sender"))[0]).toMatchObject({ group: "ann@example.com", emails: 4, unread: 1 })
    expect((await by("domain"))[0]).toMatchObject({ group: "example.com", emails: 4 })
    expect(await by("list")).toEqual([])
  })
})
