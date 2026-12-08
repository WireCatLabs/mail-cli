### Changed — may break callers

- **A `readonly` level stops only a change in the mailbox, and an agent runs local work through `mail_read`.**
  `attachments download`, `messages export`, `messages import` and `tags add|remove` change only this computer, so
  they run under a `readonly` level, and over MCP through `mail_read`; `mail_write` refuses them and names
  `mail_read`. Sends, moves, deletes and the other changes on the server stay writes, and `MAIL_READ_ONLY` still
  refuses every local change. From cli-core 3.18.0.
- **`rules apply` stays a write.** It drops the stored text and attachments of the mail a rule matches, which may be
  the only copy, so a `readonly` level and `mail_read` refuse it, and an agent runs it through `mail_write`.
