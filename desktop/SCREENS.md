# The screens of Hermes Desktop

Taken from the routes, overlays, dialogs and bundled plugins of `apps/desktop` (Hermes Agent, MIT, Nous Research). "File" is under `desktop/src/`.
A call marked with * has no answer from `bhermes serve` yet: see `docs/desktop-protocol.md`. Connect it there in a small edit, or say on the page what is missing.

## Built

| Original | File | What it does | Calls |
|---|---|---|---|
| Chat `/`, `/:session` | `chat/` | Transcript, streaming, thinking, tools, diffs, subagents, queue, steer, edit, retry, branch | `session.create` `.resume` `.interrupt` `.steer` `.redirect` `.branch_stored` `.events.since`, `prompt.submit`, `subagent.tail` `.interrupt` |
| Waiting messages (the queue) | `chat/beside` | Put on hold with the stop of a turn; go on, send one now, steer with it, edit, remove. Arrow up brings back earlier messages | `prompt.resume_queue` `.send_queued_next` `.steer_queued` `.replace_queued` `.cancel` `.history.list` `.add` |
| A chat to a messenger, to a file, and its subagents (dialogs) | `chat/beside` | Go on in Telegram and others (`/handoff`), save as Markdown, HTML or JSON (`/save`), what the subagents of a finished chat did, with their messages | `handoff.request` `.state`, `session.export`, `session.subagents` (our own) |
| Composer menus | `chat/composer` `complete` `attach` | Model, effort, speed (Fast and Ultrafast, only where the model has them), approval mode, folder, `/` and `@` completion, pictures and files | `model.options`, `config.set` `.get`, `complete.slash` `.path`, `image.attach_bytes`, `file.attach`, `slash.exec` |
| Approval, question, secret | `chat/asks` | Once, session, always, deny; choices and several answers; hidden text | requests `srq-…` of the server |
| Sidebar | `shell/sidebar` | Sessions by date, project, profile or status; search, pin, archive, rename, delete | `/api/profiles/sessions`, `/api/sessions/search`, `/api/sessions/ID`, `sessions.changed` |
| Command palette, session picker and switcher | `shell/palette` `keys` | Screens, commands and sessions by name; Ctrl+Tab goes through the open chats | the same |
| Keyboard shortcuts | `screens/keys` | Every key, with search. Each can be changed, cleared and set back; fixed keys are listed | none |
| Connection: gateway settings, connecting, boot failure | `screens/connect`, `shell/frame` | Own server or an address, what went wrong, try again | `gateway.ready` |
| Design system | `screens/gallery` | Every widget | none |
| Library and Artifacts | `screens/library` | Pictures, files and links of the 30 newest chats; kind, time, search, preview, open the chat. No collections, no comparing of pictures | `/api/sessions/ID/messages`, `/api/fs/read-data-url` |
| Import sessions | `screens/import` | Chats of Claude Code and Codex on the server's computer: list, preview, bring in | `session.foreign.list` `.preview` `.import` |
| Files (panel) | `screens/files` | Tree, filter, open, rename, new, delete (a file or an empty folder), put into the message | `/api/fs/…`, `/api/files…` |
| Review (panel) | `screens/review` | Changes by scope, diffs, stage, revert, commit with a suggested message, push, pull request, branches | `/api/git/…`, `llm.oneshot` |
| File history and checkpoints (dialogs) | `screens/versions` | Earlier states, compare, restore | `rollback.…` |
| Terminal (panel) | `screens/terminal` | Shells in tabs on `ui.terminal`; taken up again after a break; find, copy, paste, quote in the message | `terminal.…` |
| Preview (panel) | `screens/preview` | Text, Markdown, pictures, editing | `/api/fs/…` |
| Web page in the preview | `screens/webpage` `widgets/glass` | The live picture of a Chromium that the server runs, because the toolkit has no web view: click, type, scroll, tabs, console, questions of the page, saved logins, restart of the dev server, open in the browser. The agent works on the same page. Not there: choosing a file to upload, the shape of the pointer | `page.…` (our own), `preview.restart`, `vault.preview.fill` |
| Bot's screen (panel) | `screens/botscreen` | Linux servers: install, watch, take over, hand back, stop. Nothing is shown or pressed before the user asks | `display.…` |
| Cards under an answer; `#12` in the sidebar | `chat/cards` | A pull request on GitHub, an issue in Linear, a picture of fal.ai; the pull request a chat opened | `/api/git/github-pr`, `/api/linear/issue`, `/api/media/proxy`, `/api/profiles/sessions/pull-requests` |
| Find in this chat | `screens/finder` | Every match in the chat, next and previous | none |
| Goal, loop and heartbeat | `chat/goal` | Strip over the field, details, criteria, edit, pause, stop; background tasks; what fills the context | `session.control…`, `process.…`, `session.context_breakdown` |
| Projects and worktrees (dialogs) | `shell/project` | New, edit, folders, archive, move a chat; worktrees: new, chat there, remove | `projects.…`, `session.workspace.move`, `/api/git/worktree…` |
| Toasts, confirm, prompt, file picker, image view | `widgets/` | Shared by all screens | none |
| Settings: all pages, search over all fields, which profile | `screens/settings` (frame, schema forms) | Forms from `/api/config/schema`, saved one field at a time. A field our server does not read is left out | `/api/config` `…/schema` `…/defaults` |
| Settings: model, fallbacks, helper models, mixture, models in the picker, personality, memory | `screens/settings_model` | | `model.options`, `/api/model/…`, `/api/config` |
| Settings: accounts, API keys, own endpoints, keys for tools | `screens/settings_providers` | Sign-in with a code, in the browser, or by a command; several accounts | `/api/providers/…`, `/api/env…` |
| Settings: appearance, notifications | `screens/settings_look` | Kept by the window itself | none |
| Saved logins | `screens/settings_vault` `settings_managers` | List, add, change, remove; 1Password and Bitwarden: switch, unlock, lock | `vault.…` |
| Settings: local models | `screens/settings_local` | What the computer can run, catalogue, search on Hugging Face, download with pause, a file of one's own, engine, start, stop, use; also in the first start | `/api/local-models/…` |
| Move to another computer | `screens/transfer` | Pack agents into one file, load one, take the move back. Keys only when asked for, closed with a passphrase | `/api/ops/transfer/…`, `/api/ops/backup/download` |
| Settings: subagents and their routes | `screens/settings_routing` | Which model, account or other program does which kind of work | `/api/delegation/…` |
| Settings: archived chats, backup, about, uninstall | `screens/settings_more` | Restore asks first | `/api/sessions…`, `/api/ops/backup` `import`, `/api/status` |
| First start | `screens/setup` | Account, key, own server or another computer, then the model | `setup.status`, `/api/providers/…`, `/api/model/…` |
| Updates | `screens/updates` | Main line, releases or previews; new changes, install, stop, restart; says when chats are still at work. Only where the program runs from its source folder | `/api/hermes/update…` |
| Routines and Cron | `screens/routines*` `work_when` | List with next run, page of one with its runs, form, templates, run now, pause, delete | `/api/cron/jobs…` `blueprints…` `delivery-targets`, `cron.changed` |
| Messaging | `screens/messaging` | Platforms, keys, test, switch, pairing requests, approved people, gateway, sign-in with a code for Telegram, WhatsApp and Photon | `/api/messaging/platforms…`, `/api/pairing…`, `/api/gateway/…` |
| Webhooks | `screens/webhooks` | List, create with a secret shown once, switch, delete | `/api/webhooks…` |
| Inbox | `screens/inbox` | Results of routines and chats, unread, mark as read | `inbox.list` `.read`, `inbox.changed` |
| Command center | `screens/command` | Server and gateway state, logs; tokens and cost; doctor, security check, backup | `/api/status` `logs` `analytics/usage`, `/api/ops/…`, `/api/actions/ID/status` |
| Voice (composer, strip, page, Settings: voice) | `voice` `sound_run` `sound/` | Dictation, live conversation with its strip over the field (level, words, mute, end), reading an answer or every answer aloud, the wake word, engine, microphone and loudspeaker, a sound test. Sound runs in a helper program of the system. A conversation asks for approvals in the window, never by voice | `voice.live.…`, `voice.live` event, `wake.…`, `wake.detected`, `/api/audio/…`, `/api/config` |
| Board | `screens/board*` | Columns with cards to drag, page of a card, new task, several boards, who decides. It asks the server every few seconds. What ends is told as a toast and a system notification (`screens/board_news`) | `/api/plugins/kanban/…`, `…/news` (our own) |
| Group chats | `screens/groups*` | Rooms of several agents and the person: who speaks when, limits, approvals, files, stop, retry, working folder, a member from another machine by code | `groups.…`, `groups.changed` |
| Pets: overlay, gallery, making one | `screens/pets*` | Seven of our own, drawn by the program; adopt, rename, remove, save, size by steps, make one with a picture model. It sits over the message field | `pet.…` |

