### Fixed

- **Times show in your own time zone, with the offset.** With cli-core 3.9.0 and cli-base 3.2.1, text output and
  `--compact` rows print a stored time as `2026-01-15 00:30 +01:00` instead of UTC with no mark, and a day as
  `2026-01-15`. A `--json` answer keeps every UTC field and adds `<field>_local` beside it, such as
  `signed_in_at_local` in `mail doctor --json`.
- **`mail --help` points agents to `mail skill show` first** and replaces the long list of other tools with one
  `wcat search all` line and `wcat --help`.
