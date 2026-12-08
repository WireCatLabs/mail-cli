import { chmodSync, mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { PassThrough, Readable } from "node:stream"
import { memoryKeyring } from "@wirecat/cli-base"
import { constants, openStore } from "@wirecat/cli-core"
import { afterEach, describe, expect, it } from "vitest"
import type { MailEnvironment } from "./commands/context.js"
import type { MailCredential, MailEndpoint, RunBounds } from "./mail/backend.js"
import { imapBackend } from "./mail/imap/index.js"
import { GOOGLE_MAIL_SCOPE, MICROSOFT_IMAP_SCOPE, MICROSOFT_SMTP_SCOPE, recordSignIn, signInRecords } from "./oauth.js"
import { run } from "./program.js"
import { providerFor } from "./providers.js"
import { type FakeImap, startFakeImap } from "./testing/fake-imap.js"
import { type FakeSmtp, startFakeSmtp } from "./testing/fake-smtp.js"

const CLIENT = "11111111-2222-3333-4444-555555555555"

let imap: FakeImap | undefined
let smtp: FakeSmtp | undefined
afterEach(async () => {
  await imap?.close()
  await smtp?.close()
  imap = undefined
  smtp = undefined
})

const message = (address: string) =>
  `Message-ID: <hello@example.com>\r\nDate: Tue, 27 Oct 2026 10:00:00 +0000\r\nFrom: Ann <ann@example.com>\r\n` +
  `To: ${address}\r\nSubject: Hello\r\n\r\nHi there\r\n`

/**
 * A fake provider: a token endpoint (with Google's userinfo and revoke), a browser that consents at once, and IMAP and
 * SMTP that take only its tokens.
 */
const harness = async (
  address = "me@outlook.com",
  mx = "mx.example.net",
  granted = `${MICROSOFT_IMAP_SCOPE} ${MICROSOFT_SMTP_SCOPE}`,
) => {
  const accepted: string[] = []
  const sendable: string[] = []
  imap = await startFakeImap({
    login: address,
    password: "no-password-here",
    tokens: accepted,
    folders: [
      { name: "INBOX", messages: [{ uid: 1, raw: message(address), flags: [] }] },
      { name: "Sent Items", attributes: ["\\Sent"], messages: [] },
    ],
  })
  smtp = await startFakeSmtp({ login: address, password: "no-password-here", tokens: sendable })
  const ports = { imap: imap.port, smtp: smtp.port }
  const keyring = memoryKeyring()
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    WCMAIL_CONFIG_DIR: mkdtempSync(join(tmpdir(), "config-")),
    WCMAIL_STATE_DIR: mkdtempSync(join(tmpdir(), "state-")),
    MEMO_STATE_DIR: mkdtempSync(join(tmpdir(), "memo-state-")),
    WCAT_STATE_DIR: mkdtempSync(join(tmpdir(), "wcat-state-")),
    MESSAGING_STORE: join(mkdtempSync(join(tmpdir(), "store-")), "wirecat.db"),
  }
  delete env.CI
  const server = {
    accepts: true,
    sends: true,
    issued: 0,
    account: address,
    revoked: 0,
    lookup: "ok" as "ok" | "refused" | "down" | "unverified",
    sendAs: [] as { sendAsEmail: string; isPrimary?: boolean; verificationStatus?: string }[] | "refused",
    sendAsTokens: [] as string[],
  }
  const tokenCalls: URLSearchParams[] = []
  const fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url).includes("/userinfo")) {
      if (server.lookup === "down") throw new TypeError("fetch failed")
      if (server.lookup === "refused") return new Response("", { status: 401 })
      return Response.json({ email: server.account, email_verified: server.lookup !== "unverified" })
    }
    if (String(url).includes("/settings/sendAs")) {
      server.sendAsTokens.push(new Headers(init?.headers).get("authorization") ?? "")
      if (server.sendAs === "refused") return new Response("", { status: 403 })
      return Response.json({ sendAs: server.sendAs })
    }
    if (String(url).includes("/revoke")) {
      server.revoked += 1
      return new Response("", { status: 200 })
    }
    const body = new URLSearchParams(String(init?.body))
    tokenCalls.push(body)
    server.issued += 1
    const access = `synthetic-access-${server.issued}`
    if (server.accepts) accepted.push(access)
    if (server.sends) sendable.push(access)
    return Response.json({
      access_token: access,
      refresh_token: `synthetic-refresh-${server.issued}`,
      expires_in: 3600,
      scope: granted,
      token_type: "Bearer",
    })
  }) as typeof globalThis.fetch
  const authorizeUrls: URL[] = []
  const browser = { opened: 0 }
  const consent = async (url: string) => {
    const authorize = new URL(url)
    authorizeUrls.push(authorize)
    const callback = new URL(authorize.searchParams.get("redirect_uri") ?? "")
    callback.search = new URLSearchParams({
      code: "synthetic-code",
      state: authorize.searchParams.get("state") ?? "",
    }).toString()
    await globalThis.fetch(callback)
  }
  const openBrowser = async (url: string) => {
    browser.opened += 1
    await consent(url)
  }
  const streams: string[] = []
  /** Follows the printed sign-in link, as a person does after `--no-browser`. */
  const followLink = (text: string) => {
    const link = /sign-in: (\S+)/.exec(text)?.[1]
    if (link) void consent(link)
  }
  const mail = async (argv: string[], more: NodeJS.ProcessEnv = {}, extra: Partial<MailEnvironment> = {}) => {
    const out: string[] = []
    const err: string[] = []
    const code = await run(argv, {
      streams: {
        data: (text) => out.push(text),
        diagnostic: (text) => {
          err.push(text)
          if (argv.includes("--no-browser")) followLink(text)
        },
      },
      tty: false,
      env: { ...env, ...more },
      keyring,
      himalaya: async () => undefined,
      discovery: { mx: async () => [mx], fetch: async () => new Response("", { status: 404 }) },
      stdin: Readable.from([]),
      fetch,
      openBrowser,
      backend: (endpoint: MailEndpoint, credential: MailCredential, bounds: RunBounds = {}) =>
        imapBackend(
          {
            ...endpoint,
            host: "127.0.0.1",
            port: ports.imap,
            security: "plain",
            ...(endpoint.smtp ? { smtp: { host: "127.0.0.1", port: ports.smtp, security: "plain" } } : {}),
          },
          credential,
          { sleep: async () => {}, ...bounds },
        ),
      ...extra,
    } satisfies MailEnvironment)
    streams.push(...out, ...err)
    return { code, out: out.join("\n"), err: err.join("\n") }
  }
  const config = () => JSON.parse(readFileSync(join(env.WCMAIL_CONFIG_DIR as string, "config.json"), "utf8"))
  const entry = (kind = "microsoft") => keyring.get("mail-cli", `oauth:${kind}:work`)
  const leaked = () => streams.join("\n").match(/synthetic-(access|refresh)/)
  return { mail, env, config, entry, leaked, server, accepted, sendable, tokenCalls, authorizeUrls, keyring, browser }
}

