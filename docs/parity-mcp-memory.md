# MCP, memory, skills, plugins and hooks: the original and this port

Read from Hermes Agent (`tools/mcp*`, `hermes_cli/mcp*`, `agent/memory*`, `tools/skill*`,
`agent/curator*`, `hermes_cli/plugin*`, `agent/shell_hooks`, its documentation) and from `src/`.
"yes" means that a user and a model see the same. "different" says how. "no" is followed by the reason.

## MCP client

| Feature | Here | |
|---|---|---|
| stdio, streamable HTTP, SSE; `url`, `command`, `args`, `env`, `cwd`, `headers`, `${VAR}` | yes | |
| Tool names, 64 character cap, schema repair, scan for planted text | yes | |
| `tools.include`, `exclude`, `resources`, `prompts`; the four resource and prompt helpers | yes | |
| `timeout`, `connect_timeout`, `enabled`, `trust`, `supports_parallel_tool_calls` | yes | |
| Trust question: once, this session, always | yes | |
| Breaker after three failures; errors of the tool itself counted for that tool only | yes | |
| `ssl_verify`, `client_cert`, `client_key` | yes | through the `curl` program: Blood's HTTP client has neither |
| `identity_header` | yes | |
| `tool_costs`, `spend_limit`, `cost_unit` | yes | |
| `keepalive_interval` | yes | 180 s for a remote server unless set, a local one only when set |
| `lazy`, `idle_timeout_seconds`, `max_lifetime_seconds`, `single_instance` | yes | |
| `mcp.discovery_concurrency` | yes | |
| DELETE of the session at the end | yes | |
| Parking after repeated failures (5 minutes, doubling to 1 hour), `Retry-After` | yes | |
| Resume of a broken event stream | yes | |
| Forms (`elicitation/create`) with `elicitation.timeout`; URL mode declined | yes | the original declines URL mode too |
| Sampling with limits, models, tools and its own model (`auxiliary.mcp`) | yes | |
| Roots, resource subscriptions | same | the original has neither: both refuse `roots/list` |
| Progress | different | the original ignores it; here it only keeps a call alive inside its time limit |
| Protocol `2026-07-28` without sessions (`protocol: auto`; `legacy` keeps to the older one) | yes | `server/discover`, the request metadata, `subscriptions/listen`, input requests; an older server is greeted with `initialize` |
| `events` of a server starting turns | yes | in the gateway, by asking the server or by webhook; each event once |
| Output limit with the rest in a file | yes | |
| OAuth: PKCE, registration, refresh, step-up | yes | |
| OAuth device flow, client metadata document (`oauth.client_metadata_url`) | yes | only the address the user gives: no document of Nous Research is named |
| Known malware check of `npx` and `uvx` packages before a start (OSV) | yes | |
| Containers of `docker run` servers end with their connection | yes | |
| `/reload mcp` with consent | yes | |
| Catalogue (`mcp catalog`, `install`, `picker`) | same | the original took it out; both say so |
| `mcp add`, `list`, `get`, `test`, `configure`, `login`, `logout`, `enable`, `disable`, `remove` | yes | |
| `mcp serve`: conversations, messages, events, attachments, channels, `messages_send`, `--tools`, `--tools-only` | yes | |

## Built-in memory

| Feature | Here | |
|---|---|---|
| `MEMORY.md`, `USER.md`, limits, header with usage, frozen block | yes | |
| `memory` tool with batches, all or nothing, `closest_entries`, a text that can never fit | yes | |
| Only the stores that are on are offered | yes | |
| An open chat hears what changed elsewhere | yes | |
| `write_approval`: staged, `/memory pending`, `approve`, `reject`, `approval`; asked at once in a terminal | yes | |
| Scan of what is stored | yes | |
| Separate memory for each profile | yes | |

## External memory providers

| Feature | Here | |
|---|---|---|
| Honcho, Mem0, Hindsight, OpenViking, Supermemory, RetainDB, ByteRover | different | written anew, without their Python SDKs: recall, sync, tools. Their Python plugins work too |
| Any provider as a Python plugin, with its whole life (`initialize`, `prefetch`, `sync_turn`, `on_*`, `shutdown`, `setup`) | yes | |
| Holographic with its vector algebra | yes | the same kind of vectors, made without numpy, so a file of the original is given new ones |
| RetainDB's file tools | yes | private files are refused |
| User, chat, thread and profile given to the provider | yes | |
| `on_memory_write`, recall not shown twice, the log says why there was none | yes | |
| `memory setup`, `status`, `off` | yes | |

