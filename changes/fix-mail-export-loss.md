### Fixed

- **`messages export` writes Gmail's mail.** On a Gmail profile it wrote no message and answered `complete: true`. It
  now finds each message on the server by Gmail's own id.
- **Every matching email is accounted for.** `not_located` counts mail the store has no place on the server for; the
  answer is then not complete. `in_other_folders` counts mail filed only in folders the export does not read.
- **Folders with similar names no longer share a file.** `A/B` and `A.B`, or `Work` and `work`, were written to one
  file and only the last one was kept. The second now gets a number, such as `A.B (2).mbox`. `--resume` of an export
  an earlier version began writes such folders again.
