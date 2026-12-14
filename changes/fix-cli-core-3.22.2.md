### Fixed

- **A schedule under systemd survives a Node or package-manager upgrade** (cli-core 3.22.2). The unit named the
  versioned Node and package folders, which the next upgrade removes, and then failed before `mail` ran. It now starts
  the installer's program link on `PATH`, which an upgrade rewrites.
