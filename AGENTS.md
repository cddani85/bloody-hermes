This is a Blood package (`package.blood` + `.blood` files).
Run `blood guide` for syntax/laws, `blood guide std` for typed stdlib signatures, and `blood guide list` for all topics.
Run `blood check` and `blood test` after edits (both auto-sync disk).

Where things are: `src/main.blood` starts, `args.blood` reads options, `cli.blood` and `extend.blood` name the subcommands and tools,
`agent.blood` is the agent loop, `router.blood` and `wire_*.blood` talk to models, `gate.blood` decides what may run, `front.blood` is
what every interface offers the agent, `place.blood` runs commands here or elsewhere.
All files share one namespace, so a top-level name can exist only once, also when it is `priv`.
Tests: `blood test`, then `blood build --release` and `node tests/server/NAME.mjs` and `python3 tests/gateway/check.py` against the program.
The release build finds ownership errors that `blood check` does not.

`desktop/` is a package of its own: a native window that talks to `bhermes serve`. Read `desktop/README.md` before changing it, and run `blood check` and `blood test` there.
Accounts at model providers are in `accounts.blood` (the table), `oauth.blood` and `account_flow.blood`. Never add a vendor's client ID.
Windows: a SQLite connection that stays open blocks every other one, so open stores as `sql.sqlite.Open(held_path(db_path(c)), ...), Brief(db_path(c))`
(`store_open.blood`). Do not assume `/tmp`, `sh`, `kill` or `/proc`; `platform.blood` has the helpers. `.github/workflows/apps.yml` builds, tests and packs for Windows and macOS.
`src/sound` and `desktop/src/sound` are the same files; a test compares them.
