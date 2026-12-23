import { CliError } from "@wirecat/cli-base"
import type { ImapFlow } from "imapflow"

type Copied = Exclude<Awaited<ReturnType<ImapFlow["messageCopy"]>>, false>

/**
 * The write commands of one connection. imapflow answers `false` or `undefined` alike for a write the server refused
 * and for a line that dropped under it; here both throw, so no caller can take one for a change that was made.
 */
export const writing = (open: ImapFlow) => {
  const made = async <T>(answer: Promise<T | false | undefined>, what: string): Promise<T> => {
    const done = await answer
    if (done) return done
    // The code `mapImapError` reads as a lost line, which a write turns into an unknown outcome.
    if (!open.usable) throw Object.assign(new Error("the connection closed"), { code: "NoConnection" })
    throw new CliError("provider_unavailable", `the server refused to ${what}`, { reason: "mail.write-refused" })
  }

  const uid = { uid: true }
  const has = (capability: string) => open.capabilities.has(capability)
  // IMAP4rev2 has MOVE in its base, once enabled or when the server speaks no rev1.
  const moves = has("MOVE") || open.enabled.has("IMAP4REV2") || (has("IMAP4rev2") && !has("IMAP4rev1"))

  return {
    uidplus: has("UIDPLUS"),

    addFlags: async (range: string, flags: string[]) => {
      await made(open.messageFlagsAdd(range, flags, uid), "add the flags")
    },
    removeFlags: async (range: string, flags: string[]) => {
      await made(open.messageFlagsRemove(range, flags, uid), "remove the flags")
    },
    addLabels: async (range: string, labels: string[]) => {
      await made(open.messageFlagsAdd(range, labels, { ...uid, useLabels: true }), "add the labels")
    },
    removeLabels: async (range: string, labels: string[]) => {
      await made(open.messageFlagsRemove(range, labels, { ...uid, useLabels: true }), "remove the labels")
    },

    copy: (range: string, to: string): Promise<Copied> =>
      made(open.messageCopy(range, to, uid), `copy the messages to ${to}`),

    move: async (range: string, to: string): Promise<Copied> => {
      if (moves) return made(open.messageMove(range, to, uid), `move the messages to ${to}`)
      // imapflow would copy and delete here itself, and answer one `false` for "not copied" and "copied, not removed".
      const copied = await made<Copied>(open.messageCopy(range, to, uid), `move the messages to ${to}`)
      if (!(await open.messageDelete(range, uid)))
        throw new CliError(
          "outcome_unknown",
          `the messages were copied to ${to}, but the server did not confirm that it removed them from the old folder; ` +
            "check both folders before running it again",
          { reason: "mail.move-half-done", retryable: false },
        )
      return copied
    },

    /** `\Deleted` and EXPUNGE: by UID where the server has UIDPLUS, else of everything marked `\Deleted`. */
    remove: async (range: string) => {
      await made(open.messageDelete(range, uid), "remove the messages")
    },

    append: (folder: string, raw: Uint8Array, flags: readonly string[]) =>
      made(open.append(folder, Buffer.from(raw), [...flags]), `store the message in ${folder}`),
    createFolder: async (path: string) => {
      await made(open.mailboxCreate(path), `make the folder ${path}`)
    },
    renameFolder: async (path: string, to: string) => {
      await made(open.mailboxRename(path, to), `rename the folder ${path}`)
    },
    deleteFolder: async (path: string) => {
      await made(open.mailboxDelete(path), `delete the folder ${path}`)
    },
  }
}

export type Writing = ReturnType<typeof writing>
