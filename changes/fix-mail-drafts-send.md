### Fixed

- **`drafts send` sends the draft as it is saved.** It sent only the plain text, from the main address and without
  Reply-To, then removed the draft, so the HTML, inline images and other headers were lost. It now sends the saved
  message itself: only Message-ID and Date are new, and Bcc and the notes mail apps keep in a draft (`X-Mozilla-*`,
  `Fcc` and the like) stay out. `--dry-run` and the question before sending show the real From, Reply-To, attachments
  and `html: true`.
- **`drafts update` changes only what is given.** A new subject or recipient leaves the HTML and every other header as
  they were. A new text is plain and replaces a formatted one: the command warns, and the old version is in Trash.
- **`drafts send` keeps the draft when the copy for Sent could not be stored**, since it is then the only copy.
- **A recipient the mail server refuses is named.** `messages send`, `messages forward` and `drafts send` said "sent to
  2 recipients" when one of them was refused. They now count only those that were taken and list the others: in the
  text, in `refused`, and as `mail.recipient-refused` in `meta.issues` with `meta.complete: false`. The exit code stays
  0, because the message did go to the others.
