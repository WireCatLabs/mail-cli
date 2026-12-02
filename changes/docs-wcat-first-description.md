### Fixed

- **The agent skill's description sends reads to wcat.** It keeps syncing, sorting, rules, drafts and sending for
  `mail`, and says to find or read an email with `wcat search all` first, even when the question names mail; `mail`'s
  own search is the fallback when wcat is not installed.
- **mail moves to cli-core 3.10.1 and cli-base 3.2.3**, which stops the crash when two cli-base copies share one npm
  tree.
