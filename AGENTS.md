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
