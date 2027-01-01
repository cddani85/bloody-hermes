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
| `keepalive_interval` | different | only when set |
| `lazy`, `idle_timeout_seconds`, `max_lifetime_seconds`, `single_instance` | yes | |
| `mcp.discovery_concurrency` | yes | |
| DELETE of the session at the end | yes | |
| Parking after repeated failures (5 minutes, doubling to 1 hour), `Retry-After` | yes | |
| Resume of a broken event stream | yes | |
| Forms (`elicitation/create`) with `elicitation.timeout`; URL mode declined | yes | the original declines URL mode too |
| Sampling with limits, models, tools and its own model (`auxiliary.mcp`) | yes | |
| Roots, resource subscriptions | same | the original has neither: both refuse `roots/list` |
| Progress | different | the original ignores it; here it only keeps a call alive inside its time limit |
| Protocol `2026-07-28` without sessions (`protocol: auto`) | no | the format lives in the Python SDK, not in the original. Every server is greeted with `initialize` |
| `events` of a server starting turns | no | an experimental draft that needs the protocol above and the webhook receiver of the gateway |
| Output limit with the rest in a file | yes | |
| OAuth: PKCE, registration, refresh, step-up | yes | |
| OAuth device flow, client metadata document | no | belongs to the shared sign-in engine |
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
| A new turn stops the review | no | it is a process of its own and ends by itself |
| `defer` | no | waits for a model server that the original runs itself; there is none here |
| Curator: stale, archive, pin, adopt, restore, prune, purge, backup, rollback, consolidate | yes | |
| `min_idle_hours`, `prune_builtins`, ledger, `rollback ENTRY`, `lock`, `unlock`, `usage`, `run.json` | yes | |
| The list of renamed skills in a run | no | small: the report names removed and added ones |

## Skills

| Feature | Here | |
|---|---|---|
| Format, conditions, settings, environment, bundles, `/learn`, project skills | yes | |
| Sources: official, index, GitHub, taps, well-known, address, LobeHub, browse.sh | yes | |
| skills.sh, ClawHub | same | the original refuses both, with the same words |
| `skills.create_dir`, groups from `skills.sh.json` | yes | |
| Two skills of one name in a folder are never guessed; project skills are scanned | yes | |
| An open chat hears about new and removed skills | no | a new chat does; not built |
| Scan, trust, revoked list, audit, update, snapshot, publish, repair | yes | |
| Skills of plugins (`plugin:skill`) | yes | |

## Plugins

| Feature | Here | |
|---|---|---|
| Python plugins (`register(ctx)` and `hermes_sdk`) | yes | in a python3 process beside this one, like `plugins.isolation: host` |
| Their tools, hooks, commands, memory, middleware, prompt sections, skills, `inject_message`, `ctx.llm`, idle tasks | yes | |
| Their chat platforms, model providers, web search, picture and video backends, themes, dashboard pages | no | they subclass Python classes of the original's gateway and agent, which are not here |
| Programs as tools, commands and hooks | yes | an addition of this port |
| Portable packages with MCP servers | yes | |
| `install`, `update`, `enable`, `disable`, `remove`, `list`, `show`, `validate`, `doctor` | yes | |
| Catalogue: `search`, `browse`, `info`, install by name at its pinned commit, `--ref`, pulled plugins | yes | |
| Scan at install and update; capabilities and consent | yes | |
| `check-updates`, `auto-update`, `update_url`, `trust-update-url`, `adopt`, `pack` | yes | |
| `plugins config`, `plugins.mcp_tools` | no | `bhermes config set plugins.entries.NAME...` does the first |

## Hooks

| Feature | Here | |
|---|---|---|
| Shell hooks: format, matcher, consent, timeouts, fail closed, answers, `async_rewake` | yes | |
| Events | different | all but seven, below |
| `on_steer_drained`, `llm_http_response`, `transform_api_error_classification`, `on_session_prompt`, `on_session_prompt_settled`, `on_room_member_activity`, `gateway_platform_event` | no | they describe inner parts that are built differently or are absent here |
| `hooks.outbound` with signatures | yes | |
| Gateway hooks (`HOOK.yaml` with `handler.py`) | yes | without `reaction:*`, which the chat adapters would have to report |