const item = (text: string) => JSON.parse(text).item
/** The error is the last line of stderr; notes may come before it. */
const failure = (err: string) => JSON.parse(err.trim().split("\n").at(-1) ?? "{}").error

const ownApp = async (mail: Awaited<ReturnType<typeof harness>>["mail"]) => {
  const set = await mail(["config", "set", "--defaults", "microsoft_client_id", CLIENT, "--json"])
  expect(set.code, set.err).toBe(0)
}

describe("Microsoft sign-in", { timeout: 20_000 }, () => {
  it("signs in to Outlook in the browser, checks IMAP before saving, then syncs and sends with the token", async () => {
    const { mail, config, entry, leaked, tokenCalls, authorizeUrls, sendable } = await harness()
    await ownApp(mail)
    const started = await mail(["work", "session", "start", "--address", "me@outlook.com", "--json"])
    expect(started.code, started.err).toBe(0)
    expect(item(started.out)).toMatchObject({
      signed_in: true,
      auth: "oauth",
      provider: "microsoft",
      client: "own",
      created: true,
      scopes: [MICROSOFT_IMAP_SCOPE, MICROSOFT_SMTP_SCOPE],
    })
    expect(started.err).toContain("read and change your mail over IMAP")
    expect(authorizeUrls[0]?.searchParams.get("client_id")).toBe(CLIENT)
    const redirect = authorizeUrls[0]?.searchParams.get("redirect_uri")
    expect(redirect).toMatch(/^http:\/\/localhost:\d+\/callback$/)
    expect(tokenCalls[0]?.get("redirect_uri")).toBe(redirect)
    expect(authorizeUrls[0]?.searchParams.get("login_hint")).toBe("me@outlook.com")
    expect(authorizeUrls[0]?.searchParams.get("scope")).toContain("offline_access")
    expect(tokenCalls[0]?.get("code_verifier")).toBeTruthy()
    expect(tokenCalls[0]?.has("client_secret")).toBe(false)
    expect(config().profiles.work).toMatchObject({ address: "me@outlook.com", auth: "oauth" })
    expect(JSON.parse(entry() ?? "{}")).toMatchObject({ provider: "microsoft", clientId: CLIENT })

    const synced = await mail(["work", "sync", "--since-time", "2026-01-01", "--json"])
    expect(synced.code, synced.err).toBe(0)
    const sent = await mail(["work", "messages", "send", "--to", "me@outlook.com", "--subject", "Self", "Hi", "--json"])
    expect(sent.code, sent.err).toBe(0)
    expect(item(sent.out)).toMatchObject({ sent: true, accepted: 1 })
    expect(smtp?.tokensTried).toEqual([sendable[0]])
    expect(leaked()).toBeNull()
  })

  it("prints the link instead of opening the browser with --no-browser", async () => {
    const { mail, browser } = await harness()
    await ownApp(mail)
    const started = await mail(["work", "session", "start", "--address", "me@outlook.com", "--no-browser", "--json"])
    expect(started.code, started.err).toBe(0)
    expect(started.err).toContain("Open Microsoft sign-in: https://login.microsoftonline.com/common/oauth2/v2.0/")
    expect(browser.opened).toBe(0)
  })

  it("tells a window the sign-in link and the login check as JSON lines with --answer-stdin", async () => {
    const { mail, leaked } = await harness()
    await ownApp(mail)
    const started = await mail(
      ["work", "session", "start", "--address", "me@outlook.com", "--json", "--answer-stdin"],
      {},
      { stdin: new PassThrough() },
    )
    expect(started.code, started.err).toBe(0)
    const events = started.err
      .split("\n")
      .filter((line) => line.startsWith("{"))
      .map((line) => JSON.parse(line))
    const link = events.find((event) => event.event === "open_url")
    expect(link).toMatchObject({ purpose: "Sign in to Microsoft and allow access" })
    expect(link.url).toMatch(/^https:\/\/login\.microsoftonline\.com\//)
    expect(events).toContainEqual({
      event: "progress",
      step: "login",
      message: "checking the sign-in with outlook.office365.com",
    })
    expect(started.err).not.toContain("Open Microsoft sign-in:")
    expect(item(started.out)).toMatchObject({ signed_in: true, auth: "oauth" })
    expect(leaked()).toBeNull()
  })

  it("saves neither the sign-in nor the profile when the server refuses the new token", async () => {
    const { mail, env, entry, server } = await harness()
    await ownApp(mail)
    server.accepts = false
    const refused = await mail(["work", "session", "start", "--address", "me@outlook.com", "--json"])
    expect(refused.code).not.toBe(0)
    expect(entry()).toBeNull()
    const profiles = await mail(["session", "list", "--json"])
    expect(JSON.parse(profiles.out).items).toEqual([])
    expect(readFileSync(join(env.WCMAIL_CONFIG_DIR as string, "config.json"), "utf8")).not.toContain("outlook.com")
  })

  it("a token refused at sign-in names Outlook.com's IMAP switch and claims no refresh", async () => {
    const { mail, server, leaked } = await harness()
    await ownApp(mail)
    server.accepts = false
    const refused = await mail(["work", "session", "start", "--address", "me@outlook.com", "--json"])
    expect(failure(refused.err)).toMatchObject({ reason: "mail.oauth-refused" })
    expect(refused.err).toContain("Let devices and apps use IMAP")
    expect(refused.err).not.toContain("after a refresh")
    expect(leaked()).toBeNull()
  })

  it("refreshes once when the server refuses a token that still looks fresh, then asks for a new sign-in", async () => {
    const { mail, accepted, server, tokenCalls, leaked } = await harness()
    await ownApp(mail)
    expect((await mail(["work", "session", "start", "--address", "me@outlook.com", "--json"])).code).toBe(0)
    accepted.splice(0)
    const synced = await mail(["work", "sync", "--since-time", "2026-01-01", "--json"])
    expect(synced.code, synced.err).toBe(0)
    expect(tokenCalls.map((call) => call.get("grant_type"))).toEqual(["authorization_code", "refresh_token"])
    expect(tokenCalls[1]?.get("refresh_token")).toBe("synthetic-refresh-1")

    accepted.splice(0)
    server.accepts = false
    const again = await mail(["work", "sync", "--json"])
    expect(again.code).not.toBe(0)
    expect(failure(again.err)).toMatchObject({ reason: "mail.oauth-refused" })
    expect(again.err).toContain("mail work session start")
    expect(tokenCalls).toHaveLength(3)
    expect(leaked()).toBeNull()
  })

  it("signs in with WireCat's own app when the config names none", async () => {
    const { mail, authorizeUrls, tokenCalls } = await harness()
    const started = await mail(["work", "session", "start", "--address", "me@outlook.com", "--json"])
    expect(started.code, started.err).toBe(0)
    expect(item(started.out)).toMatchObject({ provider: "microsoft", client: "wirecat", source: "constants" })
    expect(authorizeUrls[0]?.searchParams.get("client_id")).toBe(constants().microsoft.app.client_id)
    expect(tokenCalls[0]?.get("redirect_uri")).toMatch(/^http:\/\/localhost:\d+\/callback$/)
  })

  it("shows the sign-in without tokens, and session end forgets it and names where Microsoft lists the app", async () => {
    const { mail, entry, leaked } = await harness()
    await ownApp(mail)
    expect((await mail(["work", "session", "start", "--address", "me@outlook.com", "--json"])).code).toBe(0)
    const status = await mail(["work", "session", "status", "--check", "--json"])
    expect(status.code, status.err).toBe(0)
    expect(item(status.out)).toMatchObject({
      state: "saved",
      auth: "oauth",
      verified: true,
      oauth: { provider: "microsoft", client: "own", scopes: [MICROSOFT_IMAP_SCOPE, MICROSOFT_SMTP_SCOPE] },
    })
    expect(item(status.out).oauth.signed_in_at).toBeTruthy()

    const doctor = await mail(["doctor", "--json"])
    expect(item(doctor.out).oauth).toEqual([
      {
        profile: "work",
        provider: "microsoft",
        oauth_client: { client: "own", source: "config" },
        signed_in_at: expect.any(String),
        signed_in_at_local: expect.any(String),
        sends: true,
      },
    ])

    const ended = await mail(["work", "session", "end", "--json"])
    expect(item(ended.out)).toMatchObject({ ended: true, mail: "retained" })
    expect(ended.err).toContain("microsoft.com/consent")
    expect(entry()).toBeNull()
    expect(item((await mail(["work", "session", "status", "--json"])).out)).toMatchObject({ state: "missing" })
    expect((await mail(["doctor", "--json"])).err).toContain("no OAuth sign-in on record")
    expect(leaked()).toBeNull()
  })
})

describe("Microsoft 365", { timeout: 20_000 }, () => {
  it("is found by its MX, sends through smtp.office365.com, and names SMTP AUTH when sending is refused", async () => {
    expect(providerFor("me@contoso.example", "outlook.office365.com")?.smtp.host).toBe("smtp.office365.com")
    expect(providerFor("me@outlook.com", "outlook.office365.com")?.smtp.host).toBe("smtp-mail.outlook.com")
    const { mail, config, server } = await harness("me@contoso.example", "contoso-example.mail.protection.outlook.com")
    await ownApp(mail)
    server.sends = false
    const started = await mail(["work", "session", "start", "--address", "me@contoso.example", "--json"])
    expect(started.code, started.err).toBe(0)
    expect(started.err).toContain("Authenticated SMTP")
    expect(config().profiles.work).toMatchObject({ imap_host: "outlook.office365.com", auth: "oauth" })
    expect((await mail(["work", "sync", "--since-time", "2026-01-01", "--json"])).code).toBe(0)
    const sent = await mail(["work", "messages", "send", "--to", "me@contoso.example", "--subject", "S", "x", "--json"])
    expect(sent.code, sent.err).not.toBe(0)
    expect(failure(sent.err), sent.err).toMatchObject({ reason: "mail.smtp-auth-disabled" })
  })
})

describe("Gmail with your own Google app", { timeout: 20_000 }, () => {
  const gmail = () => harness("me@gmail.com", "aspmx.l.google.com", `openid email ${GOOGLE_MAIL_SCOPE}`)
  const clientFile = (mode = 0o600) => {
    const file = join(mkdtempSync(join(tmpdir(), "client-")), "client.json")
    writeFileSync(file, JSON.stringify({ installed: { client_id: "own-client", client_secret: "own-public-secret" } }))
    chmodSync(file, mode)
    return file
  }
  const start = ["work", "session", "start", "--address", "me@gmail.com", "--json"]

  it("counts the aliases Gmail accepted as the owner's, and keeps the last list when Gmail refuses", async () => {
    const { mail, env, server, leaked } = await gmail()
    server.sendAs = [
      { sendAsEmail: "me@gmail.com", isPrimary: true },
      { sendAsEmail: "Me.Alias@Example.com", verificationStatus: "accepted" },
      { sendAsEmail: "pending@example.com", verificationStatus: "pending" },
    ]
    expect((await mail([...start, "--client-file", clientFile()])).code).toBe(0)
    const sync = async () => {
      const synced = await mail(["work", "sync", "--since-time", "2026-01-01", "--folder", "INBOX", "--json"])
      expect(synced.code, synced.err).toBe(0)
      const store = await openStore({ env })
      try {
        const own = await store.sync.syncState({ provider: "email", account: "me@gmail.com" }, "mail_own_addresses")
        return { sendAs: item(synced.out).send_as, own: JSON.parse(own?.value ?? "[]") }
      } finally {
        await store.close()
      }
    }

    expect(await sync()).toEqual({ sendAs: { aliases: 1 }, own: ["me.alias@example.com"] })
    expect(server.sendAsTokens.at(-1)).toMatch(/^Bearer synthetic-access-/)
    server.sendAs = "refused"
    expect(await sync()).toEqual({
      sendAs: { aliases: 1, unread: "Gmail answered HTTP 403" },
      own: ["me.alias@example.com"],
    })
    expect(leaked()).toBeNull()
  })

  it("signs in with the client file, keeps its secret to refresh, and checks the account", async () => {
    const { mail, entry, accepted, tokenCalls, config, leaked } = await gmail()
    const started = await mail([...start, "--client-file", clientFile()])
    expect(started.code, started.err).toBe(0)
    expect(item(started.out)).toMatchObject({ provider: "google", client: "own" })
    expect(tokenCalls[0]?.get("redirect_uri")).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/callback$/)
    expect(config().profiles.work).toMatchObject({ imap_host: "imap.gmail.com", auth: "oauth" })
    expect(JSON.parse(entry("google") ?? "{}")).toMatchObject({
      clientId: "own-client",
      clientSecret: "own-public-secret",
    })
    accepted.splice(0)
    const checked = await mail(["work", "session", "status", "--check", "--json"])
    expect(checked.code, checked.err).toBe(0)
    expect(tokenCalls[1]?.get("grant_type")).toBe("refresh_token")
    expect(tokenCalls[1]?.get("client_secret")).toBe("own-public-secret")
    expect(leaked()).toBeNull()
  })

  it("refuses another Google account and a client file others can read, keeping nothing", async () => {
    const { mail, entry, server } = await gmail()
    if (process.platform !== "win32")
      expect(failure((await mail([...start, "--client-file", clientFile(0o644)])).err)).toMatchObject({
        reason: "sign-in.client-file-open",
      })
    server.account = "someone.else@gmail.com"
    const wrong = await mail([...start, "--client-file", clientFile()])
    expect(failure(wrong.err)).toMatchObject({ reason: "profile.wrong-account" })
    expect(entry("google")).toBeNull()
    expect(JSON.parse((await mail(["session", "list", "--json"])).out).items).toEqual([])
  })

  it("doctor warns from day 6 about a Testing app, and session end --revoke asks Google once", async () => {
    const { mail, env, entry, server } = await gmail()
    expect((await mail([...start, "--client-file", clientFile()])).code).toBe(0)
    expect((await mail(["doctor", "--json"])).err).not.toContain("Testing")
    const records = join(env.WCMAIL_STATE_DIR as string, "sign-ins.json")
    const saved = JSON.parse(readFileSync(records, "utf8"))
    saved.work.signed_in_at = new Date(Date.now() - 6.5 * 86_400_000).toISOString()
    writeFileSync(records, JSON.stringify(saved))
    const doctor = await mail(["doctor", "--json"])
    expect(item(doctor.out).oauth[0]).toMatchObject({ provider: "google", testing_expiry_risk: true })
    expect(doctor.err).toContain("Testing")

    const ended = await mail(["work", "session", "end", "--revoke", "--json"])
    expect(item(ended.out)).toMatchObject({ ended: true, revoked: true })
    expect(ended.err).toContain("every sign-in of this Google project")
    expect(server.revoked).toBe(1)
    expect(entry("google")).toBeNull()
  })
})

