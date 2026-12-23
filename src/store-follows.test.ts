import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { runSummaries, runsDir } from "./mail/changes.js"
import { storedAccountOf } from "./store.js"
import type { FakeFolder, FakeOptions } from "./testing/fake-imap.js"
import { ADDRESS, harness, OLD, raw } from "./testing/mailbox.js"

const SELF = raw("self", "Selfnote", "Note to self", `Me <${ADDRESS}>`)

const mailbox = (): FakeFolder[] => [
  {
    name: "INBOX",
    uidValidity: 11,
    messages: [
      { uid: 1, raw: raw("invoice", "Invoice October", "Pay the invoice"), flags: [], date: OLD },
      { uid: 2, raw: SELF, flags: [], date: OLD },
    ],
  },
  { name: "Archive", attributes: ["\\Archive"], uidValidity: 12, messages: [] },
  { name: "Trash", attributes: ["\\Trash"], uidValidity: 13, messages: [] },
  { name: "Sent", attributes: ["\\Sent"], uidValidity: 14, messages: [{ uid: 1, raw: SELF, flags: [], date: OLD }] },
  {
    name: "Old",
    uidValidity: 16,
    messages: [{ uid: 1, raw: raw("project", "Project plan", "Plan"), flags: [], date: OLD }],
  },
  {
    name: "Old/2025",
    uidValidity: 17,
    messages: [{ uid: 1, raw: raw("report", "Yearly report", "Numbers"), flags: [], date: OLD }],
  },
]

const uids = (folders: FakeFolder[]) =>
  Object.fromEntries(folders.map(({ name, messages }) => [name, messages.map(({ uid }) => uid)]))

interface Step {
  command: string
  args: Record<string, unknown>
}

/** A mailbox whose every folder but Trash is synced, and what the store says of it. */
const synced = async (options: Partial<FakeOptions> = {}) => {
  const folders = mailbox()
  const opened = await harness({ folders, since: true, ...options })
  const { mail, stored } = opened
  const sync = async (...more: string[]) => {
    const names = folders.filter(({ name }) => name !== "Trash").flatMap(({ name }) => ["--folder", name])
    const done = await mail(["ya", "sync", "--since-time", "2026-01-01", ...names, ...more, "--json"])
    expect(done.code, done.err).toBe(0)
  }
  await sync()
  /** Every live email with its folders and its UID in each. */
  const state = () =>
    stored(async (store, id) => {
      const emails: Record<string, { folders: string[]; places: string[] }> = {}
      for (const { externalId, mailboxes } of await store.mail.emailRefs({ accountId: id }))
        emails[externalId] = {
          folders: mailboxes
            .filter(({ kind }) => kind === null)
            .map(({ externalId: name }) => name)
            .sort(),
          places: [],
        }
      for (const { name, uidValidity } of folders)
        for (const { externalId, uid } of await store.mail.folderEmails(id, name, String(uidValidity)))
          emails[externalId]?.places.push(`${name} ${uid}`)
      return emails
    })
  /** The store after a command says what reading the whole mailbox again says. */
  const expectAsServer = async () => {
    const before = await state()
    await sync("--rescan")
    expect(before).toEqual(await state())
  }
  const change = async (...argv: string[]) => {
    const done = await mail(["ya", ...argv, "--json"])
    expect(done.code, done.err).toBe(0)
    return JSON.parse(done.out)
  }
  const follow = async ({ command, args }: Step) => {
    const flags = Object.entries(args).flatMap(([name, value]) => {
      const flag = `--${name.replaceAll("_", "-")}`
      if (value === true) return [flag]
      return (Array.isArray(value) ? value : [value]).flatMap((one) => [flag, String(one)])
    })
    return change(...command.split(" "), ...flags)
  }
  const found = async (query: string) =>
    (await opened.json("search", "messages", query, "--backend", "archive")).items.length
  return { ...opened, folders, expectAsServer, change, follow, found }
}

