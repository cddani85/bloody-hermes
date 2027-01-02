# What the desktop app asks of the server

Every RPC method, event, server request and REST route that Hermes Desktop uses, taken from `apps/desktop`, `apps/shared` and the
original's method table, and what `bhermes serve` does with each. "Uses" counts the places in the desktop app's own source that name it; 0 means
that only the original's contract has it. The status comes from calling each one on a running server:

- **yes**: does the work. Rare options of the original may be missing.
- **fixed answer**: answers in the right shape, always with the same empty or off state, so that the app's page loads.
- **no**: RPC error -32601 or 4010, or HTTP 404 or 501. The text names the missing part. The list of these parts is `missing_parts()` in `src/desk.blood`:
  take a line out there when its methods get an answer.

## Connection

- Start: `bhermes serve --host 127.0.0.1 --port 0` with the token in `HERMES_DASHBOARD_SESSION_TOKEN` (a value or `file:PATH`). The server prints
  `HERMES_BACKEND_READY port=N` and then `HERMES_DASHBOARD_READY port=N` on standard output. A taken port prints `BACKEND_PORT_IN_USE port=N` and exits with 75.
- REST: header `X-Hermes-Session-Token` or `Authorization: Bearer`. Open without it: `/api/health`, `/api/status` (no paths) and `POST /api/auth/launch`.
- WebSocket: `/api/ws?token=...` or `?ticket=...` from `POST /api/auth/ws-ticket`. Close codes: 4401 for a bad token, 4403 for a wrong Host or Origin.
- The task board has its own WebSocket for changes: `/api/plugins/kanban/events?since=N&board=SLUG`, with the same token or ticket.
- `profile` in a query, a body or the parameters of a call picks the profile it is for; without it, the one the server was started with.
- A body over 1 MB is read only when the request shows the token in a header.
- One JSON-RPC 2.0 message per text frame. The server speaks first: the event `gateway.ready`. It does not claim `session_authority`, so the app uses its
  older, simpler way of working with sessions. `bhermes serve --stdio` speaks the same over standard input and output, one message per line.
- `rest.call {method, path, body}` runs a REST route over the JSON-RPC connection and answers `{status, body}` (`{status, kind, base64}` for
  a body that is not JSON). It is ours, for the native desktop app in `desktop/`, which has no HTTP connection when it starts the server itself.
- Ours too, for the same app: `agents.board` gives the subagents of every open chat with those they started, their times and last words, and the
  commands that still run. `GET /api/skills/archived` and `POST /api/skills/restore {name}` are for skills that were put away.
- Skill changes that wait for a word: `GET /api/skills/pending` (each with its `diff`), `POST /api/skills/pending/ID/approve` and `/discard`, with `all` for every one.
- Settings of a plugin: `plugins.manage {action: "settings", name, values}`; the rows of `plugins.manage` have `settings_schema`. Pages and themes of plugins:
  `GET /api/dashboard/plugins`, `/themes`, `/dashboard-plugins/NAME/FILE`, and `/api/plugins/NAME/…` for the backend of a page.
  `POST /api/profiles/NAME/export {output}` writes an archive without keys on the server's machine, and `POST /api/profiles/import {archive, name}`
  takes one in from there (the original moves the file through the request): its hooks, allowed commands, plugins, MCP servers and routines come
  switched off, and the answer's `left_out` names them. `profiles.configure` also takes `display_name`, the rows of `plugins.manage` have `powers`
  and `requires_env`, and `/api/logs?file=mcp-stderr` is what the MCP servers wrote.
- A web page in the window (ours): `page.open {url, cwd}`, `page.frame {w, h, scale, after, said}` (waits up to 1.5 seconds for a newer picture; JPEG in `data`),
  `page.input {events}`, `page.go {action}`, `page.console`, `.tabs`, `.copy`, `.files` and `.close`. The server runs a Chromium for it, and the agent's
  `desktop_preview`, `drive_preview` and `annotate_preview` work on the same page. `page.plugin {name}` shows the page of an enabled plugin from a dashboard
  on a port of this computer, in a second Chromium that the agent's tools do not reach; the calls for it have `of: "plugin"`.
- The screen of the bot (ours): `display.frame {after}`, `display.input {events}` and `display.leave` give a native window what the original sends over `/api/display/ws`.
  Nobody can press a key there before `display.lease.acquire`, and the agent is refused the screen until `display.lease.release`.
- Local models: the routes of `/api/local-models/…` with the original's shapes. The engine is llama.cpp's own build, fetched from its releases and checked against a
  SHA-256 in the program; a model is checked against the one Hugging Face gives for it.
- `GET /api/desktop-plugins` (ours) lists the plugins for the window of Hermes's own app. They are ES modules for its web view and React, so each has `runs: false`.
- Events: `{"method":"event","params":{"type","session_id","payload","seq"}}`, numbered per session. `session.events.since` replays what a client missed.
- Questions to the user are requests from the server with ids `srq-...`, sent to clients that called `client.capabilities {server_requests: true}`. The first answer
  counts, then `request.cancel` closes the question for the others.

