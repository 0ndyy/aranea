# Aranea data

Keep this repository **private**. Everything about money in `ops`, `base`, `daily` and `files` is locked with a key that exists only on your own devices.

- `keys/` lets a new device in, together with your passphrase or recovery code
- `summary.json` appears only if you turn on Claude's access in the app. It is **not** locked: totals only, no single payments or account numbers
- `trading212.json` is written by the nightly job, and only while Claude's access is on. It is **not** locked either: holdings with tickers, share counts, values and gains, no orders or account number
- `reports/`, on a branch of its own, holds the checkups your Claude advisor writes, if you use one. They are **not** locked, and they stay until you delete them in the app (Claude, Delete all reports)
- `job/` and `.github/` are the daily Trading 212 and exchange rate update. Once a week it also reads the past and asks Yahoo Finance for public prices, by name only

Don't edit files here by hand. The app ignores a file that was changed.