## Background review and curator

| Feature | Here | |
|---|---|---|
| Review after a number of turns or steps, in its own process | yes | |
| Review after a sign: a failed tool that then worked, a file done again | yes | |
| `enabled`, `provider`, `model`, digest for another model, `extra_tools`, `max_input_tokens` | yes | |
| `memory_notifications: verbose` | yes | |
| A new turn stops the review | yes | it is ended and made due again |
| `defer` | no | waits for a model server that the original runs itself; there is none here |
| Curator: stale, archive, pin, adopt, restore, prune, purge, backup, rollback, consolidate | yes | |
| `min_idle_hours`, `prune_builtins`, ledger, `rollback ENTRY`, `lock`, `unlock`, `usage`, `run.json` | yes | |
| The list of merged, renamed and pruned skills in a run; cron jobs follow the new names | yes | |

## Skills

| Feature | Here | |
|---|---|---|
| Format, conditions, settings, environment, bundles, `/learn`, project skills | yes | |
| Sources: official, index, GitHub, taps, well-known, address, LobeHub, browse.sh | yes | |
| skills.sh, ClawHub | same | the original refuses both, with the same words |
| `skills.create_dir`, groups from `skills.sh.json` | yes | |
| Two skills of one name in a folder are never guessed; project skills are scanned | yes | |
| An open chat hears about new and removed skills | yes | |
| `skills.write_approval`: waiting changes with their differences, in `/skills`, over HTTP and in the desktop app | yes | |
| Scan, trust, revoked list, audit, update, snapshot, publish, repair | yes | |
| Skills of plugins (`plugin:skill`) | yes | |

## Plugins

| Feature | Here | |
|---|---|---|
| Python plugins (`register(ctx)` and `hermes_sdk`) | yes | in a python3 process beside this one, like `plugins.isolation: host` |
| Their tools, hooks, commands, memory, middleware, prompt sections, skills, `inject_message`, `ctx.llm`, idle tasks | yes | |
| Their chat platforms | yes | tried with unchanged copies of ntfy and LINE in full; BlueBubbles, Buzz, e-mail, Google Chat, Mattermost, Signal and Teams load. WhatsApp Cloud does not (it is built in here) |
| Their model providers, web search and page reading, pictures, videos, speech, transcription | yes | |
| Their context engines, `@prefix:` references, cloud browsers, secret sources | yes | |
| Their terminal backends | yes | `HostSandbox` and `ShellBackend`, as with `plugins.isolation: host`; not one that rewrites each command |
| Their approval transports, delegation backends, API server routes | yes | a route to another profile is refused: a subagent runs in the profile of its parent |
| Their themes, dashboard pages and the backends of these | yes | no WebSocket routes, no fonts from elsewhere |
| Typed middleware, providers and services of `hermes_sdk` | different | no `cron`, `sessions`, `models`, `media`, `oauth`, `http` and `policy` services |
| Their Telegram buttons, session RPCs, surfaces, translations, skill catalogues, sign-in backends, desktop control backends, page backends | no | `plugins show` names what was left out |
| Programs as tools, commands and hooks | yes | an addition of this port |
| Portable packages with MCP servers | yes | |
| `install`, `update`, `enable`, `disable`, `remove`, `list`, `show`, `validate`, `doctor` | yes | |
| Catalogue: `search`, `browse`, `info`, install by name at its pinned commit, `--ref`, pulled plugins | yes | |
| Scan at install and update; capabilities and consent | yes | |
| `check-updates`, `auto-update`, `update_url`, `trust-update-url`, `adopt`, `pack` | yes | |
| `plugins config` with `config_schema`, also in the desktop app; `plugins.mcp_tools` | yes | |

## Hooks

| Feature | Here | |
|---|---|---|
| Shell hooks: format, matcher, consent, timeouts, fail closed, answers, `async_rewake` | yes | |
| Events | yes | all but the next one |
| `on_room_member_activity` | no | belongs to the hosted group chat of Nous Research |
| `hooks.outbound` with signatures | yes | |
| Gateway hooks (`HOOK.yaml` with `handler.py`), with `reaction:added` and `reaction:removed` | yes | |
