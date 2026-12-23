import { CliError } from "@wirecat/cli-base"
import { type AccountKey, type MessageStore, openAppStore } from "@wirecat/cli-core"
import { IDENTITY } from "./identity.js"

export const PROVIDER = { name: "email", kind: "mail", aliases: [], command: IDENTITY.command } as const

/** The shared store, with the `email` provider entry written so every other CLI's search knows it (WC-ARCH-21). */
export const openMailStore = (env: NodeJS.ProcessEnv, { readOnly = false } = {}): Promise<MessageStore> =>
  openAppStore(env, { app: IDENTITY, provider: PROVIDER, readOnly })

/** The mailbox's row in the store, or `null` when none of its mail is stored; a store that cannot be read throws. */
export const storedAccountOf = (store: MessageStore, key: AccountKey) =>
  store.accounts.storedAccount(key).catch((error: unknown) => {
    if (error instanceof CliError && error.code === "not_found") return null
    throw error
  })