describe("the store after a change is what the server holds", () => {
  const CHANGES: [command: string, mail: string, options: string[]][] = [
    ["star", "selfnote", []],
    ["move", "invoice", ["--folder", "Archive"]],
    ["move", "selfnote", ["--folder", "Archive"]],
    ["copy", "invoice", ["--folder", "Archive"]],
    ["delete", "invoice", ["--yes"]],
    ["delete", "selfnote", ["--yes"]],
  ]
  for (const [command, word, options] of CHANGES)
    it(`messages ${command} of ${word}, and its restore`, async () => {
      const { change, refOf, expectAsServer, follow, folders } = await synced()
      const before = Object.values(uids(folders)).flat().length
      const done = await change("messages", command, await refOf(word), ...options)
      expect(done.item).toMatchObject({ located: 1, changed: 1 })
      await expectAsServer()
      const restored = await change("messages", "restore", "--run", done.item.run_id, "--yes")
      for (const step of restored.next ?? []) await follow(step)
      await expectAsServer()
      expect(Object.values(uids(folders)).flat()).toHaveLength(before)
      expect(uids(folders)).toMatchObject({ Archive: [], Trash: [] })
    })

  it("folders rename takes the mail along, that of a subfolder too, and folders delete lets it go", async () => {
    const { change, refOf, expectAsServer, found, folders } = await synced()
    const refs = [await refOf("project"), await refOf("invoice")]
    await change("folders", "rename", "Old", "New")
    expect(uids(folders)).toMatchObject({ New: [1], "New/2025": [1] })
    expect([await found("mailbox:Old"), await found("mailbox:New"), await found("mailbox:New/2025")]).toEqual([0, 1, 1])
    expect((await change("messages", "star", ...refs)).item).toMatchObject({ changed: 2, missing: 0 })
    await expectAsServer()
    await change("folders", "delete", "New", "--yes", "--allow-dangerous")
    expect([await found("project"), await found("report")]).toEqual([0, 1])
    await expectAsServer()
  })

  it("keeps mail of a deleted folder that lies in another one", async () => {
    const { change, found, expectAsServer } = await synced()
    await change("folders", "create", "Copies")
    const ref = (await change("search", "messages", "invoice")).items[0].ref
    await change("messages", "copy", ref, "--folder", "Copies")
    await change("folders", "delete", "Copies", "--yes", "--allow-dangerous")
    expect([await found("invoice"), await found("mailbox:Copies")]).toEqual([1, 0])
    await expectAsServer()
  })
})

describe("mail in a folder another app removed", () => {
  it("is missing, and the rest of the change is made", async () => {
    const { change, refOf, folders } = await synced()
    const refs = [await refOf("project"), await refOf("invoice")]
    folders.splice(4, 1)
    expect((await change("messages", "star", ...refs)).item).toMatchObject({ changed: 1, missing: 1 })
    expect(folders[0]?.messages[0]?.flags).toContain("\\Flagged")
  })
})

it("the sync a restore names brings back mail older than the default window", async () => {
  const { change, refOf, follow, found, json } = await synced()
  await json("config", "set", "sync_since", "1d")
  const { item } = await change("messages", "delete", await refOf("project"), "--yes")
  const restored = await change("messages", "restore", "--run", item.run_id, "--yes")
  expect(restored.next[0].args).toEqual({ since_time: "2026-08-31", folder: ["Old"] })
  await follow(restored.next[0])
  expect(await found("project")).toBe(1)
})

describe("undoing a Gmail change", () => {
  const gmail = (labels: string[]): FakeFolder[] => [
    { name: "INBOX", uidValidity: 1, messages: [] },
    {
      name: "[Gmail]/All Mail",
      attributes: ["\\All"],
      uidValidity: 2,
      messages: [
        {
          uid: 1,
          raw: raw("invoice", "Invoice", "Pay"),
          emailId: "1001",
          threadId: "2001",
          labels,
          flags: [],
          date: OLD,
        },
      ],
    },
    { name: "[Gmail]/Trash", attributes: ["\\Trash"], uidValidity: 3, messages: [] },
    { name: "Work", uidValidity: 4, messages: [] },
  ]
  const SETS = [["\\Inbox", "Work"], ["\\Inbox"], ["Work"], ["\\Inbox", "Work", "Other"], []]
  for (const command of ["move", "copy"])
    for (const labels of SETS)
      it(`${command} to Work puts back the labels [${labels.join(", ")}]`, async () => {
        const folders = gmail([...labels])
        const { json, refOf } = await harness({ folders, provider: "gmail", gmail: true })
        const { item } = await json("messages", command, await refOf("invoice"), "--folder", "Work")
        expect(folders[1]?.messages[0]?.labels).toContain("Work")
        if (item.changed) await json("messages", "restore", "--run", item.run_id, "--yes")
        expect([...(folders[1]?.messages[0]?.labels ?? [])].sort()).toEqual([...labels].sort())
      })
})

