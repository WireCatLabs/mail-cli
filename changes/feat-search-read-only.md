### Changed — may break callers

- **`search messages` no longer stores what the mail server finds** (owner's ruling, 2026-11-29;
  [wirecat#928](https://github.com/WireCatLabs/wirecat/issues/928)). It still asks the server (`--backend`), and the
  same strict query decides the finds, but a find the store lacks is only shown: it comes first, with
  `found_in: "server"` and `ingested: false` in `--json` and "on the mail server, not stored" in the terminal, and
  `messages show` cannot read it until it is stored. The answer's `next` gives the command that stores it.
  `MAIL_READ_ONLY` no longer turns the server search off, since the search writes nothing
  ([usage](../docs/usage.md#search-your-mail)).

### Added

- **`sync --query '<query>'` stores only what the server's search finds for a query**, the mail a search showed as
  not stored. It asks the server as `search messages` does, tags what it stores by the owner's rules, stores a big
  email from its first 256 KiB for the next `sync` to read whole, and leaves the window and position of `sync` as they
  were. It takes no other `sync` option ([usage](../docs/usage.md#search-your-mail)).
