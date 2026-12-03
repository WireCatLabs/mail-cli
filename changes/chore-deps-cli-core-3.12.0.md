### Fixed

- **mail moves to cli-core 3.12.0 and cli-base 3.2.5.** A sync run by WireCat Desktop prints its progress, and the
  local store moves to version 89, which adds notifications. Every WireCat tool moves to this version together: a
  tool on an older cli-core cannot read a store a newer one has moved.