describe("a change that fails part way", () => {
  const failing = async () => {
    let writes = 0
    let failFrom = Number.POSITIVE_INFINITY
    const opened = await synced({ failWrite: () => (++writes >= failFrom ? "refuse" : undefined) })
    return {
      ...opened,
      failAt: (nth: number) => {
        failFrom = writes + nth
      },
    }
  }

  it("names the run, the writes made and the restore, and doctor lists the run", async () => {
    const { mail, refOf, failAt, folders, env } = await failing()
    const ref = await refOf("selfnote")
    failAt(2)
    const failed = await mail(["ya", "messages", "star", ref, "--json"])
    expect(failed.code).not.toBe(0)
    const { error } = JSON.parse(failed.err)
    expect(error).toMatchObject({ code: "provider_unavailable", reason: "mail.write-refused", retry: { safe: false } })
    expect(error.details.writes).toEqual([expect.objectContaining({ op: "flag", messages: 1 })])
    const run = error.details.run_id
    expect(error.message).toContain(`mail ya messages restore --run ${run} --yes`)
    expect(runSummaries(env)).toEqual([expect.objectContaining({ id: run, unfinished: true })])
    failAt(Number.POSITIVE_INFINITY)
    expect((await mail(["ya", "messages", "restore", "--run", run, "--yes", "--json"])).code).toBe(0)
    expect(runSummaries(env).map(({ unfinished }) => unfinished)).toEqual([false, false])
    expect(folders.flatMap(({ messages }) => messages.flatMap(({ flags }) => flags ?? []))).toEqual([])
  })

  it("a restore that stops part way names the run to restore again, and doctor lists neither", async () => {
    const { mail, change, refOf, failAt, folders, env } = await failing()
    const { run_id: run } = (await change("messages", "delete", await refOf("selfnote"), "--yes")).item
    failAt(2)
    const failed = await mail(["ya", "messages", "restore", "--run", run, "--yes", "--json"])
    expect(JSON.parse(failed.err).error.message).toContain(`restore --run ${run} --yes puts back the rest`)
    expect(runSummaries(env).filter(({ unfinished }) => unfinished)).toEqual([])
    failAt(Number.POSITIVE_INFINITY)
    expect((await change("messages", "restore", "--run", run, "--yes")).item).toMatchObject({ restored: 1 })
    expect(uids(folders)).toMatchObject({ INBOX: [1, 3], Sent: [2], Trash: [] })
  })

  it("leaves an email live in the folder its second copy could not leave, and a repeat deletes it", async () => {
    const { mail, change, refOf, failAt, found, expectAsServer, folders } = await failing()
    const ref = await refOf("selfnote")
    failAt(2)
    expect((await mail(["ya", "messages", "delete", ref, "--yes", "--json"])).code).not.toBe(0)
    expect(await found("selfnote")).toBe(1)
    await expectAsServer()
    failAt(Number.POSITIVE_INFINITY)
    expect((await change("messages", "delete", ref, "--yes")).item).toMatchObject({ changed: 1 })
    expect(await found("selfnote")).toBe(0)
    expect(uids(folders)).toMatchObject({ INBOX: [1], Sent: [], Trash: [1, 2] })
  })

  it("closes the record of a run refused before its first write", async () => {
    const { mail, refOf, failAt, env } = await failing()
    const ref = await refOf("invoice")
    failAt(1)
    const failed = await mail(["ya", "messages", "star", ref, "--json"])
    expect(JSON.parse(failed.err).error.message).not.toContain("part way")
    const [run] = runSummaries(env)
    expect(run?.unfinished).toBe(false)
    expect(readFileSync(join(runsDir(env, ADDRESS), `${run?.id}.jsonl`), "utf8")).toContain('"type":"end"')
  })
})

it("a store that cannot be read is an error, not a mailbox with no mail", async () => {
  const { stored } = await synced()
  await stored(async (store) => {
    expect(await storedAccountOf(store, { provider: "email", account: "other@example.com" })).toBeNull()
    const broken = {
      ...store,
      accounts: { ...store.accounts, storedAccount: async () => Promise.reject(new Error("disk")) },
    }
    await expect(storedAccountOf(broken, { provider: "email", account: ADDRESS })).rejects.toThrow("disk")
  })
})
