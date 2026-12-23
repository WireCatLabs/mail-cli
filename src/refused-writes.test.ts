import { describe, expect, it } from "vitest"
import { runSummaries } from "./mail/changes.js"
import type { FakeFolder, FakeOptions } from "./testing/fake-imap.js"
import { harness, OLD, raw } from "./testing/mailbox.js"

type Failure = ReturnType<NonNullable<FakeOptions["failWrite"]>>

const mailbox = (): FakeFolder[] => [
  {
    name: "INBOX",
    uidValidity: 11,
    messages: [{ uid: 1, raw: raw("invoice", "Invoice October", "Pay the invoice"), flags: [], date: OLD }],
  },
  { name: "Archive", attributes: ["\\Archive"], uidValidity: 12, messages: [] },
  { name: "Trash", attributes: ["\\Trash"], uidValidity: 13, messages: [] },
  { name: "Drafts", attributes: ["\\Drafts"], uidValidity: 15, messages: [] },
]

const uids = (folders: FakeFolder[]) =>
  Object.fromEntries(folders.map(({ name, messages }) => [name, messages.map(({ uid }) => uid)]))

/** A synced mailbox whose server fails the write verbs a test sets from then on. */
const failing = async (options: Partial<FakeOptions> = {}) => {
  const folders = mailbox()
  const fail: Record<string, Failure> = {}
  const opened = await harness({ folders, failWrite: (verb) => fail[verb], ...options })
  const refs = () =>
    opened.stored((store, id) => store.mail.emailRefs({ accountId: id, includeDeleted: true }).then(([first]) => first))
  return { ...opened, folders, fail, refs, ref: await opened.refOf("invoice") }
}

const error = (text: string) => JSON.parse(text).error

const WRITES: [verb: string, command: string[]][] = [
  ["MOVE", ["move", "--folder", "Archive"]],
  ["MOVE", ["delete", "--yes"]],
  ["COPY", ["copy", "--folder", "Archive"]],
  ["STORE", ["star"]],
]

describe("a write the server does not confirm", () => {
  for (const [verb, [name = "", ...rest]] of WRITES) {
    it(`messages ${name}: a refusal fails and leaves the store as it was`, async () => {
      const { mail, fail, folders, ref, refs } = await failing()
      const before = await refs()
      fail[verb] = "refuse"
      const failed = await mail(["ya", "messages", name, ref, ...rest, "--json"])
      expect(failed.code).not.toBe(0)
      expect(error(failed.err)).toMatchObject({
        code: "provider_unavailable",
        reason: "mail.write-refused",
      })
      expect(uids(folders)).toMatchObject({ INBOX: [1], Archive: [], Trash: [] })
      expect(await refs()).toEqual(before)
    })

    for (const how of ["drop", "drop-after"] as const)
      it(`messages ${name}: a line that closes (${how}) is an unknown outcome and leaves the store as it was`, async () => {
        const { mail, fail, ref, refs, commands } = await failing()
        const before = await refs()
        fail[verb] = how
        const failed = await mail(["ya", "messages", name, ref, ...rest, "--json"])
        expect(failed.code).not.toBe(0)
        expect(error(failed.err)).toMatchObject({ code: "outcome_unknown", retry: { safe: false } })
        expect(await refs()).toEqual(before)
        expect(commands().filter((line) => line.startsWith(`UID ${verb}`))).toHaveLength(1)
      })
  }

  it("undoes a move whose answer never came, from the record written before it went", async () => {
    const { mail, fail, folders, ref, env } = await failing()
    fail.MOVE = "drop-after"
    await mail(["ya", "messages", "delete", ref, "--yes", "--json"])
    expect(uids(folders)).toMatchObject({ INBOX: [], Trash: [1] })
    fail.MOVE = undefined
    const [run] = runSummaries(env)
    const restored = await mail(["ya", "messages", "restore", "--run", run?.id ?? "", "--yes", "--json"])
    expect(restored.code, restored.err).toBe(0)
    expect(uids(folders)).toMatchObject({ INBOX: [2], Trash: [] })
  })

  it("fails a restore the server refuses", async () => {
    const { mail, fail, folders, ref } = await failing()
    const moved = JSON.parse((await mail(["ya", "messages", "move", ref, "--folder", "Archive", "--json"])).out).item
    fail.MOVE = "refuse"
    const failed = await mail(["ya", "messages", "restore", "--run", moved.run_id, "--yes", "--json"])
    expect(error(failed.err)).toMatchObject({ reason: "mail.write-refused" })
    expect(uids(folders)).toMatchObject({ INBOX: [], Archive: [1] })
  })
})

describe("a move on a server without MOVE", () => {
  it("copies, then removes the original", async () => {
    const { json, folders, ref } = await failing({ without: ["MOVE"] })
    expect((await json("messages", "move", ref, "--folder", "Archive")).item).toMatchObject({ changed: 1 })
    expect(uids(folders)).toMatchObject({ INBOX: [], Archive: [1] })
  })

  it("is refused while nothing was copied", async () => {
    const { mail, fail, folders, ref } = await failing({ without: ["MOVE"] })
    fail.COPY = "refuse"
    const failed = await mail(["ya", "messages", "move", ref, "--folder", "Archive", "--json"])
    expect(error(failed.err)).toMatchObject({ reason: "mail.write-refused" })
    expect(uids(folders)).toMatchObject({ INBOX: [1], Archive: [] })
  })

  for (const verb of ["STORE", "EXPUNGE"])
    it(`says the mail may be in both folders when the ${verb} of the original fails`, async () => {
      const { mail, fail, folders, ref, refs } = await failing({ without: ["MOVE"] })
      const before = await refs()
      fail[verb] = "refuse"
      const failed = await mail(["ya", "messages", "move", ref, "--folder", "Archive", "--json"])
      expect(error(failed.err)).toMatchObject({
        code: "outcome_unknown",
        reason: "mail.move-half-done",
        retry: { safe: false },
      })
      expect(uids(folders)).toMatchObject({ INBOX: [1], Archive: [1] })
      expect(await refs()).toEqual(before)
    })
})

describe("drafts update when the old version cannot be moved", () => {
  for (const how of ["refuse", "drop"] as const)
    it(`answers the saved version and says the old one may still be there (${how})`, async () => {
      const { mail, json, fail, folders } = await failing()
      const { id } = (await json("drafts", "create", "--to", "ann@example.com", "--subject", "Plan", "First")).item
      fail.MOVE = how
      const updated = await mail(["ya", "drafts", "update", id, "Second", "--json"])
      expect(updated.code, updated.err).toBe(0)
      const { item } = JSON.parse(updated.out)
      expect(item).toMatchObject({ applied: true, uid: 2, replaced_uid: 1 })
      expect(item).not.toHaveProperty("old_version_in")
      expect(item.hint).toContain("may still be in Drafts")
      expect(updated.err).toContain("may still be in Drafts")
      expect(uids(folders)).toMatchObject({ Drafts: [1, 2], Trash: [] })
    })
})
