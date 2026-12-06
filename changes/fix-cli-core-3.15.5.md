### Fixed

- **mail moves to cli-core 3.15.5 and cli-base 3.2.10.** `mail <profile> messages import` reads a whole mbox file in
  one run, 200 emails a round, each round saved, instead of stopping after the first 200; `--max-messages` still stops
  it at that many. The local store moves to version 90, which the other WireCat tools already use: a tool on an older
  cli-core cannot read a store a newer one has moved.
