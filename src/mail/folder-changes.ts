import type { AccountKey, MessageStore } from "@wirecat/cli-core"
import { storedAccountOf } from "../store.js"
import type { FolderInfo, MailWrites } from "./backend.js"
import { labelBox, storeBox } from "./organise.js"

/** The store of a mailbox whose folders change; `labels` on Gmail, where a folder is a label on mail in All Mail. */
export interface FolderStore {
  store: MessageStore
  key: AccountKey
  writes: Pick<MailWrites, "locate">
  labels: boolean
  now: () => number
}

type Folders = readonly Pick<FolderInfo, "path">[]

const boxesOf = ({ labels }: FolderStore, path: string) =>
  labels ? [storeBox(path), labelBox(path)] : [storeBox(path)]

const idsIn = async ({ store }: FolderStore, accountId: number, mailbox: string) =>
  (await store.mail.emailRefs({ accountId, mailbox, includeDeleted: true })).map(({ externalId }) => externalId)

/** Takes the folder's stored mail to its new name, and that of each subfolder the server renamed with it. */
export const folderRenamed = async (at: FolderStore, before: Folders, after: Folders, from: string, to: string) => {
  const account = await storedAccountOf(at.store, at.key)
  if (account === null) return
  const now = new Set(after.map(({ path }) => path))
  const was = new Set(before.map(({ path }) => path))
  // A server with a personal namespace puts its prefix before the name asked for: `INBOX.New` for `New`.
  const name = now.has(to) ? to : ([...now].find((path) => !was.has(path) && path.endsWith(to)) ?? to)
  const moved = before.flatMap(({ path }) => {
    const target = path.startsWith(from) ? `${name}${path.slice(from.length)}` : undefined
    return target !== undefined && now.has(target) && !now.has(path) ? [{ path, target }] : []
  })
  const { mail } = at.store
  for (const { path, target } of moved) {
    const boxes = boxesOf(at, target)
    for (const [index, old] of boxesOf(at, path).entries()) {
      const box = boxes[index]
      const ids = await idsIn(at, account.id, old.externalId)
      if (!box || ids.length === 0) continue
      await mail.setMailboxes(account.id, [old, box], new Map(ids.map((id) => [id, [box.externalId]])), at.now())
    }
    const { validity } = await at.writes.locate(target, {})
    const places = await mail.folderEmails(account.id, path, validity)
    if (places.length === 0) continue
    const uids = new Map<string, number[]>()
    for (const { externalId, uid } of places) uids.set(externalId, [...(uids.get(externalId) ?? []), uid])
    await mail.setLocations(account.id, target, validity, uids)
    await mail.forgetLocations(
      account.id,
      path,
      validity,
      places.map(({ uid }) => uid),
    )
  }
}

/** Takes the folder off its stored mail. Mail with no other folder is deleted; on Gmail it stays in All Mail. */
export const folderDeleted = async (at: FolderStore, before: Folders, after: Folders, folder: string) => {
  const account = await storedAccountOf(at.store, at.key)
  if (account === null) return
  const now = new Set(after.map(({ path }) => path))
  const { mail } = at.store
  for (const { path } of before) {
    if (!path.startsWith(folder) || now.has(path)) continue
    if (!at.labels) {
      const only = (await mail.emailRefs({ accountId: account.id, mailbox: path }))
        .filter(({ mailboxes }) => mailboxes.every(({ externalId, kind }) => kind !== null || externalId === path))
        .map(({ externalId }) => externalId)
      await mail.markDeleted(account.id, only, at.now())
    }
    for (const box of boxesOf(at, path)) {
      const ids = await idsIn(at, account.id, box.externalId)
      if (ids.length) await mail.setMailboxes(account.id, [box], new Map(ids.map((id) => [id, []])), at.now())
    }
  }
}