## RPC methods

157 yes, 7 fixed answers, 158 no. Of the 246 that the desktop app calls itself: 116 yes, 7 fixed, 123 no.

| Method | Uses | Status |
|---|---|---|
| session.resume | 35 | yes |
| prompt.submit | 25 | yes |
| session.info | 22 | no (only with `session_authority`, which this server does not claim) |
| session.create | 19 | yes |
| profiles.list | 17 | yes |
| projects.tree | 17 | yes |
| session.interrupt | 17 | yes |
| session.archive | 16 | yes |
| config.set | 14 | yes |
| projects.project_sessions | 14 | yes |
| plugins.manage | 12 | yes |
| approval.respond | 11 | yes |
| profiles.configure | 11 | yes |
| session.activate | 11 | yes |
| session.steer | 11 | yes |
| config.get | 9 | yes |
| session.redirect | 9 | yes |
| groups.capabilities | 8 | no (group chats) |
| model.options | 8 | yes |
| slash.exec | 8 | yes |
| clarify.lock | 7 | yes |
| free_tier.status | 7 | no (the free tier) |
| projects.list | 7 | yes |
| session.compress | 7 | yes |
| clarify.respond | 6 | no (only with `session_authority`, which this server does not claim) |
| complete.path | 6 | yes |
| file.attach | 6 | yes |
| ping | 6 | fixed answer |
| process.list | 6 | yes |
| prompt.receipt | 6 | no (only with `session_authority`, which this server does not claim) |
| session.active_list | 6 | yes |
| session.title | 6 | yes |
| session.usage | 6 | yes |
| cli.exec | 5 | yes |
| groups.create | 5 | no (group chats) |
| groups.disband | 5 | no (group chats) |
| groups.peer.register | 5 | no (group chats) |
| i18n.languages | 5 | fixed answer |
| image.attach_bytes | 5 | yes |
| pet.info | 5 | no (pets) |
| profiles.create | 5 | yes |
| profiles.set_asset | 5 | yes |
| prompt.cancel | 5 | yes |
| session.events.since | 5 | yes |
| subagent.list | 5 | yes |
| billing.state | 4 | no (billing) |
| clarify.activity | 4 | no (only with `session_authority`, which this server does not claim) |
| client.capabilities | 4 | yes |
| commands.catalog | 4 | yes |
| complete.slash | 4 | yes |
| connection.respond | 4 | no (connectors) |
| connectors.connect | 4 | no (connectors) |
| connectors.operation.wake | 4 | no (connectors) |
| display.status | 4 | yes |
| groups.attachment.download | 4 | no (group chats) |
| groups.state | 4 | no (group chats) |
| i18n.catalog | 4 | fixed answer |
| image.attach | 4 | yes |
| onboarding.state | 4 | fixed answer |
| pet.thumb | 4 | no (pets) |
| profiles.describe | 4 | yes |
| projects.create | 4 | yes |
| runtime.describe | 4 | no (only with `session_authority`, which this server does not claim) |
| session.list | 4 | yes |
| session.workspace.move | 4 | yes |
| subagent.roster | 4 | yes |
| approval.pending | 3 | yes |
| bot_relay.deliver | 3 | no (the bot relay) |
| client.activity | 3 | fixed answer |
| command.dispatch | 3 | yes |
| connectors.operation.status | 3 | no (connectors) |
| display.observe | 3 | yes |
| groups.approve | 3 | no (group chats) |
| groups.attachment.upload | 3 | no (group chats) |
| groups.discard | 3 | no (group chats) |
| groups.list | 3 | no (group chats) |
| groups.list_all | 3 | no (group chats) |
| groups.retry | 3 | no (group chats) |
| groups.send | 3 | no (group chats) |
| image.generate | 3 | yes |
| media.attach | 3 | no (sound and film as input of a model: the providers here take text and pictures) |
| onboarding.start | 3 | no |
| pet.gallery | 3 | no (pets) |
| pet.info.meta | 3 | no (pets) |
| profiles.get_asset | 3 | yes |
| projects.update | 3 | yes |
| prompt.replace_queued | 3 | no |
| prompt.resume_queue | 3 | no |
| prompt.steer_queued | 3 | no |
| reload.mcp | 3 | yes |
| session.branch | 3 | yes |
| session.branch_stored | 3 | yes |
| session.branch_whole | 3 | yes |
| session.cwd.set | 3 | yes |
| session.worktrees | 3 | no (only with `session_authority`, which this server does not claim) |
| setup.runtime_check | 3 | yes |
| subscription.resume | 3 | no (billing) |
| subscription.state | 3 | no (billing) |
| approval.received | 2 | yes |
| bot_delivery.list | 2 | no (the bot relay) |
| bot_relay.outbox.drain | 2 | no (the bot relay) |
| bot_relay.reply | 2 | no (the bot relay) |
| bot_relay.roster.sync | 2 | no (the bot relay) |
| client.hello | 2 | no (only with `session_authority`, which this server does not claim) |
| connection.sign_in | 2 | no (connectors) |
| cron.manage | 2 | yes |
| display.start | 2 | yes |
| display.thumbnail | 2 | yes |
| free_tier.ack_notice | 2 | no (the free tier) |
| free_tier.challenge_result | 2 | no (the free tier) |
| free_tier.provision | 2 | no (the free tier) |
| groups.context | 2 | no (group chats) |
| groups.log | 2 | no (group chats) |
| groups.peer.invite | 2 | no (group chats) |
| groups.peer.revoke | 2 | no (group chats) |
| groups.rename | 2 | no (group chats) |
| groups.stop | 2 | no (group chats) |
| groups.workspace.set | 2 | no (group chats) |
| hermes_mail.status | 2 | no (Hermes Mail) |
| inbox.list | 2 | yes |
| llm.oneshot | 2 | yes |
| mcp.servers.status | 2 | yes |
| pet.hatch | 2 | no (pets) |
| pet.remove | 2 | no (pets) |
| pet.rename | 2 | no (pets) |
| pet.select | 2 | no (pets) |
| preview.restart | 2 | yes (without `preview.restart.progress`) |
| process.stop | 2 | yes |
| projects.add_folder | 2 | yes |
| projects.delete | 2 | yes |
| projects.set_agents | 2 | yes |
| prompt.background | 2 | yes |
| prompt.btw | 2 | yes |
| prompt.recheck_detached_hold | 2 | no (only with `session_authority`, which this server does not claim) |
| prompt.resolve_unknown | 2 | no (only with `session_authority`, which this server does not claim) |
| prompt.send_queued_next | 2 | no |
| provider.auth.status | 2 | yes |
| reload.env | 2 | fixed answer |
| rollback.list | 2 | yes |
| session.close | 2 | yes |
| session.history | 2 | yes |
| session.save | 2 | yes |
| session.status | 2 | yes |
| setup.status | 2 | yes |
| shared_metrics.desktop_daily | 2 | no (shared metrics) |
| shared_metrics.status | 2 | no (shared metrics) |
| shared_metrics.update_run | 2 | no (shared metrics) |
| vault.list | 2 | yes |
| vault.preview.fill | 2 | yes (into the page in the panel Preview; logins only) |
| vault.sources | 2 | yes |
| vault.unlock | 2 | yes |
| wake.feed | 2 | no (the wake word) |
| wake.start | 2 | no (the wake word) |
| wake.status | 2 | no (the wake word) |
| wake.stop | 2 | no (the wake word) |
| agents.list | 1 | yes |
| billing.auto_reload | 1 | no (billing) |
| billing.charge | 1 | no (billing) |
| billing.charge_status | 1 | no (billing) |
| billing.keep_going_on_credits | 1 | no (billing) |
| billing.step_up | 1 | no (billing) |
| browser.manage | 1 | yes |
| connectors.accounts | 1 | no (connectors) |
| connectors.accounts.remove | 1 | no (connectors) |
| connectors.accounts.rename | 1 | no (connectors) |
| connectors.catalog | 1 | no (connectors) |
| connectors.list | 1 | no (connectors) |
| connectors.policy.get | 1 | no (connectors) |
| connectors.policy.set | 1 | no (connectors) |
| connectors.tools | 1 | no (connectors) |
| diagnostics.share_nous | 1 | no (Nous Research's own service) |
| display.install | 1 | yes, with `confirm: true` |
| display.lease.acquire | 1 | yes |
| display.lease.release | 1 | yes |
| display.switchSandboxImage | 1 | no (a screen inside a Docker or SSH sandbox) |
| free_tier.claim_nudge | 1 | no (the free tier) |
| gateway.capabilities | 1 | fixed answer |
| groups.continue | 1 | no (group chats) |
| groups.demote | 1 | no (group chats) |
| groups.members.update | 1 | no (group chats) |
| groups.peer.reachable | 1 | no (group chats) |
| groups.peer.seat | 1 | no (group chats) |
| groups.promote | 1 | no (group chats) |
| groups.replica_state | 1 | no (group chats) |
| groups.replicate | 1 | no (group chats) |
| handoff.fail | 1 | no (hand-off) |
| handoff.request | 1 | no (hand-off) |
| handoff.state | 1 | no (hand-off) |
| hermes_mail.control | 1 | no (Hermes Mail) |
| image.detach | 1 | yes |
| inbox.read | 1 | yes |
| machine.facts | 1 | yes |
| mcp.servers.list | 1 | yes |
| mcp.servers.oauth.callback | 1 | yes |
| mcp.servers.oauth.start | 1 | yes |
| mcp.servers.set_api_key | 1 | yes |
| mcp.servers.test | 1 | yes |
| media.attach_bytes | 1 | no (sound and film as input of a model: the providers here take text and pictures) |
| message.react | 1 | yes |
| onboarding.set_run | 1 | no |
| onboarding.skip | 1 | no |
| pdf.attach | 1 | yes (with poppler's `pdftoppm`) |
| pet.cancel | 1 | no (pets) |
| pet.disable | 1 | no (pets) |
| pet.export | 1 | no (pets) |
| pet.generate | 1 | no (pets) |
| pet.generate.status | 1 | no (pets) |
| pet.scale | 1 | no (pets) |
| plugins.catalog.lookup | 1 | yes |
| process.kill | 1 | yes |
| projects.discover_repos | 1 | yes |
| projects.record_repos | 1 | yes |
| projects.set_active | 1 | yes |
| prompt.history.add | 1 | no (only with `session_authority`, which this server does not claim) |
| prompt.history.list | 1 | no (only with `session_authority`, which this server does not claim) |
| provider.auth.refresh | 1 | yes |
| rollback.diff | 1 | yes |
| rollback.file_history | 1 | yes |
| rollback.file_restore | 1 | yes |
| rollback.restore | 1 | yes |
| session.context_breakdown | 1 | yes |
| session.control | 1 | yes |
| session.control.read | 1 | yes |
| session.detach | 1 | yes |
| session.export | 1 | no (only with `session_authority`, which this server does not claim) |
| session.mutate | 1 | no (only with `session_authority`, which this server does not claim) |
| session.stats | 1 | no (only with `session_authority`, which this server does not claim) |
| shared_metrics.desktop_connections | 1 | no (shared metrics) |
| shared_metrics.desktop_dislike | 1 | no (shared metrics) |
| shared_metrics.desktop_feature_use | 1 | no (shared metrics) |
| shared_metrics.desktop_friction | 1 | no (shared metrics) |
| shared_metrics.desktop_long_frames | 1 | no (shared metrics) |
| shared_metrics.desktop_onboarding | 1 | no (shared metrics) |
| shared_metrics.set | 1 | no (shared metrics) |
| shared_metrics.slash_command | 1 | no (shared metrics) |
| shared_metrics.startup_latency | 1 | no (shared metrics) |
| subagent.tail | 1 | yes |
| subscription.change | 1 | no (billing) |
| subscription.preview | 1 | no (billing) |
| vault.add | 1 | yes |
| vault.lock | 1 | yes |
| vault.remove | 1 | yes |
| vault.source.set | 1 | yes |
| vault.update | 1 | yes |
| wake.pause | 1 | no (the wake word) |
| wake.resume | 1 | no (the wake word) |
| a2a.forward | 0 | no |
| approval.save_rule | 0 | no |
| bot_relay.cancel | 0 | no (the bot relay) |
| bot_relay.settle | 0 | no (the bot relay) |
| clipboard.paste | 0 | no |
| command.observe | 0 | no (only with `session_authority`, which this server does not claim) |
| command.resolve | 0 | yes |
| config.show | 0 | yes |
| cron.cancel | 0 | no (only with `session_authority`, which this server does not claim) |
| cron.recover | 0 | no (only with `session_authority`, which this server does not claim) |
| cron.status | 0 | no (only with `session_authority`, which this server does not claim) |
| cron.submit | 0 | no (only with `session_authority`, which this server does not claim) |
| delegation.pause | 0 | yes |
| delegation.status | 0 | yes |
| display.stop | 0 | yes |
| image.render | 0 | no |
| input.detect_drop | 0 | no |
| insights.get | 0 | yes |
| kanban.run | 0 | no (only with `session_authority`, which this server does not claim) |
| learning.delete | 0 | yes |
| learning.detail | 0 | yes |
| learning.edit | 0 | yes |
| learning.frames | 0 | no (the app draws the graph itself) |
| mcp.catalog | 0 | yes |
| mcp.servers.add | 0 | yes |
| mcp.servers.oauth.cancel | 0 | yes |
| mcp.servers.oauth.poll | 0 | yes |
| mcp.servers.remove | 0 | yes |
| model.disconnect | 0 | yes |
| model.save_key | 0 | yes |
| paste.collapse | 0 | no |
| pet.cells | 0 | no (pets) |
| plugins.list | 0 | yes |
| project.facts | 0 | no |
| projects.archive | 0 | yes |
| projects.for_cwd | 0 | yes |
| projects.get | 0 | yes |
| projects.remove_folder | 0 | yes |
| projects.set_primary | 0 | yes |
| request.answer | 0 | yes |
| rollback.session_diff | 0 | yes |
| session.account_usage | 0 | no (only with `session_authority`, which this server does not claim) |
| session.automation | 0 | no (only with `session_authority`, which this server does not claim) |
| session.delete | 0 | yes |
| session.events.stats | 0 | no |
| session.foreign.import | 0 | yes |
| session.foreign.list | 0 | yes |
| session.foreign.preview | 0 | yes |
| session.most_recent | 0 | yes |
| session.prune | 0 | no (only with `session_authority`, which this server does not claim) |
| session.set_hidden | 0 | yes |
| session.transcript | 0 | no |
| session.undo | 0 | yes |
| shell.exec | 0 | no (only with `session_authority`, which this server does not claim) |
| skills.manage | 0 | yes |
| skills.reload | 0 | yes |
| spawn_tree.list | 0 | no |
| spawn_tree.load | 0 | no |
| spawn_tree.save | 0 | no |
| subagent.interrupt | 0 | yes |
| subagent.steer | 0 | yes |
| subscription.upgrade | 0 | no (billing) |
| system.battery | 0 | no |
| terminal.resize | 0 | yes |
| tools.configure | 0 | yes |
| tools.list | 0 | yes |
| tools.show | 0 | yes |
| toolsets.list | 0 | yes |
| usage.bars | 0 | yes |
| verification.status | 0 | no |
| voice.record | 0 | no (the microphone of the server) |
| voice.toggle | 0 | no (the microphone of the server) |
| voice.tts | 0 | no (the microphone of the server) |
| worker.adopt | 0 | no (only with `session_authority`, which this server does not claim) |
| worker.persist | 0 | no (only with `session_authority`, which this server does not claim) |
| worker.register | 0 | no (only with `session_authority`, which this server does not claim) |

## Events

"yes" means that this server sends it.

| Event | Uses | Status |
|---|---|---|
| error | 330 | yes |
| gateway.ready | 22 | yes |
| message.complete | 22 | yes |
| session.info | 22 | yes |
| notice | 16 | no |
| message.start | 14 | yes |
| sessions.changed | 12 | yes |
| tool.complete | 10 | yes |
| tool.start | 10 | yes |
| request.cancel | 8 | yes |
| session.reclaimed | 8 | no |
| message.interim | 7 | no |
| session.title | 6 | yes |
| session.usage | 6 | yes |
| connection.request | 5 | no |
| setup.ready | 5 | no |
| display.lease | 4 | yes |
| display.status | 4 | yes |
| message.delta | 4 | yes |
| pet.changed | 4 | no |
| skin.changed | 4 | yes |
| subagent.complete | 4 | yes |
| agent.terminal.output | 3 | no |
| cron.changed | 3 | yes |
| inbox.changed | own | yes, when something was marked as read |
| notification.clear | 3 | no |
| notification.show | 3 | no |
| onboarding.ended | 3 | no |
| projects.changed | 3 | yes |
| provider.auth.changed | 3 | yes |
| reasoning.available | 3 | no |
| reasoning.delta | 3 | yes |
| reasoning.started | 3 | no |
| review.summary | 3 | no |
| status.update | 3 | yes |
| subagent.spawn_requested | 3 | no |
| subagent.start | 3 | yes |
| thinking.delta | 3 | no |
| tool.generating | 3 | no |
| tool.progress | 3 | no |
| turn.finishing | 3 | no |
| connection.update | 2 | no |
| free_tier.challenge | 2 | no |
| message.reaction | 2 | yes |
| moa.aggregating | 2 | no |
| moa.phase | 2 | no |
| moa.progress | 2 | no |
| moa.reference | 2 | no |
| plugin.card | 2 | no |
| plugins.changed | 2 | no |
| preview.open | 2 | yes |
| reaction | 2 | no |
| subagent.progress | 2 | no |
| subagent.thinking | 2 | no |
| terminal.close | 2 | yes |
| approval.cancelled | 1 | no |
| background.complete | 1 | yes |
| billing.step_up.verification | 1 | no |
| bot_relay.outbox.pending | 1 | no |
| browser.progress | 1 | no |
| btw.complete | 1 | yes |
| display.install.done | 1 | yes |
| display.install.log | 1 | yes |
| groups.changed | 1 | no |
| model_catalog.changed | 1 | no |
| pairing.changed | 1 | no |
| pane.reveal | 1 | no |
| pet.generate.progress | 1 | no |
| pet.hatch.progress | 1 | no |
| platforms.changed | 1 | no |
| preview.close | 1 | yes |
| preview.restart.complete | 1 | yes |
| preview.restart.progress | 1 | no |
| prompt.suggestion | 1 | no |
| session.control.update | 1 | yes |
| subagent.tool | 1 | no |
| tip.show | 1 | no |
| todo.updated | 1 | yes |
| wake.detected | 1 | no |
| agent.print | 0 | no |
| session.resume_progress | 0 | no |
| skills.changed | 0 | no |
| tool.output_risk | 0 | no |
| voice.interrupted | 0 | no |
| voice.partial | 0 | no |
| voice.status | 0 | no |
| voice.transcript | 0 | no |

## Requests from the server

| Request | Uses | Status |
|---|---|---|
| approval | 26 | yes |
| clarify | 17 | yes |
| secret | 9 | no |
| tour | 7 | no |
| sudo | 5 | no |
| device.exec | 4 | no |
| device.authorize | 3 | no |
| plugin.request | 3 | no |
| preview.act | 3 | no (the page is driven on the server: `page.*`) |
| setup_beat | 3 | no |
| theme.pick | 3 | no |
| display.install.sudo | 2 | yes |
| vault.code | 2 | no (asked as a secret in the chat) |
| vault.save_login | 2 | no (asked as an approval in the chat) |
| vault.unlock_prompt | 2 | no (asked as a secret in the chat) |
| device.cancel | 1 | no |
| device.release | 1 | no |
| preview.read | 1 | no (the same) |
| preview.tab | 1 | no (the same) |
| terminal.read | 1 | no |
| theme.apply | 1 | no |
| window.read | 1 | no |

## REST routes

172 yes, 9 fixed answers, 63 no. Of the 244 that the desktop app calls itself: 172 yes, 9 fixed, 63 no.

Ours alone, for a ChatGPT plan without a client ID: the card of `openai-codex` in `/api/providers/oauth` has `cli_login` (the server can have Codex sign in), `cli_missing` (Codex is not installed), `sign_in_label` (the text of the button) and the state of Codex in `subtitle`. Its `start` answers `flow: "cli_login"` with `cli_message`, what the person is told, and runs `bhermes auth codex`. While that waits, `poll` names the sign-in page that Codex opened in `page_url`.

| Route | Uses | Status |
|---|---|---|
| /api/status | 39 | yes |
| /api/profiles | 30 | yes |
| /api/ws | 25 | yes |
| /api/profiles/sessions | 24 | yes |
| /api/sessions | 14 | yes |
| /api/config | 12 | yes |
| /api/audio/speak-stream | 11 | no (voice) |
| /api/cron/jobs | 11 | yes |
| /api/profiles/sessions/sidebar | 11 | yes |
| /api/audio/transcribe-stream | 9 | no (voice) |
| /api/fs/stat | 7 | yes |
| /api/plugins/{} | 7 | yes (the backend of the plugin) |
| /api/fs/download | 6 | yes |
| /auth/native/refresh | 6 | no (sign-in) |
| /api/chat/image-upload | 5 | yes |
| /api/cloud/machines | 5 | no (the cloud) |
| /api/cron/jobs/{} | 5 | yes |
| /api/health | 5 | yes |
| /api/host-terminal | 5 | no (the app of this program uses `terminal.*`) |
| /api/profiles/{} | 5 | yes |
| /api/ui-preferences | 5 | yes |
| /api/chat/media-upload | 4 | yes |
| /api/fs/read-data-url | 4 | yes |
| /api/gateway-connections | 4 | fixed answer |
| /api/ops/backup | 4 | yes |
| /api/ops/transfer/profiles | 4 | no (maintenance actions) |
| /api/profiles/{}/export/download | 4 | no |
| /api/sessions/{} | 4 | yes |
| /api/webapp/socket-ticket | 4 | no (the hosted web app) |
| /auth/native/token | 4 | no (sign-in) |
| /api/auth/providers | 3 | fixed answer |
| /api/config/defaults | 3 | yes |
| /api/display/ws | 3 | yes (ours also gives its pictures with `display.frame`) |
| /api/env | 3 | yes |
| /api/fs/rename | 3 | yes |
| /api/fs/{} | 3 | yes |
| /api/learning/node | 3 | yes |
| /api/messaging/platforms | 3 | yes |
| /api/model/options | 3 | yes |
| /api/ops/backup/download | 3 | no (maintenance actions) |
| /api/ops/import | 3 | yes |
| /api/ops/transfer/profiles/status | 3 | no (maintenance actions) |
| /api/ops/transfer/restore | 3 | no (maintenance actions) |
| /api/profiles/active | 3 | yes |
| /api/profiles/projects/tree | 3 | yes |
| /api/relay/{} | 3 | no (the relay) |
| /api/sessions/{}/messages | 3 | yes |
| /api/webhooks | 3 | yes |
| /auth/callback | 3 | no (sign-in) |
| /api/actions/{}/status | 2 | yes |
| /api/audio/transcribe | 2 | yes |
| /api/audio/voice-config | 2 | yes |
| /api/audio/voice-live/session | 2 | no (voice) |
| /api/chat/workspaces | 2 | no |
| /api/cloud/machines/refresh | 2 | no (the cloud) |
| /api/cron/delivery-targets | 2 | yes |
| /api/fs/default-cwd | 2 | yes |
| /api/git/{} | 2 | yes |
| /api/hermes/update | 2 | yes |
| /api/hermes/update/check | 2 | yes |
| /api/logs | 2 | yes |
| /api/mcp/servers | 2 | yes |
| /api/mcp/servers/{}/auth | 2 | yes |
| /api/mcp/servers/{}/enabled | 2 | yes |
| /api/memory/providers/{}/config | 2 | yes |
| /api/messaging/telegram/onboarding/{} | 2 | yes (needs a server of one's own in TELEGRAM_ONBOARDING_URL) |
| /api/model/auxiliary | 2 | yes |
| /api/model/moa | 2 | yes |
| /api/model/set | 2 | yes |
| /api/ops/backup/chunk | 2 | no (maintenance actions) |
| /api/ops/transfer/chunk | 2 | no (maintenance actions) |
| /api/ops/transfer/pack | 2 | no (maintenance actions) |
| /api/ops/transfer/pack/discard | 2 | no (maintenance actions) |
| /api/ops/transfer/profiles/undo | 2 | no (maintenance actions) |
| /api/profiles/import | 2 | yes |
| /api/profiles/sessions/pull-requests | 2 | yes |
| /api/profiles/{}/soul | 2 | yes |
| /api/providers/custom-endpoints | 2 | yes |
| /api/providers/oauth | 2 | yes |
| /api/sessions/search | 2 | yes |
| /api/skills | 2 | yes |
| /api/skills/hub/sources | 2 | yes |
| /api/tools/toolsets/{}/post-setup | 2 | yes |
| /auth/native/authorize | 2 | no (sign-in) |
| /api/actions/hermes-update/status | 1 | yes |
| /api/agents | 1 | no |
| /api/analytics/usage | 1 | yes |
| /api/audio/elevenlabs/voices | 1 | yes |
| /api/audio/speak | 1 | yes |
| /api/audio/speech-check | 1 | no (voice) |
| /api/audio/stt-lease | 1 | fixed answer |
| /api/audio/tts-lease | 1 | fixed answer |
| /api/audio/voice-live/release | 1 | no (voice) |
| /api/audio/voice-live/status | 1 | no (voice) |
| /api/auth/me | 1 | fixed answer |
| /api/chat/file-upload | 1 | yes |
| /api/cloud/agents | 1 | no (the cloud) |
| /api/cloud/agents/{}/connect | 1 | no (the cloud) |
| /api/cloud/agents/{}/start | 1 | no (the cloud) |
| /api/cloud/agents/{}/token | 1 | no (the cloud) |
| /api/config/issues | 1 | fixed answer |
| /api/config/schema | 1 | yes |
| /api/cron/blueprints | 1 | yes |
| /api/cron/blueprints/instantiate | 1 | yes |
| /api/cron/jobs/{}/cancel | 1 | yes |
| /api/cron/jobs/{}/pause | 1 | yes |
| /api/cron/jobs/{}/resume | 1 | yes |
| /api/cron/jobs/{}/runs | 1 | yes |
| /api/cron/jobs/{}/trigger | 1 | yes |
| /api/curator | 1 | yes |
| /api/curator/paused | 1 | yes |
| /api/curator/run | 1 | yes |
| /api/delegation/backend | 1 | no (delegation backends) |
| /api/delegation/backends/model_map | 1 | no (delegation backends) |
| /api/delegation/backends/profile_routes | 1 | no (delegation backends) |
| /api/delegation/routing | 1 | no (delegation backends) |
| /api/desktop-plugins/adopt | 1 | no (code for the web view of Hermes's own app) |
| /api/desktop-plugins/reconcile | 1 | no (code for the web view of Hermes's own app) |
| /api/desktop-plugins/root | 1 | yes |
| /api/desktop-plugins/{} | 1 | yes (the text of a plugin; nothing here runs it) |
| /api/env/reveal | 1 | yes |
| /api/files/mkdir | 1 | yes |
| /api/files/stream | 1 | yes |
| /api/files/ticket | 1 | yes |
| /api/fs/export-report | 1 | yes |
| /api/fs/write-text | 1 | yes |
| /api/gateway-connections/{}/oauth | 1 | no (the messaging gateway) |
| /api/gateway/restart | 1 | yes |
| /api/git/file-diff | 1 | yes |
| /api/git/github-pr | 1 | yes |
| /api/hermes/update/active-work | 1 | no (updates from the app) |
| /api/hermes/update/cancel | 1 | no (updates from the app) |
| /api/hermes/update/channel | 1 | no (updates from the app) |
| /api/learning/graph | 1 | yes |
| /api/linear/issue | 1 | yes |
| /api/local-models/activate | 1 | yes |
| /api/local-models/catalog | 1 | yes |
| /api/local-models/download | 1 | yes |
| /api/local-models/download-browsed | 1 | yes |
| /api/local-models/download/pause | 1 | yes |
| /api/local-models/download/resume | 1 | yes |
| /api/local-models/eject | 1 | yes |
| /api/local-models/hardware | 1 | yes |
| /api/local-models/jobs | 1 | yes |
| /api/local-models/jobs/{} | 1 | yes |
| /api/local-models/models/{} | 1 | yes |
| /api/local-models/quickstart | 1 | yes |
| /api/local-models/runtime/install | 1 | yes |
| /api/local-models/search | 1 | yes |
| /api/local-models/search/files | 1 | yes |
| /api/local-models/server | 1 | yes |
| /api/local-models/sideload | 1 | yes |
| /api/local-models/status | 1 | yes |
| /api/mcp/oauth/flows/{} | 1 | yes |
| /api/mcp/servers/{} | 1 | yes |
| /api/mcp/servers/{}/sign-out | 1 | yes |
| /api/mcp/servers/{}/test | 1 | yes |
| /api/mcp/servers/{}/tools | 1 | yes |
| /api/media | 1 | yes |
| /api/media/proxy | 1 | yes |
| /api/memory | 1 | yes |
| /api/memory/pending | 1 | yes |
| /api/memory/pending/{}/approve | 1 | yes |
| /api/memory/pending/{}/discard | 1 | yes |
| /api/memory/providers/{}/oauth/start | 1 | no (no memory provider of the original has a sign-in either) |
| /api/memory/providers/{}/oauth/status | 1 | no (no memory provider of the original has a sign-in either) |
| /api/memory/reset | 1 | yes |
| /api/messaging/catalog/{}/install | 1 | no (signing in to a chat platform from the app) |
| /api/messaging/platforms/{} | 1 | yes |
| /api/messaging/platforms/{}/test | 1 | yes |
| /api/messaging/relay | 1 | no (signing in to a chat platform from the app) |
| /api/messaging/relay/link/{} | 1 | no (signing in to a chat platform from the app) |
| /api/messaging/relay/{}/accounts/{} | 1 | no (signing in to a chat platform from the app) |
| /api/messaging/relay/{}/link | 1 | no (signing in to a chat platform from the app) |
| /api/messaging/telegram/onboarding/start | 1 | yes (needs a server of one's own in TELEGRAM_ONBOARDING_URL) |
| /api/messaging/telegram/onboarding/{}/apply | 1 | yes (needs a server of one's own in TELEGRAM_ONBOARDING_URL) |
| /api/model/info | 1 | yes |
| /api/model/recommended-default | 1 | fixed answer |
| /api/ops/debug-share | 1 | no (it puts logs on a public paste site) |
| /api/ops/doctor | 1 | yes |
| /api/ops/security-audit | 1 | yes |
| /api/pairing | 1 | yes |
| /api/pairing/approve | 1 | yes |
| /api/pairing/revoke | 1 | yes |
| /api/plugins/kanban | 1 | no (plugins) |
| /api/plugins/kanban/board | 1 | yes |
| /api/plugins/{}/status | 1 | yes (the backend of the plugin) |
| /api/portal | 1 | no (the portal) |
| /api/profiles/sessions/locate | 1 | yes |
| /api/profiles/{}/setup-command | 1 | yes |
| /api/providers/custom-endpoints/validate | 1 | yes |
| /api/providers/custom-endpoints/{} | 1 | yes |
| /api/providers/custom-endpoints/{}/activate | 1 | yes |
| /api/providers/oauth/nous/handoff | 1 | fixed answer |
| /api/providers/oauth/sessions/{} | 1 | yes |
| /api/providers/oauth/{} | 1 | yes |
| /api/providers/oauth/{}/accounts | 1 | yes |
| /api/providers/oauth/{}/accounts/{} | 1 | yes |
| /api/providers/oauth/{}/poll/{} | 1 | yes |
| /api/providers/oauth/{}/start | 1 | yes |
| /api/providers/oauth/{}/submit | 1 | yes |
| /api/providers/validate | 1 | yes |
| /api/sessions/owner-backfill | 1 | fixed answer |
| /api/sessions/{}/library-items | 1 | no (a cache: the app reads the messages) |
| /api/sessions/{}/messages/around | 1 | yes |
| /api/sessions/{}/messages/{} | 1 | yes |
| /api/sessions/{}/mutation-snapshot | 1 | yes |
| /api/sessions/{}/timeline | 1 | yes |
| /api/skills/content | 1 | yes |
| /api/skills/hub/install | 1 | yes |
| /api/skills/hub/official | 1 | yes |
| /api/skills/hub/preview | 1 | yes |
| /api/skills/hub/scan | 1 | yes |
| /api/skills/hub/search | 1 | yes |
| /api/skills/hub/uninstall | 1 | yes |
| /api/skills/hub/update | 1 | yes |
| /api/skills/hub/update-one | 1 | yes |
| /api/skills/hub/updates | 1 | yes |
| /api/skills/hub/{} | 1 | no (the beginning of other routes, not one of its own) |
| /api/skills/lock | 1 | yes |
| /api/skills/toggle | 1 | yes |
| /api/tools | 1 | no (the beginning of other routes, not one of its own) |
| /api/tools/browser/real-profile | 1 | no (the browser never uses a copy of the user's own browser profile) |
| /api/tools/computer-use/permissions/grant | 1 | yes |
| /api/tools/computer-use/status | 1 | yes |
| /api/tools/terminal/backend | 1 | yes |
| /api/tools/terminal/backends | 1 | yes |
| /api/tools/toolsets | 1 | yes |
| /api/tools/toolsets/{} | 1 | yes |
| /api/tools/toolsets/{}/config | 1 | yes |
| /api/tools/toolsets/{}/model | 1 | yes |
| /api/tools/toolsets/{}/models | 1 | yes |
| /api/tools/toolsets/{}/provider | 1 | yes |
| /api/webapp-access/restart | 1 | no (the hosted web app) |
| /api/webapp-access/start | 1 | no (the hosted web app) |
| /api/webapp-access/status | 1 | no (the hosted web app) |
| /api/webapp-access/stop | 1 | no (the hosted web app) |
| /api/webapp/experiments/evaluate | 1 | no (the hosted web app) |
| /api/webapp/window-ticket | 1 | no (the hosted web app) |
| /api/webhooks/enable | 1 | yes |
| /api/webhooks/{} | 1 | yes |
| /api/webhooks/{}/enabled | 1 | yes |
| /auth/login | 1 | no (sign-in) |
| /auth/logout | 1 | no (sign-in) |
