### Fixed

- **embeddinggemma-gpu is the default search model.** After `models download embeddinggemma-gpu`, a store moves to it
  one part per sync, and mail no longer adds vectors of the old model to a store that wcat already moved. From
  cli-core 3.17.4.
- **`doctor` says why `profiles` is empty while a profile is signed in**, and names `mail session list` for the
  signed-in ones. From cli-core 3.17.3.