describe("Gmail with WireCat's Google app", { timeout: 20_000 }, () => {
  const gmail = () => harness("me@gmail.com", "aspmx.l.google.com", `openid email ${GOOGLE_MAIL_SCOPE}`)
  const start = ["work", "session", "start", "--address", "me@gmail.com", "--json"]

  it("starts a new Gmail profile over OAuth with --method oauth, and no client of the owner's", async () => {
    const { mail, authorizeUrls, config, entry, leaked } = await gmail()
    const started = await mail([...start, "--method", "oauth"])
    expect(started.code, started.err).toBe(0)
    expect(item(started.out)).toMatchObject({ provider: "google", client: "wirecat", source: "constants" })
    expect(authorizeUrls.at(-1)?.searchParams.get("client_id")).toBe(constants().google.app.client_id)
    expect(config().profiles.work).toMatchObject({ imap_host: "imap.gmail.com", auth: "oauth" })
    expect(JSON.parse(entry("google") ?? "{}")).toMatchObject({ clientId: constants().google.app.client_id })
    expect(leaked()).toBeNull()
  })

  it("refuses a --method that is unknown, contradicts the client file, or differs from the profile's", async () => {
    const { mail } = await gmail()
    for (const words of [
      ["--method", "browser"],
      ["--method", "app-password", "--client-file", "/nowhere/client.json"],
    ])
      expect(failure((await mail([...start, ...words])).err), words.join(" ")).toMatchObject({
        code: "validation_error",
        param: "method",
      })
    expect((await mail([...start, "--method", "oauth"])).code).toBe(0)
    const switched = await mail(["work", "session", "start", "--method", "app-password", "--json"])
    expect(failure(switched.err)).toMatchObject({ code: "validation_error", param: "method" })
    expect(failure(switched.err).message).toContain("config set auth app-password")
  })
})

