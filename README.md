# Aranea

A private money dashboard for a phone and a laptop. This repository holds only the code and made-up numbers. Real data never goes here: it is encrypted on the device and synced through a separate private repository.

- `npm ci`, then `npm run dev` and open `/?demo` for made-up numbers
- `npm test` checks the money logic, encryption, sync and the daily job
- `npm run build`, then `node tests/browser/flow.mjs` walks through the built app in Chrome, and `node tests/browser/shots.mjs shots` takes a picture of every screen

A push to `main` tests the app and publishes it with GitHub Pages.
