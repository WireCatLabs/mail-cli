### Added

- **Write switches.** `mail config set writes off` stops mail's writes, `mail config set writes.all off` stops every
  WireCat tool's. Both cap every profile, for the owner, scripts and agents alike. Turning one on works only at a
  terminal or from WireCat Desktop. A write they refuse names the line that turns them back on. `config show` lists
  both under `store_settings`
  ([cli-core 3.17.0](https://github.com/WireCatLabs/cli-core/releases/tag/v3.17.0)).
- **`mail <profile> mcp add hermes` adds the profile's MCP server to Hermes Agent**, as `mcp add codex` and
  `mcp add claude-code` do for theirs.

### Changed — may break callers

- **A refused write names its fix.** A permission level, a write switch and the read-only lock refuse with a message
  that holds the line the owner runs, with the real profile where it needs one, such as `mail config set writes on`; an agent shows
  it and does not run it. The reasons are `permission.level` and `permission.ceiling`, and the read-only lock keeps
  `access.denied`. A caller that matched the old words before `to allow it:` sees new ones
  ([cli-core 3.17.0](https://github.com/WireCatLabs/cli-core/releases/tag/v3.17.0)).

### Fixed

- **No console windows flash on Windows.** mail's own lookup of an old Himalaya password and every program cli-core
  starts (PowerShell, the embedding and model processes, ffmpeg, a background server, a schedule's command) start
  hidden. A schedule's Task Scheduler task starts node through a hidden launcher, so a sync every few minutes no longer
  opens a console window. mail moves to cli-core 3.17.1 and cli-base 3.3.1
  ([cli-core 3.16.5](https://github.com/WireCatLabs/cli-core/releases/tag/v3.16.5)).