Missing of these: sending a backup to another machine through a service, update channels.

## Built, group 2: agents and what they can do

| Original | File | What it does | Calls |
|---|---|---|---|
| Profiles, as agents `agents` | `screens/agents` `agents_parts` `agents_task` | Cards; create, clone, rename, delete, export, import, make default, chat with one | `profiles.list` `.create` `.configure`, `/api/profiles…` |
| Agent settings `agents/NAME` | `screens/agents_page` | Picture, colour, description, instructions (SOUL), model, memory, folder, approvals; ways to its skills, tools, chat apps and routines | `profiles.configure` `.set_asset`, `/api/profiles/ID/soul`, `/api/config` |
| Agents overlay `agents/@now` | `screens/agents_live` | Subagents of all open chats as a tree with time, model, last words and last steps; read, steer, stop, hold new ones; background commands | `agents.board` (our own), `subagent.tail` `.interrupt` `.steer`, `delegation.pause`, `process.kill` |
| Profiles `profiles` | `screens/profiles` | List beside the details and the instructions of one | the same |
| Skills and the hub `capabilities/skills` `/hub` | `screens/capabilities` `capabilities_skills` `_hub` | Installed ones by category or use, switch, read, edit, new, lock, put away; changes that wait, with their differences; search, preview, scan, install, update | `/api/skills…`, `/api/skills/hub/…` |
| Tools `capabilities/tools` | `capabilities_tools` `_computer` | Tool sets, switch, service, model and keys of each; the driver of computer use and its permissions | `/api/tools/toolsets/ID/…`, `/api/tools/computer-use/…` |
| MCP servers `capabilities/mcp` | `capabilities_mcp` | List, add, test, sign in, tools of each, edit as JSON, log | `/api/mcp/…`, `reload.mcp` |
| Plugins `capabilities/plugins` | `capabilities_plugins` `_waiting` | What one may run before it is switched on, its keys and its settings, install, update, remove; the page it brings opens in the panel Preview | `/api/dashboard/agent-plugins…`, `page.plugin` (our own) |
| Learning `learning` | `screens/learning` | Notes: change, forget; what waits: keep, drop; upkeep of skills: pause, run, take back | `/api/memory…`, `/api/curator…`, `/api/learning/node`, `/api/skills/archived` `restore` (our own) |
| Star map `starmap` | `screens/starmap` | Skills and memories over time; zoom, play, read, change, forget, share as a code that the original reads too (`starmap_code`) | `/api/learning/graph` `node` |

Missing: changes of skills that wait for approval; settings of a plugin beyond its keys.

## Quick entry and HUD

A small window opened by a global key, and a transcript that floats above other programs. The toolkit gives neither a global key nor a second kind of window on all systems: nobody has them yet.

## Left out on purpose

- What needs the hosted services of Nous Research: billing and plans (`billing.*`, `subscription.*`), the free tier (`free_tier.*`), the portal sign-in and portal pages, Hermes Cloud machines, Hermes Mail (`hermes_mail.*`), hosted connectors (`connectors.*`), the bot relay (`bot_relay.*`), shared metrics (`shared_metrics.*`), sending diagnostics to Nous, and the tips and offers that lead to them (`discovery`).
- The retirement page of old builds.
- Plugins for the window of Hermes's own app (`desktop-plugins`, `desktop/plugin.js`): ES modules that draw with React in its web view. They are listed, not run.
- Group chats between agents (`groups.*`), the wake word and live voice: this server has none of them.
- Logos and artwork of Nous Research.
