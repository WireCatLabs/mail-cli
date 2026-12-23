### Fixed

- **`rules add --filter` refuses a field given twice with two values.** `label:a label:b` kept only the last one, so
  the rule matched more mail than asked. Add a rule for each value instead.
- **`account inspect` says how many emails it could not read**, in `unreadable`, and is then not complete.
- **`account inspect --domain-age` shows the groups when the list of domain registries does not answer.** It failed
  after reading the whole mailbox; the domains now count as failed lookups, with a warning.
- **The next step of a stopped `sync` keeps `--attachments` and `--no-attachments`.** Following it could read the
  attachments the first run was told to leave out.
