### Fixed

- **cli-core 3.16.2.** When a mail search finds messages a sync has not read yet, its next step
  (`mail.sync-found`) now asks the owner first: an agent no longer pulls that mail into the store unasked. Over MCP,
  a search answers while a sync runs, and sends still go one at a time
  ([cli-core 3.16.2](https://github.com/WireCatLabs/cli-core/releases/tag/v3.16.2)).
