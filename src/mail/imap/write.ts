import { CliError } from "@wirecat/cli-base"
import type { FetchMessageObject, SearchObject } from "imapflow"
import type { MailWrites, Moved, ServerState } from "../backend.js"
import type { Connections } from "./connection.js"
import { searchUids } from "./search.js"
import type { Writing } from "./writing.js"

const SEARCH_IDS = 100

const range = (uids: readonly number[]) => uids.join(",")

const movedOf = ({ uidMap, uidValidity }: Awaited<ReturnType<Writing["copy"]>>): Moved => ({
  uids: new Map(uidMap ?? []),
  ...(uidValidity === undefined ? {} : { validity: String(uidValidity) }),
})

/** Every change the mail commands make, over imapflow. Each is one command per folder, never repeated. */
export const imapWrites = (pool: Connections): MailWrites => ({
  locate: (folder, { emailIds = [], messageIds = [] }) =>
    pool.inFolder(folder, async (open, validity) => {
      const uids = new Map<string, number>()
      const found = async (queries: SearchObject[], keyOf: (message: FetchMessageObject) => string | undefined) => {
        for (let at = 0; at < queries.length; at += SEARCH_IDS) {
          const part = queries.slice(at, at + SEARCH_IDS)
          const [only, ...more] = part
          const hits = await searchUids(open, only && more.length === 0 ? only : { or: part }, folder)
          if (hits.length === 0) continue
          for (const message of await open.fetchAll(
            hits,
            { uid: true, emailId: true, envelope: true },
            { uid: true },
          )) {
            const key = keyOf(message)
            if (key !== undefined) uids.set(key, message.uid)
          }
        }
      }
      const wantedEmails = new Set(emailIds)
      await found(
        emailIds.map((emailId) => ({ emailId })),
        (message) =>
          message.emailId && wantedEmails.has(String(message.emailId)) ? String(message.emailId) : undefined,
      )
      const wantedMessages = new Set(messageIds)
      await found(
        messageIds.map((messageId) => ({ header: { "message-id": messageId } })),
        (message) => {
          const id = message.envelope?.messageId
          return id && wantedMessages.has(id) ? id : undefined
        },
      )
      return { validity, uids }
    }),

  state: (folder, validity, uids) =>
    pool.inFolder(
      folder,
      async (open) => {
        const states = new Map<number, ServerState>()
        if (uids.length === 0) return states
        const fetched = await open.fetchAll(
          range(uids),
          { uid: true, flags: true, labels: true, envelope: true },
          { uid: true },
        )
        for (const message of fetched)
          states.set(message.uid, {
            flags: [...(message.flags ?? [])].sort(),
            ...(message.labels ? { labels: [...message.labels].sort() } : {}),
            ...(message.envelope?.messageId ? { messageId: message.envelope.messageId } : {}),
          })
        return states
      },
      validity,
    ),

  flag: (folder, validity, uids, { add = [], remove = [] }) =>
    pool.writeIn(
      folder,
      async (open) => {
        if (add.length) await open.addFlags(range(uids), add)
        if (remove.length) await open.removeFlags(range(uids), remove)
      },
      validity,
    ),

  label: (folder, validity, uids, { add = [], remove = [] }) =>
    pool.writeIn(
      folder,
      async (open) => {
        if (add.length) await open.addLabels(range(uids), add)
        if (remove.length) await open.removeLabels(range(uids), remove)
      },
      validity,
    ),

  move: (folder, validity, uids, to) =>
    pool.writeIn(folder, async (open) => movedOf(await open.move(range(uids), to)), validity),

  copy: (folder, validity, uids, to) =>
    pool.writeIn(folder, async (open) => movedOf(await open.copy(range(uids), to)), validity),

  expunge: (folder, validity, uids) =>
    pool.writeIn(
      folder,
      async (open) => {
        if (!open.uidplus)
          throw new CliError(
            "provider_unavailable",
            "the server cannot expunge single messages (no UIDPLUS), so a copy cannot be taken back alone",
            { reason: "mail.no-uidplus" },
          )
        await open.remove(range(uids))
      },
      validity,
    ),

  append: (folder, raw, flags) =>
    pool.writeOnServer(async (open) => {
      const stored = await open.append(folder, raw, flags)
      return {
        ...(stored.uid === undefined ? {} : { uid: stored.uid }),
        ...(stored.uidValidity === undefined ? {} : { validity: String(stored.uidValidity) }),
      }
    }),

  createFolder: (path) => pool.writeOnServer((open) => open.createFolder(path)),
  renameFolder: (path, to) => pool.writeOnServer((open) => open.renameFolder(path, to)),
  deleteFolder: (path) => pool.writeOnServer((open) => open.deleteFolder(path)),
})