describe("Google sign-in edges", { timeout: 20_000 }, () => {
  const gmail = () => harness("me@gmail.com", "aspmx.l.google.com", `openid email ${GOOGLE_MAIL_SCOPE}`)
  const file = () => {
    const path = join(mkdtempSync(join(tmpdir(), "client-")), "client.json")
    writeFileSync(path, JSON.stringify({ installed: { client_id: "own-client" } }), { mode: 0o600 })
    return path
  }
  const start = ["work", "session", "start", "--address", "me@gmail.com", "--json"]

  it("fails the sign-in when Google's account lookup is down, refused or unverified", async () => {
    const { mail, server, entry } = await gmail()
    for (const [lookup, code] of [
      ["down", "provider_unavailable"],
      ["refused", "authentication_error"],
      ["unverified", "authentication_error"],
    ] as const) {
      server.lookup = lookup
      expect(failure((await mail([...start, "--client-file", file()])).err), lookup).toMatchObject({ code })
    }
    expect(entry("google")).toBeNull()
  })

  it("signs an OAuth Gmail profile in again with WCMAIL_GOOGLE_CLIENT_ID, and with WireCat's app without one", async () => {
    const { mail, authorizeUrls, tokenCalls } = await gmail()
    expect((await mail([...start, "--client-file", file()])).code).toBe(0)
    const again = await mail(["work", "session", "start", "--json"], { WCMAIL_GOOGLE_CLIENT_ID: "env-client" })
    expect(again.code, again.err).toBe(0)
    expect(authorizeUrls.at(-1)?.searchParams.get("client_id")).toBe("env-client")
    const wirecat = await mail(["work", "session", "start", "--json"])
    expect(wirecat.code, wirecat.err).toBe(0)
    expect(item(wirecat.out)).toMatchObject({ client: "wirecat", source: "constants" })
    expect(authorizeUrls.at(-1)?.searchParams.get("client_id")).toBe(constants().google.app.client_id)
    expect(tokenCalls.at(-1)?.get("client_secret")).toBe(constants().google.app.client_secret)
    expect(item((await mail(["doctor", "--json"])).out).oauth[0].oauth_client).toEqual({
      client: "wirecat",
      source: "constants",
    })
  })

  it("takes the profile's google_client_id before WireCat's app, with the secret from the environment", async () => {
    const { mail, authorizeUrls, tokenCalls } = await gmail()
    expect((await mail([...start, "--client-file", file()])).code).toBe(0)
    const set = await mail(["config", "set", "--defaults", "google_client_id", "config-client", "--json"])
    expect(set.code, set.err).toBe(0)
    const started = await mail(["work", "session", "start", "--json"], { WCMAIL_GOOGLE_CLIENT_SECRET: "env-secret" })
    expect(started.code, started.err).toBe(0)
    expect(item(started.out)).toMatchObject({ client: "own", source: "config" })
    expect(authorizeUrls.at(-1)?.searchParams.get("client_id")).toBe("config-client")
    expect(tokenCalls.at(-1)?.get("client_secret")).toBe("env-secret")
  })
})

