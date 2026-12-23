### Fixed

- **`session end` with a locked keyring fails with `credentials.unreachable`.** It answered `ended: false` and exited 0,
  which reads as "there was no password", and the password was there again after the unlock. `ended: false` now means
  that none was stored.
