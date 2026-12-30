# Working on Aranea

Preact 11, TypeScript, Vite. No server. English text, Czech crowns as the main currency.

## Rules
- This repository is public. Only code and made-up numbers, never real data, keys, repository tokens or exports.
- The app is read-only towards banks and brokers: no payments, orders or account edits.
- Trading 212 keys live only as secrets of the private data repository. The app never sees them.
- Claude may read `summary.json` in the data repository and never writes there.
- Amount fields accept `40kc`, `15eur`, `55$`, `21bht`, `120+45`. Show symbols, not codes.
- Own transfers between accounts never count as spending or income. Pension savings don't either: the bank runs them, so they have their own place in the net worth (`group: 'pension'`) and never join the person's investments.
- Colours carry meaning: `KIND_COLORS` for kinds of money, `COLORS` for categories (check changes for colour blindness), green for money in, orange for money out, amber only for "now" and "look here".

## Where things are
- `src/core/`: pure logic, no browser. `compute.ts` turns records into every number shown; `george.ts` reads bank exports; `money.ts` reads and prints amounts; `summary.ts` is exactly what Claude may see.
- `src/store/`: `app.ts` (state and actions), `crypto.ts`, `sync.ts`, `github.ts`, `db.ts`.
- `src/ui/`: `hide.ts` (hiding amounts, shake), `screens.tsx`, `forms.tsx` (panels), `settings.tsx`, `start.tsx`, `graph.tsx` (`Plot` with the fine lines behind every graph, net worth, forecast), `charts.tsx` (month and year picker, spending charts, recap bars), `nav.ts` (`go` follows a link, `tab` is the phone's bottom bar), `style.css` (Silk colours are the variables at the top).
- `data-repo/`: what the private repository starts with, including the daily job. After changing it, copy it there by hand.

## How data works
- One record is `{id, t, u, by, del?, v}`. The newest `u` wins. Pension savings are an `invest` record with `pension: true`; its value is the last typed one plus the payments since. Store what the person typed or imported and derive the rest in `compute()`.
- Synced files are age-encrypted, and signed with Ed25519 together with their path. The daily job has its own signing key that may only write `snap` and `rate` records.
- `newKeys()` replaces all keys: GitHub changes first in one commit (`swap`), then this device. Other devices notice that `keys/public.json` holds another key, send nothing and ask for the new passphrase (`takeKeys`). The daily job keeps its own key.
- Changing the record or file format needs a migration: devices already hold data.
- George files: one file is one account (the real header is `REAL` in `tests/core.test.ts`: `… vlastníka` columns are the own account, `Název protiúčtu` is the shop or person). A file is matched to a saved account by number, by payments already here or by its name (`matchAccount`). A remembered category goes by the shop's name, or by the other account's number for transfers (`ruleKey`). George's transaction ID decides what is already imported (`compareTxs`).

## Traps
- Preact 11 doesn't add `px` to numbers in `style`. Write `h + 'px'`.
- The page has a strict content policy in `index.html`. A new outside address has to be added there.
- Every GitHub Pages site of one account shares the same browser storage, so don't publish other people's code from this account.
- After UI changes run `npm run build`, `flow.mjs`, `layout.mjs` and look at the pictures from `shots.mjs`.
