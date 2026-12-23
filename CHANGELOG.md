# Changelog

Notable changes to `@wirecat/mail-cli`. One section per version, newest first.

## 0.48.2 — 23.12.2026

### Fixed

- **An mbox file imported from a date on is read again when more of it is asked for** (cli-core 3.23.0). After a
  `messages import --since-time`, importing the same file whole listed nothing and said it was complete. The first
  import of a file after this update reads it once more.
- **A deleted email takes the summary a model wrote of it** (cli-core 3.23.0). Emails deleted before keep theirs.
- **`store recover` stopped half way no longer leaves you without a store** (cli-core 3.23.0).
- **A schedule's timer finds Node when it starts an installer's link** (cli-core 3.22.14). Under npm with mise or nvm it
  ended with status 127.
- **A mail server that is down is no longer reported as a locked keyring** (cli-base 3.9.0). The reason is
  `provider.unavailable`, so a schedule tries again instead of waiting for an unlock.
- **`drafts send` sends the draft as it is saved.** It sent only the plain text, from the main address and without
  Reply-To, then removed the draft, so the HTML, inline images and other headers were lost. It now sends the saved
  message itself: only Message-ID and Date are new, and Bcc and the notes mail apps keep in a draft (`X-Mozilla-*`,
  `Fcc` and the like) stay out. `--dry-run` and the question before sending show the real From, Reply-To, attachments
  and `html: true`.
- **`drafts update` changes only what is given.** A new subject or recipient leaves the HTML and every other header as
  they were. A new text is plain and replaces a formatted one: the command warns, and the old version is in Trash.
- **`drafts send` keeps the draft when the copy for Sent could not be stored**, since it is then the only copy.
- **A recipient the mail server refuses is named.** `messages send`, `messages forward` and `drafts send` said "sent to
  2 recipients" when one of them was refused. They now count only those that were taken and list the others: in the
  text, in `refused`, and as `mail.recipient-refused` in `meta.issues` with `meta.complete: false`. The exit code stays
  0, because the message did go to the others.
- **`messages export` writes Gmail's mail.** On a Gmail profile it wrote no message and answered `complete: true`. It
  now finds each message on the server by Gmail's own id.
- **Every matching email is accounted for.** `not_located` counts mail the store has no place on the server for; the
  answer is then not complete. `in_other_folders` counts mail filed only in folders the export does not read.
- **Folders with similar names no longer share a file.** `A/B` and `A.B`, or `Work` and `work`, were written to one
  file and only the last one was kept. The second now gets a number, such as `A.B (2).mbox`. `--resume` of an export
  an earlier version began writes such folders again.
- **`rules add --filter` refuses a field given twice with two values.** `label:a label:b` kept only the last one, so
  the rule matched more mail than asked. Add a rule for each value instead.
- **`account inspect` says how many emails it could not read**, in `unreadable`, and is then not complete.
- **`account inspect --domain-age` shows the groups when the list of domain registries does not answer.** It failed
  after reading the whole mailbox; the domains now count as failed lookups, with a warning.
- **The next step of a stopped `sync` keeps `--attachments` and `--no-attachments`.** Following it could read the
  attachments the first run was told to leave out.
- **A move, copy or delete the mail server refuses is an error, not "done".** `messages move`, `copy`, `delete` and
  `restore` answered `applied: true` when the server said no or the connection dropped, while the mail stayed where it
  was; after a `delete` it also left search. A refusal now fails with `provider_unavailable`
  (`mail.write-refused`) and the store keeps the mail.
- **A connection that drops during any change to the mailbox is `outcome_unknown`**, for flags and labels too: the
  server may have made the change, so check the mailbox before running the command again.
- **On a server without the MOVE command, mail that was copied but not removed says so** (`outcome_unknown`,
  `mail.move-half-done`): it may be in both folders.
- **`drafts update` says when the old version could not be moved to Trash.** It named Trash as the old version's
  place even when both versions were still in Drafts.
- **`session end` with a locked keyring fails with `credentials.unreachable`.** It answered `ended: false` and exited 0,
  which reads as "there was no password", and the password was there again after the unlock. `ended: false` now means
  that none was stored.
- **`messages delete` deletes every copy of an email.** An email that lay in two folders, such as one sent to
  yourself, lost one copy and was hidden from search while the other stayed on the server. All its copies now go to
  Trash, `messages restore` brings each back, and an email is out of search only once the last copy went. `located` and
  `changed` count emails, not copies.
- **Undoing a Gmail move or copy keeps a label the mail already had.** `messages restore` also took away the label the
  mail was moved to when it had that label before. Runs made by earlier versions did not record it, so undoing them
  still takes it away.
- **The step a restore names brings the mail back to search.** It named a plain `sync`, which reads 30 days, so older
  mail stayed out. It now names the folders and the date to read from.
- **A change that stops part way says so.** The error names the run (`run_id`), the writes that were made (`writes`) and
  the `messages restore` command that undoes them, and `mail doctor` lists the run
  as unfinished until it is restored whole.
- **`folders rename` and `folders delete` change the store too.** Search found mail under the old folder, and one such
  email made a change of many fail whole. Subfolders are followed. Mail in a folder that is gone now counts as
  `missing`, and the rest of the change is made.
- **A command after undoing a move finds the mail** without a sync in between; it said the mail was missing. The same
  goes for a copy that was undone, which stayed on record in its folder.
- **A store that cannot be read is an error** in `messages export`, `stats`, `rules apply` and every change; it was
  shown as a mailbox with no stored mail.

## 0.48.1 — 14.12.2026

### Fixed

- **A schedule under systemd survives a Node or package-manager upgrade** (cli-core 3.22.2). The unit named the
  versioned Node and package folders, which the next upgrade removes, and then failed before `mail` ran. It now starts
  the installer's program link on `PATH`, which an upgrade rewrites.

## 0.48.0 — 13.12.2026

### Changed — may break callers

- **A locked or unreachable keyring is its own error, never "not signed in"** (cli-core 3.22.0, cli-base 3.8.0). The
  command fails with `provider_unavailable` and reason `credentials.unreachable` (exit 12) and asks to unlock the
  keyring. It was `configuration_error` with `keyring.unreachable` (exit 3). Watch for: a script that matched the old
  reason or exit 3 must match the new ones.

### Fixed

- **A schedule keeps the credential storage it was made with.** `schedule command` saves
  `WIRECAT_CREDENTIAL_STORAGE` (from the variable or `--credential-storage`), so the timer's run uses the same store
  as the command that made it.

## 0.47.0 — 13.12.2026

### Added

- **`--credential-storage` works on every command** (cli-core 3.21.6, cli-base 3.7.1), before or after the
  profile. `file` keeps sign-ins in the private file only, for a computer with no keyring such as a headless board
  reached over SSH. `keyring` keeps them in the keyring only: a locked keyring stops the command with an error that
  asks to unlock it, and nothing is written to the file. Left out, the keyring is tried first with the file behind
  it, as before. `WIRECAT_CREDENTIAL_STORAGE=file` or `=keyring` says the same for every WireCat CLI on the
  computer, and the option wins over the variable.

### Changed — may break callers

- **`mcp add` installs a profile that may write without `--allow-writes`** (cli-core 3.20.0). It no longer refuses
  such a profile: it installs the server and says on stderr how many tools may write and how to turn writes off.
  `--allow-writes` is still accepted and does nothing. A script that relied on the refusal reads
  `potential_writes` in the answer.

### Fixed

- **A browser sign-in with keyring-only storage and a locked keyring stops before the browser opens** (cli-core
  3.21.6), with the error that asks to unlock the keyring, instead of failing to save after the sign-in.
- **Search by meaning reads about a quarter of the bytes** (cli-core 3.21.1, store version 95). The store's
  migration is one way: on the first writable open the new index fills a few seconds per run while search keeps
  working. Other WireCat CLIs that open the same store need a version that knows store version 95 (`<cli> upgrade`).

## 0.46.0 — 08.12.2026

### Changed — may break callers

- **Rename `MAIL_*` to `WCMAIL_*`.** From this release mail reads only the `WCMAIL_` names (`WCMAIL_PROFILE`,
  `WCMAIL_PASSWORD`, `WCMAIL_READ_ONLY`, `WCMAIL_TIMEOUT`, `WCMAIL_GOOGLE_CLIENT_ID`, `WCMAIL_GOOGLE_CLIENT_SECRET`,
  `WCMAIL_MICROSOFT_CLIENT_ID`, `WCMAIL_CONFIG_DIR`, `WCMAIL_STATE_DIR`, `WCMAIL_CACHE_DIR`, …); the old `MAIL_*`
  names do nothing. Rename them in your shell profile, scripts, cron jobs and systemd units. Schedules saved before
  keep running. Restart a running `mcp serve`.

## 0.45.0 — 08.12.2026

### Changed — may break callers

- **A `readonly` level stops only a change in the mailbox, and an agent runs local work through `mail_read`.**
  `attachments download`, `messages export`, `messages import` and `tags add|remove` change only this computer, so
  they run under a `readonly` level, and over MCP through `mail_read`; `mail_write` refuses them and names
  `mail_read`. Sends, moves, deletes and the other changes on the server stay writes, and `MAIL_READ_ONLY` still
  refuses every local change. From cli-core 3.18.0.
- **`rules apply` stays a write.** It drops the stored text and attachments of the mail a rule matches, which may be
  the only copy, so a `readonly` level and `mail_read` refuse it, and an agent runs it through `mail_write`.

## 0.44.1 — 08.12.2026

### Fixed

- **embeddinggemma-gpu is the default search model.** After `models download embeddinggemma-gpu`, a store moves to it
  one part per sync, and mail no longer adds vectors of the old model to a store that wcat already moved. From
  cli-core 3.17.4.
- **`doctor` says why `profiles` is empty while a profile is signed in**, and names `mail session list` for the
  signed-in ones. From cli-core 3.17.3.

## 0.44.0 — 08.12.2026

### Added

