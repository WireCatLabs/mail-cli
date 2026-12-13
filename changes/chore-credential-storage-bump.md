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
