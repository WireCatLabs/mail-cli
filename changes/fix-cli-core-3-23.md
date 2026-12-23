### Fixed

- **An mbox file imported from a date on is read again when more of it is asked for** (cli-core 3.23.0). After a
  `messages import --since-time`, importing the same file whole listed nothing and said it was complete. The first
  import of a file after this update reads it once more.
- **A deleted email takes the summary a model wrote of it** (cli-core 3.23.0). Emails deleted before keep theirs.
- **`store reset`, `store restore` and `store recover` never leave you without a store** (cli-core 3.23.0). Stopped half
  way, a restore could leave none, and a reset could lose what another program wrote meanwhile.
- **A schedule's timer finds Node when it starts an installer's link** (cli-core 3.22.14). Under npm with mise or nvm it
  ended with status 127.
- **A mail server that is down is no longer reported as a locked keyring** (cli-base 3.9.0). The reason is
  `provider.unavailable`, so a schedule tries again instead of waiting for an unlock.
