### Fixed

- **A move, copy or delete the mail server refuses is an error, not "done".** `messages move`, `copy`, `delete` and
  `restore` answered `applied: true` when the server said no or the connection dropped, while the mail stayed where it
  was; after a `delete` it also left search. A refusal now fails with `provider_unavailable`
  (`mail.write-refused`) and the store keeps the mail.
- **A connection that drops during any change to the mailbox is `outcome_unknown`**, for flags and labels too: the
  server may have made the change, so check the mailbox before running the command again.
- **On a server without the MOVE command, mail that was copied but not removed says so** (`outcome_unknown`,
  `mail.move-half-done`): it may be in both folders.
- **`drafts update` says when the old version could not be moved to Trash.** It named Trash as the old version's
  place even when both versions were still in Drafts.