it("keeps the sign-in records in a folder only the owner can open", async () => {
  const state = join(mkdtempSync(join(tmpdir(), "mail-sign-ins-")), "state")
  const env = { WCMAIL_STATE_DIR: state }
  await recordSignIn(env, "work", {
    provider: "google",
    client: "wirecat",
    signed_in_at: "2026-11-05T00:00:00.000Z",
    scopes: [GOOGLE_MAIL_SCOPE],
  })
  if (process.platform === "win32") return
  expect(statSync(state).mode & 0o777).toBe(0o700)
  expect(statSync(join(state, "sign-ins.json")).mode & 0o777).toBe(0o600)
})

it("keeps every profile's record when sign-ins finish at the same time", async () => {
  const env = { WCMAIL_STATE_DIR: join(mkdtempSync(join(tmpdir(), "mail-sign-ins-")), "state") }
  const profiles = ["work", "home", "shop", "club", "team", "side"]
  await Promise.all(
    profiles.map((profile) =>
      recordSignIn(env, profile, {
        provider: "microsoft",
        client: "wirecat",
        signed_in_at: "2026-11-13T00:00:00.000Z",
        scopes: [MICROSOFT_IMAP_SCOPE],
      }),
    ),
  )
  expect(Object.keys(signInRecords(env)).sort()).toEqual([...profiles].sort())
})
