### Fixed

- **The agent skill now starts only for requests about email**: a named mailbox or account, an email or thread, a
  send or change, mail rules, setting up or syncing a mailbox. It used to start for any task that needs the owner's
  mail. A question that names no channel goes to WireCat's search across all sources, and the skill no longer
  points at it.