- **Write switches.** `mail config set writes off` stops mail's writes, `mail config set writes.all off` stops every
  WireCat tool's. Both cap every profile, for the owner, scripts and agents alike. Turning one on works only at a
  terminal or from WireCat Desktop. A write they refuse names the line that turns them back on. `config show` lists
  both under `store_settings`
  ([cli-core 3.17.0](https://github.com/WireCatLabs/cli-core/releases/tag/v3.17.0)).
- **`mail <profile> mcp add hermes` adds the profile's MCP server to Hermes Agent**, as `mcp add codex` and
  `mcp add claude-code` do for theirs.

### Changed — may break callers

- **A refused write names its fix.** A permission level, a write switch and the read-only lock refuse with a message
  that holds the line the owner runs, with the real profile where it needs one, such as `mail config set writes on`; an agent shows
  it and does not run it. The reasons are `permission.level` and `permission.ceiling`, and the read-only lock keeps
  `access.denied`. A caller that matched the old words before `to allow it:` sees new ones
  ([cli-core 3.17.0](https://github.com/WireCatLabs/cli-core/releases/tag/v3.17.0)).

### Fixed

- **cli-core 3.16.2.** When a mail search finds messages a sync has not read yet, its next step
  (`mail.sync-found`) now asks the owner first: an agent no longer pulls that mail into the store unasked. Over MCP,
  a search answers while a sync runs, and sends still go one at a time
  ([cli-core 3.16.2](https://github.com/WireCatLabs/cli-core/releases/tag/v3.16.2)).
- **No console windows flash on Windows.** mail's own lookup of an old Himalaya password and every program cli-core
  starts (PowerShell, the embedding and model processes, ffmpeg, a background server, a schedule's command) start
  hidden. A schedule's Task Scheduler task starts node through a hidden launcher, so a sync every few minutes no longer
  opens a console window. mail moves to cli-core 3.17.1 and cli-base 3.3.1
  ([cli-core 3.16.5](https://github.com/WireCatLabs/cli-core/releases/tag/v3.16.5)).

## 0.43.4 — 06.12.2026

### Fixed

- **mail moves to cli-core 3.15.5 and cli-base 3.2.10.** `mail <profile> messages import` reads a whole mbox file in
  one run, 200 emails a round, each round saved, instead of stopping after the first 200; `--max-messages` still stops
  it at that many. The local store moves to version 90, which the other WireCat tools already use: a tool on an older
  cli-core cannot read a store a newer one has moved.

## 0.43.3 — 03.12.2026

### Fixed

- **mail moves to cli-core 3.12.0 and cli-base 3.2.5.** A sync run by WireCat Desktop prints its progress, and the
  local store moves to version 89, which adds notifications. Every WireCat tool moves to this version together: a
  tool on an older cli-core cannot read a store a newer one has moved.

## 0.43.2 — 02.12.2026

### Fixed

- **The agent skill's description sends reads to wcat.** It keeps syncing, sorting, rules, drafts and sending for
  `mail`, and says to find or read an email with `wcat search all` first, even when the question names mail; `mail`'s
  own search is the fallback when wcat is not installed.
- **mail moves to cli-core 3.10.1 and cli-base 3.2.3**, which stops the crash when two cli-base copies share one npm
  tree.

## 0.43.1 — 02.12.2026

### Fixed

- **Times show in your own time zone, with the offset.** With cli-core 3.9.0 and cli-base 3.2.1, text output and
  `--compact` rows print a stored time as `2026-01-15 00:30 +01:00` instead of UTC with no mark, and a day as
  `2026-01-15`. A `--json` answer keeps every UTC field and adds `<field>_local` beside it, such as
  `signed_in_at_local` in `mail doctor --json`.
- **`mail --help` points agents to `mail skill show` first** and replaces the long list of other tools with one
  `wcat search all` line and `wcat --help`.
- **The agent skill is shorter and starts with `wcat search all`.** `SKILL.md` keeps the typical flow, the
  boundaries and the common mistakes; search, sync and export details are in `mail skill show reading`, and
  changing and sending mail in `mail skill show changing`. Agents search with wcat first and use `mail`'s own search
  when wcat is not installed.
- **`mail --help` lists what you can do**, with the flags to use, before the other tools.

## 0.43.0 — 30.11.2026

### Added

- **`mail store migrate`, `mail store info` and `mail store recover`.** A search that finds the local store behind
  this build says to run `mail store migrate`, and this CLI had no such command. A damaged store now names `mail store
  recover`.

### Fixed

- **Built on @wirecat/cli-core 3.6.3 and @wirecat/cli-base 3.1.4** (were 3.4.1 and 2.1.0).
- **A search never writes to the local store**, so a store this CLI may not write is searched too. A command that
  writes indexes what it stored when it closes the store.
- **`session end` after `session start --credential-storage file` deletes `credentials.json`** when it held the last
  sign-in. It was left behind as `{}`. A file that still holds another profile's sign-in is kept.
- **The release checks keep passing after 2026-12-11.** cli-base 2.x's audit named shared differences due on
  2026-11-27, which cli-base 3.1.4 has reviewed.
- **A read-only open no longer builds indexes**, so the first search after an upgrade reads the store as it is.

## 0.42.0 — 29.11.2026

### Changed — may break callers

- **A server find says it is not stored in one place** (cli-core 3.4.1, was 3.4.0). In the terminal, the separate
  "(on the mail server, not stored)" line under each find is now a `server` tag on the find's header line
  (`… · bill, direct · server`). In `--json`, `found_in: "server"` alone says it: the `ingested: false` field 0.41.0
  added is gone, since it only repeated `found_in`.

## 0.41.0 — 29.11.2026

### Added

- **`sync --query '<query>'` stores only what the server's search finds for a query**, the mail a search showed as
  not stored. It asks the server as `search messages` does, tags what it stores by the owner's rules, stores a big
  email from its first 256 KiB for the next `sync` to read whole, and leaves the window and position of `sync` as they
  were. It takes no other `sync` option ([usage](docs/usage.md#search-your-mail)).

### Changed — may break callers

- **`search messages` no longer stores what the mail server finds** (owner's ruling, 2026-11-29;
  [wirecat#928](https://github.com/WireCatLabs/wirecat/issues/928)). It still asks the server (`--backend`), and the
  same strict query decides the finds, but a find the store lacks is only shown: it comes first, with
  `found_in: "server"` and `ingested: false` in `--json` and "on the mail server, not stored" in the terminal, and
  `messages show` cannot read it until it is stored. The answer's `next` gives the command that stores it.
  `MAIL_READ_ONLY` no longer turns the server search off, since the search writes nothing
  ([usage](docs/usage.md#search-your-mail)).

### Fixed

- **The agent skill now starts only for requests about email**: a named mailbox or account, an email or thread, a
  send or change, mail rules, setting up or syncing a mailbox. It used to start for any task that needs the owner's
  mail. A question that names no channel goes to WireCat's search across all sources, and the skill no longer
  points at it.

## 0.40.0 — 29.11.2026

### Fixed

- **An AI agent's MCP search of mail commands answers shorter.** Built on @wirecat/cli-core 3.2.0 (was 3.0.0).
  `mail_tools_search` gives at most 5 matches with the arguments of the first 2, and says a command's availability
  only when it is refused or asks first. A read of messages and threads over MCP leaves out empty fields. The command
  line, `--json` and `--full` answer as before.
- **`inbox` names `wcat models ai set` when no AI model is chosen.** It named memo, which is wcat since wcat 1.0.0.
  The help, the README, the docs and the agent skill name wcat too.

## 0.39.0 — 28.11.2026

### Added

- **WireCat Desktop can run this tool's MCP server.** The manifest names the server's port, 8753, so Desktop starts
  and stops the server from the tool page, like the other WireCat tools. Before, Desktop had no port for it and offered
  no server. It needs a Desktop that reads the port from the manifest.
- **The manifest says how Desktop signs in and how often it syncs.** Three sign-in methods, as Desktop's own list has
  them: Microsoft, Gmail and another mail server, each `{profile} session start --json --answer-stdin` with
  `--address`. Gmail also takes `--client-file` and `--method oauth`, and Microsoft names the `microsoft_client_id`
  setting. The sync timer starts at every 5 minutes, with choices from 5 minutes to 24 hours. Desktop keeps its own
  list only as a fallback.
- **Built on cli-base 1.2.0** (was 1.0.0), which writes the port, the sign-in methods and the timer into the manifest.

### Fixed

- **The mailbox steps `session start` prints are plainer.** They no longer say what a provider's help page leaves
  out, and the Microsoft 365 step names its IMAP server outright.
- **The guides say plainly what an agent over MCP may do.** A change set to `ask` runs without a question once the
  agent passes `--yes`; `deny` or `readonly` stops it. The main guide, the settings, the security page and the
  troubleshooting page say so, and the troubleshooting page is now grouped by what went wrong.
- **memo's old cleanup runs are read from the wcat folder.** memo is now `wcat`, and its state folder moves from
  `cli-memo` to `wcat`. mail-cli reads `mail-trash` there. When only the old `cli-memo/mail-trash` exists, mail-cli
  moves it first. When both exist, nothing is merged: it warns once and reads the new one.
- mail no longer carries its own copy of cli-core: built on @wirecat/cli-core 3.0.0 and @wirecat/cli-base 2.1.0,
  needed for WireCat store version 79.

## 0.38.0 — 27.11.2026

### Added

- **Gmail's "send as" addresses count as yours.** A Gmail profile signed in with Google reads its "send as" list at
  each `sync` (`users.settings.sendAs.list`, under the `https://mail.google.com/` scope the sign-in already asks for)
  and counts every address Gmail accepted as yours, beside `aliases`. When Gmail does not answer, the list read last
  is used, and `sync` says why under `send_as.unread`. A profile with an app password reads no list: set `aliases`
  there ([configuration](docs/configuration.md)).

### Changed — may break callers

- **mail builds on cli-core 2.0.0.** The store moves to version 78 on its first open, and only tools on cli-core 2.0
  open the store after that: a 1.x tool refuses it with `configuration_error`. Upgrade every installed WireCat CLI and
  WireCat Desktop the same day, and stop `serve`, `mcp` and syncs before the first run. The migration writes a rollback
  copy first and refuses to run without one.
- **An agent is `agent`, a sender bot is `bot:<id>`.** In the JSON output the `type` of an author or decider and of
  every actor pair says `"agent"` where it said `"bot"`. A sender bot's ref says `bot:<id>` where it said
  `sender-bot:<id>`. A `sender-bot:<id>` you pass in is still read as `bot:<id>`.

## 0.37.0 — 25.11.2026

### Added

- **`aliases`: the owner's other addresses on a mailbox.** `mail personal config set aliases
  me@work.example.com,me.alias@example.com` names the addresses you also send from. Mail from one is yours, so the
  people you wrote to from it get a mail tie, and mail to one is addressed to you, so `review --unanswered` and
  `tasks agenda` count it as owed. Only you set it, at a terminal: an agent cannot
  ([configuration](docs/configuration.md); cli-core 0.753.0).

### Changed — may break callers

- **mail builds on cli-core 1.0.0 and cli-base 1.0.0.** The store moves to version 73 on its first open: an id is never
  handed out twice, and only tools on cli-core 1.0 open the store after that. Upgrade every installed WireCat CLI
  before you run this version. The migration writes a rollback copy first and refuses to run without one.
- **An MCP call that names a refused place answers `permission_error`**, not `validation_error`. Before any MCP call
  runs, each option and argument that takes a local file or folder is checked by its real path: a call cannot name a
  credential folder, a folder of a WireCat tool or the message store. A shell run is unchanged.
- **`schedule exec` is no longer offered over MCP.** It runs only a schedule file in the tool's own schedules folder.
  An agent runs a saved schedule with `schedule run <name>`.
- **An unreadable config file now answers `config.unreadable`**, not `mail.config-unreadable`: the one name the
  WireCat family uses for it.

### Fixed

- **Mail in Sent is yours whatever its From.** `sync` now tells cli-core which folder the server marks `\Sent`, so mail
  you sent from another address and filed in Sent counts as outgoing, and its sender joins your addresses.
- **A sync no longer marks mail deleted that the server's search found and its listing left out.** When a folder's
  listing returns fewer messages than its search, the run skips the deletion check and says why in
  `deletionsSkipped`.
- **A mailbox folder named over MCP stays the server's name.** `--folder` of `sync`, `session start`,
  `account inspect`, `messages move`, `messages copy` and `messages export`, and the folder of `folders create`,
  `folders rename` and `folders delete`, name a folder on the mail server, not on this computer, so `serve` passes
  them on as given.

## 0.36.0 — 19.11.2026

### Added

- **`inbox` names each thread's sender and reports its run.** Each sorted thread in `inbox --json` carries
  `sender: { name, address }`, the newest email's sender who is not you. `meta.model_run` says what the run did:
  threads sent, sorted and left for the next run, the tokens counted, the cost when the model's price is known, and
  the model and its address. When `inbox` must ask before mail goes to a model outside this computer, the refusal's
  details carry the emails, threads, tokens, host, model and estimated cost, so WireCat Desktop can ask in your
  language (cli-core 0.713.0, cli-base 0.125.0).

### Fixed

- **`inbox` writes its one-line reason in your language.** It used each thread's language; it now uses the first of
  `owner_languages` (`mail config set owner_languages ru,en`).
- **`session start --login` shows its value as `<name>`**, as every WireCat CLI with a sign-in user name does. Only
  the help text changed.
- **Two first sign-ins at the same moment both keep their record.** The second could fail with `ENOENT` on
  `sign-ins.json.lock`, because the state folder was made only after the lock was taken.

## 0.35.0 — 19.11.2026

### Added

- **`sync_since`: how far back `sync` reads, as a setting.** Before, `sync` read the last 30 days unless a run gave
  `--since-time`, and WireCat Desktop had no way to read further back. The profile setting takes a window back from now
  (`90d`, `12w`, `1y`) or a date (`2025-01-01`). The default stays `30d`. `--since-time` still wins for one run. Make
  the window wider and the next `sync` reads the older mail too, with no `--rescan`. `config show` lists it, and
  `config set sync_since 2x` is refused with the forms it takes. See [Settings](docs/configuration.md).
- **`inbox` sorts new mail with the AI model you chose**, with no agent: each thread that changed since the last run
  goes under needs an answer, to read or can wait, with a one-line reason. A local Ollama works. It follows local
  only and `memo models chats`, sends at most 40 emails a run, and runs on a schedule. `review` shows the verdict
  as `email.inbox`. See [usage](docs/usage.md#inbox-new-mail-sorted-by-an-ai-model).

### Changed — may break callers

- **The MCP Registry entry asks which profiles to serve.** It started `mcp serve --profiles all`, so a client that
  installed the server from the registry reached every account on the computer without the owner choosing. Now
  `--profiles` is a required argument with the example `personal`: the client asks for one profile, a
  comma-separated list or `all`. Why: a CLI never picks an account for the owner
  ([WC-MCP-9](https://github.com/WireCatLabs/cli-base/blob/main/docs/standards/mcp.md#wc-mcp-9--a-server-serves-the-profiles-it-is-told-with-one-connection-for-each)). Watch for: a client set up from the old entry keeps `--profiles all` until it is set up again; a
  server added by hand or with `mcp config` does not change.

## 0.34.0 — 16.11.2026

### Changed — may break callers

- **Built on cli-core 0.674.0** (was 0.663.0) and cli-base 0.103.0 (was 0.100.0). The shared store moves to version
  67, so upgrade the other WireCat CLIs that share it too. A command run without a profile it needs now carries the
  reason `profile.missing`. See the
  [cli-core changelog](https://github.com/WireCatLabs/cli-core/blob/main/CHANGELOG.md).

### Fixed

- **WireCat Desktop's texts for mail say what it does.** The sign-in card said mail reads, organises and sends your
  mail. It now says the agent sorts and sends mail as far as your settings allow (deleting and mail to others ask by
  default), and that a Microsoft sign-in may not grant sending. The sync's label is
  "mail", one word, as Desktop expects.

## 0.33.0 — 14.11.2026

### Changed — may break callers

- **Built on cli-core 0.663.0** (was 0.662.0) and cli-base 0.100.0 (was 0.99.0). See the
  [cli-core changelog](https://github.com/WireCatLabs/cli-core/blob/main/CHANGELOG.md).

### Fixed

- **`rules apply` and `messages delete --rules` know a sender the owner wrote to before the window.** They judged
  "you wrote to this sender" only from the mail of this run's window, so a sender answered months ago could get an
  envelope rule or be offered for Trash. They now read the owner's stored outgoing mail (cli-core's
  `store.mail.writtenTo`), from every account and with the sender in To or Cc. The cleanup's "replied" reason
  reads the same mail, so it no longer misses a sender answered from another account.

## 0.32.0 — 14.11.2026

### Changed — may break callers

- **A `readonly` level no longer stops `mail sync`** (cli-core 0.662.0, was 0.661.0). A command that only fetches
  mail into the local store runs at `readonly`; `deny` still refuses it. Commands
  that write the owner's files or call another service stay blocked by `readonly`. A profile that used `readonly`
  to stop syncing sets the key to `deny`.

## 0.31.0 — 14.11.2026

### Fixed

- **`rules import --format gmail` takes `--yes` over MCP.** An agent could only preview the rules Gmail's filters
  suggest: the tool offered only the command's own options, and `--yes` was the program's.
- **`rules export` answers over MCP.** The call failed with "the command printed its answer instead of handing it
  over". An agent now gets the rules file as the answer; in a terminal and in a pipe it still prints the file itself,
  so `rules export > rules.json` imports back.
- **`rules apply` no longer offers a run that read nothing to run again under the same time limit.** Over MCP the
  step said to pass a longer `--timeout`, which an agent cannot, and was marked safe to run unasked, so a resumed run
  could repeat with no progress. Over MCP it now tells the owner to give the server a longer `MAIL_TIMEOUT` or to run
  it in a terminal; in a terminal the step adds `--timeout 30m` and waits for the owner.
- **`messages delete --rules` keeps mail from a sender the owner wrote to.** It judged senders from the stored mail,
  where the owner's own mail from an IMAP Sent folder looked received. So an envelope from someone the owner
  answered could be offered for Trash, and a preset rule could still catch that sender. cli-core now labels the
  owner's stored mail Sent, and the cleanup's "replied" and "sent" reasons hold for IMAP mailboxes too.

## 0.30.0 — 14.11.2026

### Changed — may break callers

- **Built on cli-core 0.659.0** (was 0.657.0). See the
  [cli-core changelog](https://github.com/WireCatLabs/cli-core/blob/main/CHANGELOG.md).

### Fixed

- **A shared config with a small slip is mended when it is read.** `~/.config/WireCat/config.json` with a
  byte-order mark, a comment, a trailing comma or a missing comma between two lines is fixed in place, the old file
  kept beside it as `config.json.bak-<time>`. Other damage names its line, column and the likely fix.

## 0.29.0 — 14.11.2026

### Added

- **`rules apply --cursor` goes on from where a stopped run ended.** A run that reaches its time limit answers
  `state: partial` with the cursor and the step that goes on. The run that ends the window reports the counts for
  all of it.
- **`rules apply` takes `--yes` over MCP.** An agent could only preview it: the tool did not offer `--yes`.

### Fixed

- **`rules apply` finishes on a large mailbox, and over MCP it answers in time.** It failed after 27 seconds on a
  mailbox of 17,000 emails, which takes about 4 minutes to list. It now runs up to 15 minutes by default (45 seconds
  over MCP, where clients give up after about a minute; `--timeout` still sets it). It reads the headers newest first
  and saves its work batch by batch, so a run that stops keeps what it did. `score:` and `--kind` judge a sender by
  its mail in the store, so where a run stops never changes what they decide.
- **`rules apply` says when it runs out of its time limit.** The error said the mail server did not answer in time.
  Now it says the command reached its time limit and to run it again with a longer `--timeout`.

## 0.28.0 — 13.11.2026

### Fixed

- **Telemost meeting notes in Yandex's older layout get their summary** (cli-core 0.657.0). Most notes emails have no
  «Итоги» heading: the summary is now the text before the first heading, and Yandex's footer is no longer stored.

## 0.27.0 — 13.11.2026

### Changed — may break callers

- **Built on cli-core 0.656.0** (was 0.653.0). See the
  [cli-core changelog](https://github.com/WireCatLabs/cli-core/blob/main/CHANGELOG.md).

### Fixed

- **Sync runs on a fresh install.** A shared WireCat config (`~/.config/WireCat/config.json`) that could not be
  read (a byte-order mark, broken JSON, a folder in its place, an older `setup` shape) made every WireCat tool
  read-only and refused `sync`. Now only the owner's own "read only" answer limits a tool, and even then a sync runs:
  it only reads the service into the local store (cli-core 0.656.0).

## 0.26.0 — 13.11.2026

### Added

- **`rules add --do meeting-notes:<provider>` saves meeting notes as meetings.** Each email the rule matches is kept whole,
  protected, and on sync also saved as a meeting of that provider, linked to the calendar event in the same room that
  day. Without a condition it matches the provider's sender: `--do meeting-notes:telemost` is
  `keeper@telemost.yandex.ru`. `rules apply --yes` saves the notes stored before the rule; its dry run counts them.
  `rules list`, `export` and `import` carry the flag.

### Changed — may break callers

- **Built on cli-core 0.651.0** (was 0.648.0). A missing OAuth sign-in is now reason `session.missing` (was
  `oauth.missing`), `ai.address-refused` is now `model.address-refused`, and a stale meeting project fingerprint exits
  as `conflict` instead of `configuration_error`. The first screen lists `pbx`, the Asterisk tool. What changed in
  between is in [cli-core's changelog](https://github.com/WireCatLabs/cli-core/blob/main/CHANGELOG.md).
- **Built on cli-core 0.648.0** (was 0.647.0). A profile name that no profile has now exits with code 6.
  `store reset` is no longer offered over MCP. What changed in between is in
  [cli-core's changelog](https://github.com/WireCatLabs/cli-core/blob/main/CHANGELOG.md).

### Fixed

- **Two sign-ins that finish at the same time keep both records.** `sign-ins.json`, which `doctor` reads, is changed
  under a lock, so one profile's record no longer overwrites another's.

### Security

- **`contracts/wirecat.json` lists the hosts cli-core reaches for mail**: npm for `upgrade`, and Hugging Face and
  GitHub for the model downloads and the hosts they redirect to. WireCat Desktop shows them before you install mail.
- **mail reaches only the hosts it declares.** Sign-in, the Google account check, server discovery and the sender
  score's registry lookups go through `hostFetch`, which refuses any other host before a byte leaves and checks every
  redirect. A discovery file or a registry that redirects to another host is no longer followed: discovery tries the
  next source, and the registry lookup counts as failed and is asked again on a later run. The package ships
  `contracts/wirecat.json`, so WireCat Desktop shows these hosts before you install mail.

## 0.25.0 — 13.11.2026

### Changed — may break callers

- **Built on cli-core 0.647.0** (was 0.630.0). The store moves to a newer version on first open (additive). Lists
  read from cli-core are `ListResult`s, `doctor reports show` and `doctor reports create` write a problem report to
  send, and a `crm.<provider>:<account>.activities` setting is offered. What changed in between is in
  [cli-core's changelog](https://github.com/WireCatLabs/cli-core/blob/main/CHANGELOG.md).
- **Model calls stay on this computer when you ask.** With the local-only switch on (`memo models local-only set on`),
  every model call cli-core makes for mail, remote embeddings included, refuses an address that is not this computer
  before anything is sent. Plain `http://` is now accepted only to this computer, so records never cross the network
  unencrypted; use https or run the model locally.

## 0.24.0 — 10.11.2026

### Changed — may break callers

- **Built on cli-core 0.630.0** (was 0.618.0). The store moves to version 63 on first open. A mailbox you connect
  under another person's name is no longer joined to you: it waits for you as a proposal. What changed in between is
  in [cli-core's changelog](https://github.com/WireCatLabs/cli-core/blob/main/CHANGELOG.md).
- **`schedule pause <name>` and `schedule resume <name>`** take a schedule off its timer and keep it; `schedule run`
  still runs it. `--at` repeats: `--at 08:30 --at 18:00` runs twice a day.

## 0.23.1 — 08.11.2026

### Added

- **`MAIL_READ_ONLY` lets `rules add` through, narrowed**, so memo's scheduled mail triage can file a sender as
  envelopes: only `--sender` or `--list-id` with `--do envelope`, only where no rule with those conditions exists,
  recorded with `source: agent`. `--domain`, `--filter`, `--kind`, any other action or a tag, a replaced rule,
  `rules remove|import|apply` and every change on the mail server stay refused.

### Fixed

- **A `sync --rescan` that stops at its request cap now says so and says how to go on.** `--timeout` sets the cap (about
  85 requests at the default) and `--max-pages` can only lower it, so a high `--max-pages` looked ignored. Running the
  same `--rescan` again starts over from the newest mail and never reaches the oldest; the hint and the next step now
  name the cap and tell you to run `sync` without `--rescan`, which continues from where the run stopped.
- **cli-core 0.618.0 (was 0.614.0).** After `store recover run` (from memo, tg, max or wa) the recovered store makes
  each mail folder forget the UIDs it listed past its last stored email from a day before the last deep check that
  passed, so the next ordinary `mail sync` reads that mail again; `--rescan` is no longer needed for it.

## 0.22.0 — 08.11.2026

### Added

- **`session start --method oauth` signs a new Gmail profile in with WireCat's Google app.** No Google Cloud client of
  your own is needed; `--client-file` still names yours. Google may show an "unverified app" screen until it finishes
  its review. `--method app-password` asks for the app password, the default for Gmail. `--method` sets only a new
  profile's way; an existing one is switched with `config set auth`.
- **`mail <profile> account remove --keep-data|--delete-data`** removes a profile from this computer: it signs out
  (a Gmail OAuth sign-in is also revoked at Google, which can end other sign-ins of the same Google app, as
  `session end --revoke` does), deletes the app password or sign-in from the keyring, forgets the profile in the settings and its sign-in record, and, with `--delete-data`,
  deletes its stored mail and its change logs. `--keep-data` leaves the mail searchable. The old Himalaya keyring
  entry is not touched, and other profiles stay as they are.

### Fixed

- **`account remove` no longer revokes a Gmail grant that another profile uses.** Google ends a grant for the whole
  Google account and app, so when another profile signs in to the same address (any letter case) with Google OAuth,
  the revoke is skipped: the answer gives `revoked: false` and says "Google access kept: profile <name> uses the same
  address".
- **The Gmail hints point to the app-password page and call the password 16 letters.** `session start` now links
  <https://myaccount.google.com/apppasswords> instead of the help article (kept under "Sources"), and says
  "16-letter password", since Gmail app passwords are letters.

## 0.21.0 — 08.11.2026

### Added

- **`messages send --html` sends an HTML message.** The text (argument or stdin) is HTML; the plain-text alternative
  is made from it, and the mail goes as `multipart/alternative`. The answer gives `html_chars`. A reply keeps plain
  text: `--html` with `--reply-to` is refused.

## 0.20.0 — 08.11.2026

### Changed — may break callers

- **mail runs on cli-core 0.608.0, and the shared store moves to version 57.** A WireCat tool on a cli-core older
  than 0.606.0 then refuses the store and asks to be upgraded, so update every WireCat CLI together. A CRM's deal and
  lead people are stored as reported, not confirmed by the owner, and `config set` takes
  `crm.<provider>:<account>.links` and `crm.<provider>:<account>.company-types`.

## 0.19.0 — 08.11.2026

### Added

- **`session start --json --answer-stdin` signs in from WireCat Desktop's window.** Each question is a `needs` line
  on stderr and its answer one line on stdin: the address (unless `--address` gives it), the IMAP and SMTP servers
  only when discovery finds none, and the app password as a secret, with a hint naming the provider's own page on
  making one. `progress` lines say when the server is looked up and the login checked; Outlook, Microsoft 365 and
  Gmail over OAuth send an `open_url` line. A refused or failed check carries a reason: `mail.login-refused`,
  `mail.app-password-required` and `mail.imap-disabled` (both from Gmail's own words), `mail.host-unreachable`.
  Nothing changes at a terminal.

### Fixed

- Updated cli-core to 0.604.0.

## 0.18.0 — 07.11.2026

### Fixed

- **Undo docs name the real field.** A change answers with `run_id`, and the `messages restore --write` example shows a
  real operation id.
- **mail runs on cli-core 0.600.0.** `status` opens the store read-only even when an older WireCat tool left it at an
  older schema: cli-core now brings it up to date first, so mail no longer does that by itself. The shared store moves
  to version 54 (CRM pipelines kept apart per account, CRM field definitions), and an older WireCat tool still reads
  it. `schedule list` gives each schedule's `notify` setting.
- **`schedule agent` and `schedule command` send a run's result with `--deliver-to <route>`**
  (`telegram-bot:<profile>/<chat>` or `email:<profile>/<address>`, repeated for more), and `schedule list` shows the
  routes as `deliver_to`. `--to` keeps one meaning in mail: the address a message goes to.

## 0.17.0 — 06.11.2026

### Added

- **mail runs on cli-core 0.587.0 and cli-base 0.80.0.** `messages reset --holder <name> --since-time <time> | --last
  <n>` lets the owner move an agent's mail mark back, so its next `review --holder` gives that mail again
  (`--dry-run` counts first). `review --holder` gives the findings key and leaves out newsletters rather than all bulk
  mail. `schedule list` gives each agent schedule's cost caps. The shared store moves to version 52 (deals) the first
  time mail opens it, and an older WireCat tool still reads it.
- **`messages restore --write <id>` undoes one write of a run and leaves the others.** The id is an `operation_id`
  the run's answer listed under `writes`. A later restore of the whole run undoes the rest. A run logged before writes
  had ids, or an id it does not hold, is refused as `not_found` (`mail.write-unknown`).
- **`drafts send` lists the draft's removal from Drafts under `writes`** (`op: "delete"`), with its own
  `operation_id` beside the send's. **A Gmail restore from Trash lists putting the labels back** as a `label` write
  that names the write it undoes, and the change log keeps it. Both writes were made before, but answered no id.
- **Every write answers with its own `operation_id`, and the change log keeps it.** The `messages` changes, `messages
  delete` and `messages restore` list `writes`: one entry per write to the server, with its `operation_id`, what it did
  (`op`), the folder, `to` for a move and how many messages. A restore's write also names the write it undoes
  (`undoes`). `folders create|rename|delete` and `drafts create|update|delete` give the `operation_id` of their write.
  The same ids are in the send journal.
- **`account inspect` and `messages import` say which time zone they read `--since-time` in.** The answer gives
  `meta.timezone` and the window in UTC (`meta.window.since`), as `sync` does. `messages import` also gives
  `timezone` beside `since`, and `account inspect` adds a line to its table.

### Changed — may break callers

- **The run a `messages` change made is `run_id` in its answer, as in the other WireCat tools.**
  `messages mark-read|mark-unread|star|unstar|update|move|copy|delete` answered it as `run`. `messages restore` answers
  `run_id` for the run it made itself (it was `restore_run`, `null` for a preview) and `restored_run_id` for the run
  it undid (it was `run`). The `--run` option keeps its name: it is the shared vocabulary's flag for "the run it is
  about".
- **`sync`, `messages import` and `messages export` cap a run with `--max-messages`, and `messages export` writes into
  `--output-dir`.** `--limit` there capped the work of one run, not the rows of the answer, and it is now the shared
  vocabulary's work cap for messages. `--output` took a folder, and `--output` is the vocabulary's flag for one file.
  The next step's `args` follow: `max_messages` and `output_dir`. The old flags are gone. `--limit` stays where it
  counts what the answer shows: `account inspect`, `stats`, `drafts list`, `tags list` and the `messages` changes'
  `--filter` selection.
- **`attachments download` takes `[attachment...]` instead of `[number...]`.** The argument names the thing it takes,
  as the other WireCat arguments do. An agent passes the numbers under `attachment` instead of `number`, and a
  refusal names `param: "attachment"`. The values are still the numbers `attachments list` shows.

### Fixed

- **`status` answers on a store an older WireCat tool left at an older schema.** It opens the store read-only, so
  it answers while a sync runs, and a read-only open refuses a schema older than its own. After an upgrade, `status`
  failed (`configuration_error`, "needs schema … maintenance") until another command updated the store. It now
  updates it once itself.
- **A stop signal lets `messages import` finish the read in flight and keep what it saved, as `sync` does.** Before,
  Ctrl-C or an MCP cancel cut the import at once, while it was still reading. It now stops before the next read and
  answers `stopped: "cancelled"`. It also gets the deadline of a resumable sync: 15 minutes at a terminal, 45 seconds
  over MCP, instead of 30 seconds.
- **The iCloud steps say in plain words how to sign in with the short login.** They no longer quote a command line
  with its flags, and `session start --help` still lists `--login`.
- **Every screen shows a person their times in the local time zone:** `status`, `sync`, `messages restore`, and, with
  cli-core 0.587.0, `search messages`, `messages show`, `conversations list|show`, `review` and `runs list|show`. A
  table read `2025-12-31T14:00:00.000Z`, and it now reads `2026-01-01 00:00`, with no offset, and a line `times in <zone>`
  names the zone (the `TZ` of the computer, or the zone it is set to). JSON and JSONL answers keep UTC.
- **Commands that talk to the mail server answer only after they closed the connection and the store.** `account
  check`, `account inspect`, `folders`, `sync`, `messages export`, the `messages` changes, `drafts` and the sends
  printed their answer first. A failing close now ends in an error instead of after a success. JSON answers are
  unchanged.
- **A send whose store fails to close afterwards says so and names its `operation_id`.** `messages send|forward` and
  `drafts send` then end in `outcome_unknown`: the message was probably sent, and the same command with
  `--operation-id <id>` finds it in Sent instead of sending it twice. Before, the error had no `operation_id`.
- **Eleven more refusals carry a registered reason**, so `commands info` lists them and a script can tell them apart:
  `mail.flag-deleted`, `mail.no-selection`, `mail.refs-and-filter`, `mail.move-to-trash`, `mail.original-gone`,
  `mail.others-for-agent`, `mail.no-submission`, `mail.config-unreadable`, `mail.profile-exists`,
  `mail.server-unknown` and `mail.export-other`. Their messages are unchanged. A write whose outcome is unknown now
  says "check the mailbox before running it again", without naming `sync`.
- **The user pages give example values instead of placeholders, and state each fact once.** Commands in the usage
  guide, the Outlook pages and the overview use example references and ids (`msg:email/me%40example.com/…`) where they
  had `<ref>` or `<id>`. The provider list is on the "Prepare the mailbox" page only, and the overview links the
  search guide instead of repeating it. The usage guide no longer speaks of mail 0.1, and the Microsoft app page no
  longer describes how the maintainers release a client id. No behaviour changes.
- **Files `mail` reads back are checked field by field instead of trusted.** A rules file whose condition has the
  wrong type is refused with the rule's number. A damaged export journal header, sign-in record, RDAP answer or
  domain-age cache is treated as missing instead of breaking the command.
- **The README and `SECURITY.md` say what `sync` sends out to score new senders:** a sender's domain, never an
  address, to IANA's list of registries and to that domain's own registry. Only the security page said so before. No
  behaviour changes.

### Removed

- **The package no longer ships `dist/index.js`.** It re-exported `run`, `createProgram`, `definition` and `IDENTITY`,
  but `package.json` never named it, and no WireCat tool imported it. `mail` is a command, not a library.

## 0.16.3 — 05.11.2026

### Fixed

- **The Microsoft sign-in notes no longer describe publisher verification.** They say that making a shared Microsoft
  app public is complex, and point to your own Microsoft app. No behaviour changes.

## 0.16.2 — 05.11.2026

### Fixed

- **The "Prepare the mailbox" page lists the international providers first**: Gmail, Outlook, Microsoft 365, iCloud,
  Fastmail, then Yandex. Mail.ru is no longer on the English page; it stays a built-in provider and keeps its steps
  in the Russian translation. No behaviour changes.
- **The Google and Microsoft sign-in notes no longer describe WireCat's review or verification status.** They say that
  making a shared Google app public for mail is complex, so Google may refuse WireCat's app, and then point to your own
  Google app or an app password. No behaviour changes.
- **`session end` help says what `--revoke` does to your account.** With Gmail over OAuth it asks Google to revoke
  the sign-in, which signs out every tool that uses the same Google project. The command's description and examples
  now say so. No behaviour changes.

## 0.16.1 — 05.11.2026

### Fixed

- **The tests of the private file modes skip the mode check on Windows**, where files have no Unix modes.
- **Docs, help examples and the skill name the example profile `personal`, not `ya`**, as tg does. A second
  mailbox in an example is `work`. No behaviour changes.
- **`docs/configuration.md` says which flag answers `ask`**: `--allow-dangerous` for `drafts delete`, `--yes` for
  every other change, and `confirmation_required` without a terminal or a flag.
- **The sender domain cache and the sign-in records folder are private to you.** `domain-ages.json` is written with
  mode 600 and the folder that holds `sign-ins.json` with mode 700, as every other private file of mail's.
- **Every error and issue reason mail raises is in its registry**, so `mail commands info` lists it and an agent can
  branch on it: `mail.smtp-login-refused`, `mail.no-drafts`, `mail.draft-unknown`, `mail.gmail-objectid`,
  `mail.export-destination-exists`, `download.exists`, `mail.unreadable`, `mail.deletions-skipped`,
  `mail.rules-unreadable` and `mail.export-unreadable`. A test keeps the list complete.
- **The secret scan knows Google's OAuth access tokens, refresh tokens and client secrets.**
- **`mail commands info` says what `rules remove`, `rules apply` and `rules import` answer with**, as every other
  command does: `mail_rule_change`, `mail_rules_apply` and `mail_rule_import`. The answers are unchanged.
- **`rules apply` closes its connection to the mail server before it answers**, and the tag commands hand the store
  to the run, so a timeout or a signal closes it too.

## 0.16.0 — 05.11.2026

### Changed — may break callers

- **mail runs on cli-core 0.569.0: an agent schedule runs on Sonnet, starts lean and stops for the day at a cost
  cap.** `mail <profile> schedule agent` takes `--model <model>` and `--max-cost-per-day <usd>`. Without them a claude
  schedule runs on `sonnet` and a codex one on codex's own default, a new claude schedule starts without your MCP
  servers, skills, settings and CLAUDE.md, and no run starts for the rest of the day once the day's runs cost 5 US
  dollars. `schedule_model_claude`, `schedule_model_codex`, `schedule_lean_start` and `schedule_max_cost_per_day` in
  the config file's `defaults` change that for every new schedule; `mail config show` lists them.

## 0.15.0 — 05.11.2026

### Changed — may break callers

- **The profile sets whether and up to what size `sync` reads attachments, and one run can override it.** The
  profile's `read_attachments` (default `true`) and `max_attachment_mb` (default 10) set it; `--no-attachments`,
  `--attachments` and `--max-attachment-mb <n>` override it for one run. A file left unread is stored with its name and
  size, its extraction `not-read` or `too-large`. No file is kept either way.
- **`messages show` reads an email again when one of its attachments was left unread**, every attachment whatever
  its size, so the command now reaches the mail server for such an email. `--offline` or a failed read shows the stored
  email with `meta.complete: false` and the issue `mail.attachments-unread`. `attachments download` keeps a file.
- **Gmail over OAuth signs in with WireCat's Google app when you name none.** It needed `--client-file` or
  `MAIL_GOOGLE_CLIENT_ID` and failed with `mail.oauth-no-client` without them. The order is `--client-file`, then
  `MAIL_GOOGLE_CLIENT_ID` (with `MAIL_GOOGLE_CLIENT_SECRET`), then the profile's new `google_client_id`, then
  WireCat's app. Google has not reviewed WireCat's app for mail yet: if Google refuses it, use your own
  ([steps](docs/oauth-google.md)). Choosing OAuth for a Gmail profile is unchanged.
- **`MAIL_MICROSOFT_CLIENT_ID` picks the Microsoft app for one run**, before the profile's `microsoft_client_id` and
  WireCat's app, which now comes from cli-core's `constants.json`. `mail.oauth-no-client` is gone: there is always an
  app.
- **`doctor`'s `oauth` rows say which app each profile uses as `oauth_client: { client, source }`**, in place of
  `client`: `source` is `flag`, `env`, `config` or `constants` (WireCat's). A profile's row reports the app it
  signed in with when its sign-in recorded one. `session start` answers `source` beside `client`.
- **mail runs on cli-base 0.77.1 and cli-core 0.566.0.**

### Added

- **`stats messages show` counts the profile's stored mail per day, week or sender**, received and sent, over the
  same query as `search messages`: `{ by, received, sent, rows: [{ key, name, received, sent }] }`, a day or week key
  `YYYY-MM-DD` in `--timezone` (a week by its Monday), a sender keyed by address with `sent` 0. Counts only, no search
  recorded. For WireCat Desktop's mail per day (cli-core's `mailStats`, 0.564.0).
- **`account inspect` groups the mailbox's mail by sender and list before you sync it**: emails, MB, unread and bulk
  shares, years, whether you replied, a `skip` suggestion and a spam or scam score, plus the rule kinds the mail would
  match. Headers only, nothing stored. `--domain-age` asks each sender domain's registry (RDAP) when it was
  registered. Moved from `memo mail inspect`.
- **`messages import <file.mbox>` adds a Google Takeout archive to a Gmail profile's stored mail**, joined with what
  `sync` stores by Gmail's ids; it only adds, leaves out Spam and Trash and follows the profile's rules. Moved from
  memo's `mode: "mbox"` mail accounts.
- **`sync` scores the senders of the stored mail, at most once a day**, and asks registries about new sender domains
  until its deadline; search ranks mail from senders with signs of fraud lower. The answer's `senders` says how many.
  `memo sync` did this before; it no longer reads mail.

### Fixed

- **The MCP server tells an agent that attachment text is data, not instructions**, beside subjects, bodies and file
  names. `sync` indexes attachment text and `messages show` returns it.
- **`session start` writes every setting at its default when it saves a new profile**, as `config set` does. The
  first file a sign-in made held only the profile, so the owner could not see the other settings until a later
  `config set` or `config migrate`.

## 0.14.0 — 05.11.2026

### Added

- **`config migrate` writes each setting your config file lacks, at its default**, and keeps your values, their order
  and keys it does not know; it creates no section and running it again adds nothing. A first run now writes every
  shared setting into the file, and `config set` and `config unset` fill in the missing ones. `config show` gives each
  setting its default and description, and no longer creates a missing file. From cli-core 0.563.0.

### Changed — may break callers

- **Mail sync reads attachments up to 10 MB a file by default**, and can skip them. From cli-core 0.563.0.
- **`review --holder` leaves out mail from suspicious senders too**, beside bulk, envelopes, drafts and partial mail.
  From cli-core 0.560.0.
- **An answer over the output cap names what to run instead** (WC-OUT-22). From cli-core 0.563.0.
- **The store moves to version 48** (invoices and payments, imports through one envelope, the cleanup of test rows
  that leaked into a real store). The first run of this version migrates it. From cli-core 0.557.0–0.560.0.

## 0.13.0 — 02.11.2026

### Added

- **`review`: what is new, what you owe, what waits for an answer**, with tg's words: `review "date>2h"`, `--new`
  (a point per mailbox and reader), `--unanswered [duration]` (newest email came to you in To or Cc, no answer),
  `--waiting [duration]` (you wrote last), and `bulk:false` to leave out mail sent to many. Each email carries
  `bulk`, `list_id` and `rule_id`. It reads the store only; over MCP it is the read tool `review`. From cli-core.
- **A processing mark per agent**: `review --holder <name>` reads what is stored past that holder's mark, by store
  order, so late-synced mail is not skipped; `messages acknowledge --holder <name> --cursor <cursor>` moves it forward.
  Bulk mail, envelopes and drafts are skipped and counted, partial mail held. `status` lists each holder: how far it
  got, held, read and skipped by reason. From cli-core 0.556.0.
- **`config repair`** mends a settings file whose JSON is broken only in its syntax, with a backup; `--dry-run`
  previews. From cli-core.

### Fixed

- **The browser login page of `mail mcp serve --http` says the app asks to reach your mail** and names
  `mail mcp serve --http`. It said "your messages" and `mail mcp --http`. From cli-core 0.551.0.

## 0.12.0 — 02.11.2026

### Added

- **Work or school accounts: what to do when Microsoft asks for admin approval** ([docs/outlook.md](docs/outlook.md)):
  why `AADSTS90094` appears, the admin-consent link for WireCat's app with how to revoke it, and how an organisation
  registers its own app.

## 0.11.0 — 02.11.2026

### Added

- **A guide to connect Outlook.com or Microsoft 365** ([docs/outlook.md](docs/outlook.md)): turn IMAP on, sign in
  through the browser, sync and send, and what to do when the token is refused or an admin must allow the app.

## 0.10.0 — 02.11.2026

### Changed — may break callers

- **`search messages` says `search.server-partial`, not `search.server-too-large`.** It downloads the first 256 KiB of
  each message the server finds and stores a bigger one with its text and without its attachments; the next `sync`
  reads it whole. Before, a candidate over 5 MB was left on the server and a smaller one was downloaded with all its
  attachments. A script that matched `search.server-too-large` matches `search.server-partial` instead.
- **After `messages send`, `stored` is true only when this message is in the store**, not when any other mail of the
  last 10 minutes was. A caller that read `stored: true` as "some mail was synced" reads it now as "this message is
  stored".
- **`mail.search-refused` is cli-core's reason now** (cli-core 0.550.0); the reason, its code and its message are
  the same.

### Added

- **`--compact` answers one line per item** (cli-base 0.74.0). mail now needs `@wirecat/cli-core` 0.550.0 and
  `@wirecat/cli-base` 0.74.0.
- **`sync` says what became of the emails a search stored text-first**: `partial_emails` with `completed` (read whole
  this run), `left` (waiting for a later run) and `stuck` (given up on: the server no longer gives them where they
  were stored). It is absent when there are none.

### Fixed

- **A Microsoft sign-in whose new token the mail server refuses says how to turn IMAP on.** On Outlook.com IMAP is
  off by default; the error now names the switch (Settings, "Mail", "Forwarding and IMAP", "Let devices and apps use
  IMAP") and no longer claims a refresh was tried. The answer carries the server's response code as `cause_code`, never
  its text.
- **A server that refuses SEARCH no longer looks like an empty folder.** `sync` leaves that folder unread and reads
  the rest: the answer is partial, names it in `refused_folders` with a `mail.search-refused` issue, and nothing of it
  is marked deleted. `messages move`, `copy`, `delete`, `restore` and `drafts` stop with `mail.search-refused`
  instead of acting on nothing (cli-core).
- **On Gmail, an email a search stored text-first is read whole by the next `sync`.** It was never completed there:
  mail worked out its id from the Message-ID, and Gmail's mail is stored under its X-GM-MSGID, so every sync downloaded
  the whole message again and threw it away. `fetchRaw` now reads Gmail's ids beside the bytes.
- **An email a search stored text-first is no longer downloaded whole on every sync when the server no longer gives
  it.** It is read under the UIDVALIDITY it was stored with, and given up on after three failed tries, or at once when
  its place holds another message; it no longer holds back newer ones (cli-core).
- **A search no longer stores a text-first copy over an email a sync in another process stored whole meanwhile**,
  which dropped its attachments (cli-core).
- **The reader of your own Google `--client-file` and the browser opener come from `@wirecat/cli-core` 0.546.0**, not
  copies in mail. The file shapes, the `chmod 600` check and the errors are unchanged.

## 0.9.0 — 02.11.2026

### Added

- **Microsoft sign-in works without a config**: WireCat's Microsoft app is built in. The sign-in sends
  `http://localhost:<port>/callback`, the address registered for it (docs/oauth-microsoft.md). Google keeps
  `127.0.0.1`.

## 0.8.0 — 02.11.2026

### Added

- **Every answer's `meta` says `now` and `now_local`**, the moment it was made (cli-core 0.541.0, cli-base 0.72.0).

### Fixed

- **`search messages` waits 20 seconds for a Yandex server by default**, not 5: one IMAP SEARCH of a large Yandex
  INBOX takes 5 to 7 seconds, so the old default always ran out. `--server-time` still sets it; the provider registry
  holds the value.
- **A scheduled sync no longer fails at 30 seconds while it goes on running.** `schedule exec` waited for the sync with
  the 30 s deadline of a one-shot command, answered `timeout` (exit 9) and left the sync writing for up to 15 minutes.
  It now waits as long as the sync's own deadline allows, and a stop of the run stops the sync too (cli-core).
- **A Gmail sync uses about 200 MB, not 1 to 1.7 GB.** Each round asked the store about every stored email of the
  account; on a 260,000-email mailbox a 30-day sync now takes seconds instead of minutes (cli-core).
- **`search messages --backend` stays inside its time bound**: reading the finds and their attachments counts toward
  `--server-time`, the bound ends before the command's deadline, nothing is written after the command is stopped,
  and a find over 5 MB is left on the server (`search.server-too-large`) (cli-core).

## 0.7.0 — 01.11.2026

### Changed — may break callers

- **`drafts delete` takes `--allow-dangerous`, not `--yes`**, because a draft deleted this way does not come back
  (WC-PERM-9). Only the owner passes it; an agent over MCP gets a preview.

### Added

- **`messages export --output` refuses credential folders** and the WireCat apps' folders, as `attachments download`
  does.
- **Outlook.com and Microsoft 365 sign in with OAuth.** `mail <profile> session start --address <you>@outlook.com`
  shows what it will ask for, opens Microsoft's page in the browser, logs in to IMAP with the new token, and only then
  saves the profile and the tokens (keyring entry `oauth:microsoft:<profile>`). Sync and `messages send` use the token
  over IMAP and SMTP (XOAUTH2), refreshing it as needed; a token the server refuses is refreshed once, then the error
  `mail.oauth-refused` asks for a new sign-in. `session status` shows the app, scopes and expiry, never a token;
  `session end` forgets the sign-in and names where Microsoft lists the app. `--no-browser` prints the link only.
- **`microsoft_client_id`**: the Microsoft app to sign in with, set by you once (`config set --defaults`); an agent
  over MCP cannot change it. WireCat's own app is not registered yet, so for now this is required;
  [register a Microsoft app](docs/oauth-microsoft.md) gives the steps.
- **Gmail over OAuth with your own Google app**: `session start --client-file <Desktop client JSON>`
  (or, on a profile switched with `config set auth oauth`, `MAIL_GOOGLE_CLIENT_ID` and `MAIL_GOOGLE_CLIENT_SECRET`),
  for an account that cannot make an app password. The signed-in address must match the profile's. Gmail profiles
  keep app passwords unless switched.
  [Gmail with your own Google app](docs/oauth-google.md) gives the steps: a Google project just for mail, published
  without verification. `session end --revoke` asks Google to revoke it, which ends every sign-in of that project.
- **`mail doctor` lists each OAuth profile** with its app and last sign-in, from disk only, and warns from day 6 that
  a Google app left in Testing ends its sign-ins on day 7.
- `session status` and `session list` answer `auth` too.

### Fixed

- **An agent over MCP can attach several files**: `--file` of `messages send` and `messages forward` is a list there.
- **Sending a message no longer shortens the archive's coverage** to the last 10 minutes, which memo reported until
  the next full sync.
- **`attachments list` and `download` show every attachment**, not the first 50, and `drafts update` keeps them all.
- **Attachments are saved through cli-core's atomic write**, which also syncs the file and the folder to disk.
- The `memo mail delete` command is named as it is now, in the docs and the help of `messages delete --rules`.
- **Microsoft 365 is its own provider**, found by its MX record, and sends through `smtp.office365.com:587`
  ([Microsoft](https://learn.microsoft.com/en-us/exchange/mail-flow-best-practices/how-to-set-up-a-multifunction-device-or-application-to-send-email-using-microsoft-365-or-office-365));
  Outlook.com keeps `smtp-mail.outlook.com`.

## 0.6.0 — 01.11.2026

### Added

- **`mail <profile> messages export [query] --output <folder>`** writes the original messages of the stored mail that
  match a query to mbox files (one per folder, mboxrd) or a Maildir++ tree (`--format maildir`), for backup or for mu
  and notmuch. The store keeps text only, so each message is read from the server again. The folder is private (mode
  700, files 600); a folder with something in it is refused unless `--resume` goes on with an export or `--replace`
  writes over files of the same name. `--limit` and `--max-pages` bound a run, which also stops before its deadline;
  `--resume` skips what the folder holds and cuts back a half-written message.
- **`mail <profile> stats messages top --by sender|list|domain`** ranks the stored mail by sender, mailing list or
  sender domain, with unread counts and size.
- **`mail <profile> messages mark-read|mark-unread|star|unstar <ref…>`** and **`messages update <ref…> --flag <flag>
  --unflag <flag> [--replace]`** change flags and keywords on the server (read, flagged, answered, draft, `$Junk`, words
  of your own); a folder that keeps no keywords answers `provider_unavailable`.
- **`messages move|copy <ref…> --folder <folder|role>`** files mail by folder; on Gmail a move is a label added and
  `Inbox` taken away, a copy a label added, `--folder archive` only `Inbox` taken away.
- **`messages delete <ref…>`** moves mail to Trash, never expunges it; `--rules` is memo's envelope cleanup, moved
  here: envelope mail the rules let go, each decided again, with Gmail's labels and stars read again just before the
  move, a fresh store backup required and a first run of at most 100; it refuses to run from a schedule.
- **`messages restore --run <id>`** undoes a change run, last step first: Trash back to where the mail was (on Gmail
  with its labels), moves back, copies removed, flags as they were. memo's `mail delete` run ids restore here too.
  Outside Gmail a copy is removed for good by the UID the server gave it, never by a Message-ID search that could find
  the original.
- **`folders create|rename|delete`**; `delete` is a preview until `--yes`, and refuses a folder that holds mail, or
  whose count the server does not give, unless `--allow-dangerous`, which only the owner passes at a terminal.
- **`rules list|add|remove|apply|export|import`**, moved from memo with the same options: the profile is the mailbox,
  so there is no account argument; the default import format is `mail`, the file memo's export writes.
- Every message write takes the messages by `ref` or by `--filter '<query>'` (`--limit`, newest first). A deletion,
  a `--filter` change and a change of more than 20 messages answer with a preview and the command with `--yes` in
  `next`; `--dry-run` only previews. The store follows each server change at once: flags, folder and UID, Gmail labels,
  deletion.
- **Permissions:** `messages.delete`, `folders.delete` and `messages.bulk` (any change of many) ask; the rest of the
  changes go ahead. `MAIL_READ_ONLY=1` refuses them all. Each attempt goes into the send journal (cli-core 0.522.0).
- Error reasons (`mail.no-trash`, `mail.run-unknown`, `mail.archive-unverified`, …) now reach the JSON error.
- **`mail <profile> drafts list|create|update|delete`** keeps drafts in the mailbox's own Drafts folder, so an agent
  writes one and the owner checks and sends it from any mail app. `create` takes `--to`, `--cc`, `--bcc`, `--subject`
  and the text (`-` reads stdin); `--reply-to <ref> [--reply-all]` answers a stored message in its thread. A draft is
  named by its Message-ID; `update` replaces only what is given and keeps the rest, the thread and the attachments,
  and moves the old version to Trash; `delete` removes it for good and asks first (`drafts.delete`).
- **`mail <profile> tags add|remove <tag…> --message <ref> | --chat <ref>`** and **`tags list`** put your own tags on
  stored mail and conversations. They stay in the local store, in the same tables memo tags with, and never reach the
  server; `search messages tag:<tag>` finds them. Provider keywords stay `messages update --flag`, Gmail labels
  `messages move|copy --folder`.
- **`mail doctor`** says when a change run stopped part way, and when mail a run moved to Gmail's Trash is within five
  days of Gmail emptying it, with the `messages restore` command for each. memo's doctor said this until the cleanup
  moved here; memo's own cleanup runs count too. It needs cli-core 0.524.0 (`appDoctorCommand`'s `local` check).
- **`search messages` asks the mail server too** for mail sync has not read yet: `--backend archive|server|both`
  (default `both`) and `--server-time` (default 5s), as `tg search messages` has them. Gmail is searched once in All
  Mail with its own syntax (X-GM-RAW); other servers with IMAP `UID SEARCH` in INBOX, Sent and Archive, or the
  profile's `folders`. The server gets the words, `from:`, `to:`, `cc:`, `subject:`, `body:`, `is:` and `date:`; what
  it finds is stored, and the same query then runs on the store, so the answer means the same on both backends and
  each hit says `found_in`. The mailbox is opened read only. `permissions.messages.server-search=deny` turns it off;
  `--offline` and `MAIL_READ_ONLY` keep to the store (cli-core 0.525.0).
- **`mail <profile> messages send --to … --subject … [text]`** sends over the provider's SMTP server with the same
  app password; the text comes from stdin when left out. `--cc`, `--bcc`, `--file <path>` (repeat; a named path, never
  a pattern; credential and WireCat folders refused without `--allow-any-file`, which an agent over MCP never gets). `--reply-to <ref> [--reply-all]`
  answers a stored email: `In-Reply-To`, `References`, `Re:`, the original quoted, `\Answered` set on it.
- **`messages forward <ref> --to … [text]`** sends the original attached whole (`message/rfc822`), `Fwd:` before its
  subject, and sets `$Forwarded` on it.
- **Sent and the store after a send.** Gmail files SMTP mail in Sent itself; elsewhere the copy (with its Bcc line) is
  appended to Sent unless Sent already holds that Message-ID. The message is then read into the store as `sync` reads it,
  so it has the server's id and never a second row.
- **Safety for sends.** Mail to anyone but the owner asks first: new key `messages.send.others`, default `ask`, which
  the owner may set to `allow`. The question shows from, to, cc, bcc, subject, each attachment and the first
  lines. `MAIL_READ_ONLY=1`, `readonly` and `deny` refuse; every attempt goes into the send journal without addresses,
  subject or text; each recipient counts toward `sends_per_hour`; sends are spaced with the shared request pace
  (cli-core 0.523.0). An answer lost after the message left is `outcome_unknown`; `--operation-id` retries it and sends
  nothing when Sent already has it. `--dry-run` builds the message and sends nothing. A text that says "attached" with
  no file warns.
- **`drafts send <id>`** sends a saved draft through the same path as `messages send` (its keys and question, the
  hourly limit, the journal, the Sent copy), then removes it from Drafts.
- **`attachments list <ref>`** and **`attachments download <ref> [number…] --output-dir <dir> [--replace]`**: the
  files of one email, read from the server and numbered as the store numbers them, saved readable only by you under
  their plain names; an existing file is kept unless `--replace`.
- **Profile keys `smtp_host`, `smtp_port`, `smtp_security`** name the submission server for a provider the built-in
  list does not know. The built-in servers were checked against each provider's help page; Yandex's is now
  `smtp.yandex.ru:465`.

### Changed — may break callers

- **An agent over MCP mails only the owner.** `messages send`, `messages forward` and `drafts send` to anyone else
  answer `permission_error` over MCP until the owner sets `permissions.messages.send.others` in the config (`ask` or
  `allow`); an `mcp serve --permission` cannot open it. At a terminal it still asks.
- `mail` is no longer read-only: an MCP client with `--allow-writes` can change the mailbox through the `write` tool,
  within the profile's permissions.
- **On a server with OBJECTID (Fastmail, Cyrus) an email's id is the hash of its Message-ID, as memo makes it**, not
  the server's EMAILID, and its thread comes from References. Ids come from cli-core's `mailIds`, which memo uses too,
  so the two never store one email twice. Gmail keeps its own ids; Yandex and Mail.ru ids do not change.
- **An agent cannot change where the app password goes, nor who it may mail.** Over MCP, `config set` and
  `config unset` refuse `address`, `login`, `imap_host`, `imap_port`, `imap_security`, `smtp_host`, `smtp_port`,
  `smtp_security`, `auth` and `permissions.messages.send.others` even with `mcp.authority`; the owner changes them in a
  terminal (cli-core 0.530.0).

### Fixed

- **Built on cli-core 0.530.0 and cli-base 0.71.0.** The command lint now knows `drafts`, `--cc`, `--bcc` and
  `--reply-all`, and accepts `--to <address>` and `--subject <text>` beside the messengers' `<chat>` and `<ref>`, so
  thirteen lint overrides are gone and the budget is 11. The audit compares mail in cli-base's `mail-shared` group and
  runs without `--complete`. cli-core also stops hiding a locked store when it scores senders.
- **Gmail labels are decoded once.** imapflow already decodes them, and mail decoded `R&D-team` again into `Rteam`.
- **`sync` says when it leaves stored rules out**: `rules_unread` and `rules_unread_why` (such as `condition label`)
  in the answer and a `mail.rules-unreadable` issue, when the rules hold a condition this mail does not know.
- **`sync --rescan` fails on a locked or broken store** instead of reporting the rethreading done.
- **An attachment's file name is cleaned as cli-core's downloads clean it**: direction and zero-width characters
  that disguise an extension go, and on Windows a reserved name (CON, NUL, …) falls back to `attachment-<n>`.

## 0.5.0 — 01.11.2026

### Fixed

- **A scheduled sync runs from its timer.** The timer starts `mail schedule exec <file>` with no profile, and mail refused it
  with "name a profile" before reading the schedule, so no timed run worked in 0.3.0 and 0.4.0. `schedule exec` now needs
  no profile; the schedule's own environment names it (cli-core 0.521.0).

## 0.4.0 — 01.11.2026

### Added

- **`mail <profile> search messages '<query>'`** searches the profile's stored mail offline, with the query language
  of every WireCat CLI and memo's ranking: any form of a word, `from:`, `to:`, `subject:`, `label:`, `is:unread`,
  `has:attachment`, `content:`, `date>7d`, and `list:` for a mailing list by its List-Id or domain. Mail from a
  suspicious sender comes after the rest (`--plain-order` keeps the words' order); `--newest`, `--exact`, `--page`.
- **`mail <profile> messages show <ref>`** gives one email whole, with the first 4,000 characters of each
  attachment's text (`--full`: all of it and the HTML body), and `--before-n`/`--after-n` emails of its thread, in the
  JSON `memo messages show` gives.
- **`mail <profile> conversations list [query]` and `conversations show <thread>`**: the threads, newest first,
  filtered by `subject:`, `emails_count>1` or `last_email_at>7d`, and one thread's emails oldest first.
- Each reads the profile's own mailbox only; a reference of another mailbox is refused. Over MCP they are `read`
  commands.

## 0.3.0 — 01.11.2026

### Added

- **`mail <profile> schedule`** runs a mail command on a timer through systemd, launchd or Task Scheduler, as `tg`
  does: `mail ya schedule command mail-ya --every 5m -- sync`. `doctor` says when a scheduled run keeps failing.

## 0.2.0 — 01.11.2026

### Added

- **The skill on ClawHub names its program and npm package**, so an OpenClaw user is told to install `@wirecat/mail-cli`
  before the skill works, as with the other WireCat skills.
- **mail's MCP server is listed in the official MCP Registry** as `dev.wirecat/mail-cli`.
- **`session start` prints the server it found before it sends the password**: host, port, security and login, so
  a wrong guess of discovery is seen before the password goes to it.
- **A new profile saves how it signs in (`auth`).** A profile saved before keeps working with its `imap_*` settings and
  signs in with an app password, with nothing to migrate.

### Changed — may break callers

- **`sync` reads All Mail on Gmail when the profile names no folders.** Archived Gmail mail leaves INBOX, so a sync of
  INBOX alone took it for deleted. All Mail is found by its role, so a Gmail account in another language works too.
- **Headers are read as memo reads them.** A mailing list's `List-Id` is stored without its angle
  brackets and in lower case, and Reply-To, Gmail's SPF, DKIM and DMARC verdicts and the attachment hint are read at
  list time, so the owner's rules see the same fields in both tools.

### Fixed

- **`sync` applies the account's stored mail rules, as memo does.** A skip or envelope rule decided in memo now holds
  for `mail sync` too, and both tools keep the same saved position, which holds a fingerprint of the rules. A Gmail
  profile syncs in Gmail mode, as memo does.
- **Gmail labels are named as memo names them** (`Inbox`, `Sent`, `Starred`, decoded names), so stored `label:Inbox`
  mailboxes keep matching and nothing is stored as `label:\Inbox`.
- **`sync --rescan` moves replies stored by 0.1 into their thread** on a server without thread ids, such as Yandex.
  The answer says how many in `rethreaded`. Gmail's threads are not touched.
- **A reply is stored in its conversation on servers without thread ids, such as Yandex and Mail.ru.** The thread is
  the first email named in References, else in In-Reply-To. Mail stored before moves with `sync --rescan`
  (above). Gmail keeps its own ids.
- **Every command that asks the server is bound by the run's deadline and Ctrl-C.** `session start` and
  `session status --check` opened the mailbox on their own, without the deadline or the abort the other commands
  had, and a source could reconnect after it was closed.
- **`sync` asks for at most 20 MB of message bodies in one request**, as well as at most 15 messages, so a batch of
  large attachments does not hold a connection for minutes or fill memory.
- **The schemas of `account check` and `session status` name `file` as a password source.** A password kept in the
  private file was answered as `file` while the published schema allowed only `environment`, `keyring` and
  `himalaya`, so a client that checks answers against the schema refused it.
- **A `sync` that `--limit` stopped says so.** It answers `stopped: "limit"` and how many new emails it left in
  `remaining`, and its next step says the run saved the emails `--limit` allows, instead of saying it stopped to
  answer in time.

## 0.1.1 — 01.11.2026

### Fixed

- **The docs take you from `sync` to a first found email, and say how the password is really kept.** Installation,
  usage and the docs index end with `memo search mail`, since `mail` fills the shared store and memo searches it. The
  password is kept in the keyring, falls back to a private file when the keyring fails, and can come from
  `MAIL_PASSWORD`; it is never read from stdin. `rate_limited` names both causes: the server limiting the account, and
  `sync` running out of its own request budget. The docs also say that `memo mail delete` moves Gmail mail to Trash.

## 0.1.0 — 31.10.2026

### Added

- **`mail` reads a mailbox over IMAP into the shared WireCat store, and never changes the mailbox.** `memo` and the
  other WireCat tools then search and read that mail on your computer. `mail` does not send mail.
- **`session start` signs a profile in with an app password.** A new profile takes `--address`, or asks for it at a
  terminal. It finds the server through a built-in table (Yandex, Gmail, iCloud, Mail.ru, Fastmail), the MX record,
  Thunderbird's ISPDB and the domain's autoconfig file; `--provider`, or `--host` with `--port` and `--security`, sets
  it by hand and skips those lookups. It shows the steps to prepare the mailbox, asks for the app password with no echo
  (or reads `MAIL_PASSWORD`), checks it on the server, and only then saves the profile and keeps the password in the
  OS keyring. Without a terminal it never asks and names the missing option or variable. An app password that
  Himalaya already keeps in the keyring is used when `mail` has none. The steps for every provider are on
  [Prepare the mailbox](https://github.com/WireCatLabs/mail-cli/blob/main/docs/providers.md). Outlook and Microsoft 365
  accept only OAuth, so `session start` refuses them for now.
- **`session status`, `session end` and `session list` manage the sign-in.** `session status --check` logs in to prove
  the password still works; `session end` forgets the password and keeps the synced mail; `session list` takes no
  profile and lists the profiles on this computer.
- **`account check` and `folders list`** log in and show what the server supports, and the folders with their role and
  message counts.
- **`sync` reads new mail into the shared store and skips what is already there.** It reads INBOX and Sent unless
  `--folder` or the profile names other folders, newest first, from `--since-time` (default: the last 30 days). A date
  alone starts at local midnight, and the answer gives the time zone and the window in UTC. `--limit` caps the new
  messages of one run and `--rescan` lists the whole window again. It saves text and headers, not attachments.
- **A big mailbox syncs over several runs.** `sync` spends a request budget sized to its deadline (15 minutes at a
  terminal, 45 seconds over MCP; `--timeout` and `--max-pages` change it), saves after each part and answers
  `state: partial` with the command to go on. `mail <profile> status` shows how far it is, also while a sync runs.
  When messages were left unread or deletions were not checked, the answer says so in `meta.issues`.
- **`sync` survives a flaky server.** A dropped connection is reopened after a short wait and the run goes on; a
  message the server cannot answer now is asked for again at the end of the run and left for the next one. On a server
  with no message ids, such as Yandex, each new message is downloaded once and stored mail is not read again.
- **AI agents use `mail` through MCP and a skill.** `mail <profile> mcp serve` offers the profile's commands to an
  agent over stdio, or over HTTP behind your own tunnel with `--http`; the profile's permissions decide what runs, and
  `--permission` only tightens them. `mail skill install` installs the tool's instructions for Claude Code, Codex,
  Gemini CLI and OpenClaw, and for Hermes with `--for hermes`.
- **The app password falls back to a private file when the keyring fails, and is never asked about.** `session start`
  keeps the password in `credentials.json` (mode 600) in the config folder, says so once on stderr, and answers
  `credential_storage`. `--credential-storage file` chooses the file outright, not recommended. `session status` can
  answer `password_from: "file"`.
- **A run with moved folders never removes the owner's app password from the OS keyring.** Such a run reads the owner's
  password but never replaces or removes it, and stores a new one in a temporary entry. `session end` on the owner's
  password removes nothing and answers `kept: "owners-sign-in"`.
- **`wcat mail` runs the tool, and `wcat --help` lists it.** The package installs `wcat-mail` beside `mail`, and
  `wcat-mail --wcat-describe` prints the tool's name, version and description for `wcat`.
- **`doctor --online` says whether a newer version is published.** It makes no call to the mail server.
- **The commands every WireCat tool shares:** `doctor`, `commands`, `config`, `skill`, `runs` and `upgrade`.
