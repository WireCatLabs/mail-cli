### Changed — may break callers

- **A server find says it is not stored in one place** (cli-core 3.4.1, was 3.4.0). In the terminal, the separate
  "(on the mail server, not stored)" line under each find is now a `server` tag on the find's header line
  (`… · bill, direct · server`). In `--json`, `found_in: "server"` alone says it: the `ingested: false` field 0.41.0
  added is gone, since it only repeated `found_in`.
