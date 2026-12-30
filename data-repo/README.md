# Aranea data

Keep this repository **private**. Everything about money in `ops`, `base`, `daily` and `files` is locked with a key that exists only on your own devices.

- `keys/` lets a new device in, together with your passphrase or recovery code
- `summary.json` appears only if you turn on Claude's access in the app. It is **not** locked: totals only, no single payments or account numbers
- `job/` and `.github/` are the daily Trading 212 and exchange rate update. Once a week it also reads the past and asks Yahoo Finance for public prices, by name only

Don't edit files here by hand. The app ignores a file that was changed.
