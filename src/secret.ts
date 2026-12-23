import { execFile } from "node:child_process"
import { Credentials, isMovedRun, type KeyringStore, resolvePaths, systemKeyring } from "@wirecat/cli-base"
import { IDENTITY } from "./identity.js"

export const PASSWORD_SOURCES = ["environment", "keyring", "file", "himalaya"] as const

export type PasswordSource = (typeof PASSWORD_SOURCES)[number]

export type LookupHimalaya = (account: string) => Promise<string | undefined>

/** Reads the entry Himalaya's setup left (`secret-tool … service himalaya account <name>`); no shell, no secret in argv. */
export const secretToolLookup: LookupHimalaya = (account) =>
  new Promise((resolve) => {
    execFile(
      "secret-tool",
      ["lookup", "service", "himalaya", "account", account],
      { timeout: 5000, maxBuffer: 64 * 1024, encoding: "utf8", windowsHide: true },
      (error, stdout) => resolve(error ? undefined : stdout.replace(/\r?\n$/, "") || undefined),
    )
  })

export interface PasswordOptions {
  env: NodeJS.ProcessEnv
  profile: string
  keyring?: KeyringStore | undefined
  himalaya?: LookupHimalaya | undefined
}

/**
 * The app password of one profile: the keyring, or a private file when the keyring fails or the owner chose it
 * (WC-SECR-4); cli-base reads the file first and warns once per run.
 */
export const passwordStore = ({ env, profile, keyring = systemKeyring, himalaya }: PasswordOptions) => {
  // cli-base gives a moved run a temporary entry only with the system keyring; this check must agree with it.
  const moved = keyring === systemKeyring && isMovedRun({ appName: IDENTITY.appName, prefix: IDENTITY.envPrefix, env })
  // A moved run must not reach the owner's real Himalaya entry either (WC-SECR-24).
  const lookupHimalaya = himalaya ?? (moved ? undefined : secretToolLookup)
  const options = {
    configDir: resolvePaths({ appName: IDENTITY.appName, prefix: IDENTITY.envPrefix, env }).config,
    service: IDENTITY.appName,
    isolated: moved,
    envVar: `${IDENTITY.envPrefix}_PASSWORD`,
    keyring,
    env,
  }
  const credentials = new Credentials(options)
  const saved = () => credentials.read(profile)
  return {
    read: async (): Promise<{ secret: string; source: PasswordSource } | undefined> => {
      const found = saved()
      if (found) return found
      const old = await lookupHimalaya?.(profile)
      return old ? { secret: old, source: "himalaya" } : undefined
    },
    /** Where the password went. */
    write: (secret: string, storage: "keyring" | "file" = "keyring"): "keyring" | "file" => {
      if (storage === "file") {
        new Credentials({ ...options, storage: "file" }).write(profile, secret)
        return "file"
      }
      return credentials.write(profile, secret, { signIn: true }) === "keyring" ? "keyring" : "file"
    },
    /**
     * A run with moved folders holding the owner's own password, which it may use but never remove (WC-SECR-24).
     * Compared by value: the run's temporary entry, read first, may hold the same password.
     */
    usesOwnersSignIn: (): boolean => {
      if (!moved) return false
      try {
        const stored = saved()
        return stored?.source === "keyring" && keyring.get(IDENTITY.appName, profile) === stored.secret
      } catch {
        return false
      }
    },
    /**
     * False when no password was stored. A keyring that did not answer throws `credentials.unreachable`: the password
     * may still be in it. The read passes over the environment's password, which would answer without the keyring.
     */
    remove: (): boolean => {
      if (credentials.remove(profile).length > 0) return true
      const { envVar: _, ...stored } = options
      new Credentials(stored).read(profile)
      return false
    },
  }
}
