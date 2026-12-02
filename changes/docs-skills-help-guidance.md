### Fixed

- **The agent skill is shorter and starts with `wcat search all`.** `SKILL.md` keeps the typical flow, the
  boundaries and the common mistakes; search, sync and export details are in `mail skill show reading`, and
  changing and sending mail in `mail skill show changing`. Agents search with wcat first and use `mail`'s own search
  when wcat is not installed.
- **`mail --help` lists what you can do**, with the flags to use, before the other tools.
