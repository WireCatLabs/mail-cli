### Fixed

- **`messages delete` deletes every copy of an email.** An email that lay in two folders, such as one sent to
  yourself, lost one copy and was hidden from search while the other stayed on the server. All its copies now go to
  Trash, `messages restore` brings each back, and an email is out of search only once the last copy went. `located` and
  `changed` count emails, not copies.
- **Undoing a Gmail move or copy keeps a label the mail already had.** `messages restore` also took away the label the
  mail was moved to when it had that label before. Runs made by earlier versions did not record it, so undoing them
  still takes it away.
- **The step a restore names brings the mail back to search.** It named a plain `sync`, which reads 30 days, so older
  mail stayed out. It now names the folders and the date to read from.
- **A change that stops part way says so.** The error names the run (`run_id`), the writes that were made (`writes`) and
  the `messages restore` command that undoes them, and `mail doctor` lists the run
  as unfinished until it is restored whole.
- **`folders rename` and `folders delete` change the store too.** Search found mail under the old folder, and one such
  email made a change of many fail whole. Subfolders are followed. Mail in a folder that is gone now counts as
  `missing`, and the rest of the change is made.
- **A command after undoing a move finds the mail** without a sync in between; it said the mail was missing. The same
  goes for a copy that was undone, which stayed on record in its folder.
- **A store that cannot be read is an error** in `messages export`, `stats`, `rules apply` and every change; it was
  shown as a mailbox with no stored mail.
