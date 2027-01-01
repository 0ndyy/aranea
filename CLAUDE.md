# Working on Aranea

Preact 11, TypeScript, Vite. No server. English text, Czech crowns as the main currency.

## Rules
- This repository is public. Only code and made-up numbers, never real data, keys, repository tokens or exports.
- The app is read-only towards banks and brokers: no payments, orders or account edits.
- Trading 212 keys live only as secrets of the private data repository. The app never sees them.
- Claude may read `summary.json` and `trading212.json` in the data repository. The only thing it may write there is checkup reports in `reports/`, never data, keys or the job. Real report text never belongs in this repository, tests included.
- Amount fields accept `40kc`, `15eur`, `55$`, `21bht`, `120+45`. Show symbols, not codes. Crowns show whole, but an amount under one crown never shows as 0 (`places`), and dividends, interest and trades show `exact`.
- Own transfers between accounts never count as spending or income. Pension savings don't either: the bank runs them, so they have their own place in the net worth (`group: 'pension'`) and never join the person's investments.
- Colours carry meaning: `KIND_COLORS` for kinds of money, `COLORS` for categories (check changes for colour blindness), green for money in, orange for money out, amber only for "now" and "look here".

## Where things are
- `src/core/`: pure logic, no browser. `compute.ts` turns records into every number shown; `george.ts` reads bank exports; `money.ts` reads and prints amounts; `values.ts` reads an investment's past from any table; `summary.ts` is what Claude may see from the app; `readable()` in `daily.mjs` is what it may see from the nightly job. Both follow the same switch.
- `src/store/`: `app.ts` (state and actions), `crypto.ts`, `sync.ts`, `github.ts`, `db.ts`.
- `src/ui/`: `hide.ts` (hiding amounts, flipping the phone screen down), `screens.tsx`, `forms.tsx` (panels), `settings.tsx`, `start.tsx`, `graph.tsx` (`Plot` with the fine lines behind every graph, net worth, forecast), `charts.tsx` (month and year picker, spending charts, recap bars), `nav.ts` (`go` follows a link, `tab` is the phone's bottom bar), `style.css` (Silk colours are the variables at the top).
- `src/ui/place.tsx`: the page of one account, broker, pie, holding, shop or person. `open(id)` in `nav.ts` leads there; the ids are an account's record id, `bank`, `things`, `pension`, `where:X`, `pie:account:pie`, `hold:id`, `who:shop`, `paid` (dividends and interest from every place). `track(id)` in `compute.ts` gives the same id its graph. `Tree` is the list that expands in place and leads deeper. Going back restores the page and how far it was scrolled; `closeSheet(leave)` also leaves the page of something just deleted.
- `src/core/reports.ts` and `src/ui/reports.tsx`: the advisor's checkups (`reports/<date>.json`, `{v: 1, date, made, kinds, title, text, chat?}`, Markdown in `text`). Unsigned, so treated as a stranger's text: own small Markdown reader, no HTML, no pictures, https links with their address shown. `chat` may only lead to claude.ai and comes from the file, so the person's project address stays out of this public code. `veil` hides amounts, `REPORTS_ON` in `sync.ts` is their branch, whose other files are old copies that must never be read. The app only reads them, apart from `dropReports()`.
- `src/ui/portfolio.tsx`: pieces those pages share (gain, one row, what happened, orders). Investments treats every place the same, Trading 212 is only one of them.
- `data-repo/`: what the private repository starts with, including the daily job (`daily.mjs` reads, `past.mjs` rebuilds the past). After changing it, copy it there by hand.

## How data works
- One record is `{id, t, u, by, del?, v}`. The newest `u` wins. Pension savings are an imported bank account (`pensionAccounts` finds it); without one they're counted from the payments sent there. Store what the person typed or imported and derive the rest in `compute()`.
- Synced files are age-encrypted, and signed with Ed25519 together with their path. The daily job has its own signing key that may only write `snap`, `rate`, `act` and `past` records (`JOB_MAY`).
- Trading 212 gives no past values. Once a week, and on every run by hand, the job reads all past orders, dividends and deposits (`act`), counts backwards from today's holdings and multiplies by public prices from Yahoo, which are used only when they match the prices the person paid; otherwise it draws a line between those. The result is one `past` record: an estimate, drawn paler (`real`, `guess`). A real `snap` always wins. Yahoo and Frankfurter may be asked only for a name or a currency, never told an amount.
- Money in: "Dividends and interest" (`isPaid`) counts as income and shares one row with the broker's dividends in `changes()`; "Refunds" (`isRefund`) has negative `spend`, so it lowers the month's spending and is never income. It is still listed under "Came in" and has its own row in `changes()`, next to spending before refunds.
- Categories that were renamed are translated when read (`nowCalled`), saved records keep the old name.
- `newKeys()` replaces all keys: GitHub changes first in one commit (`swap`), then this device. Other devices notice that `keys/public.json` holds another key, send nothing and ask for the new passphrase (`takeKeys`). The daily job keeps its own key.
- Changing the record or file format needs a migration: devices already hold data.
- George files: one file is one account (the real header is `REAL` in `tests/core.test.ts`: `… vlastníka` columns are the own account, `Název protiúčtu` is the shop or person). A file is matched to a saved account by number, by payments already here or by its name (`matchAccount`). A remembered category goes by the shop's name, or by the other account's number for transfers (`ruleKey`); what came from a name is remembered apart (`inKey`). George's transaction ID decides what is already imported (`compareTxs`).

## Traps
- Preact 11 doesn't add `px` to numbers in `style`. Write `h + 'px'`.
- Place pages have a second `nav` (the way back). In tests use `nav.tabs` for the bottom bar.
- The page has a strict content policy in `index.html`. A new outside address has to be added there.
- Every GitHub Pages site of one account shares the same browser storage, so don't publish other people's code from this account.
- Motion sensors (`hide.ts`): a browser set to "ask" sends no events until `askMotion()` runs from a tap, and then only to a listener added afterwards (`listen`). Brave blocks them from the start. Never tell people to allow them for every site.
- Browser tests run on 31 December 2026 (`lib.mjs`), because the made-up numbers depend on the day.
- Vibration (`buzz` in `hide.ts`) is one light tick of 50 ms, on purpose. Chrome reports success even when the phone swallows it: always in silent mode, and in some versions when touch feedback is off.
- Flip: reading in bed with the phone above you also faces it down, so `flipFinder` wants a quick turn from screen up. Nobody can read the screen during a flip, so the test remembers what happened.
- A passkey must be made with `residentKey: 'required'`, and its key asked for even when the phone says nothing about it at creation. Otherwise fingerprint unlock fails on Android.
- After UI changes run `npm run build`, `flow.mjs`, `pages.mjs`, `layout.mjs` and look at the pictures from `shots.mjs`.
