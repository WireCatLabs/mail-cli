### Fixed

- **Times show in your own time zone, with the offset.** Text output and `--compact` rows print a stored time as
  `2026-01-15 00:30 +01:00` instead of UTC with no mark, and a day as `2026-01-15`. A `--json` answer keeps every
  UTC field and adds `<field>_local` beside it, such as `signed_in_at_local` in `mail doctor --json`.
