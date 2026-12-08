### Changed — may break callers

- **Rename `MAIL_*` to `WCMAIL_*`.** From this release mail reads only the `WCMAIL_` names (`WCMAIL_PROFILE`,
  `WCMAIL_PASSWORD`, `WCMAIL_READ_ONLY`, `WCMAIL_TIMEOUT`, `WCMAIL_GOOGLE_CLIENT_ID`, `WCMAIL_GOOGLE_CLIENT_SECRET`,
  `WCMAIL_MICROSOFT_CLIENT_ID`, `WCMAIL_CONFIG_DIR`, `WCMAIL_STATE_DIR`, `WCMAIL_CACHE_DIR`, …); the old `MAIL_*`
  names do nothing. Rename them in your shell profile, scripts, cron jobs and systemd units. Schedules saved before
  keep running. Restart a running `mcp serve`.
