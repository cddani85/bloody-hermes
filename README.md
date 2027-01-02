# Bloody Hermes

<p align="center">
  <img src="assets/bloody-hermes.jpg" width="360" alt="Ink drawing of a dark-haired woman in a black and white dress, holding two swords that drip red, next to a pile of rusty steel beams">
</p>

> [!WARNING]
> **This is an experiment.** It runs shell commands and changes files on your machine, it is young, and
> it is built on a pre-alpha language. Expect bugs and breaking changes. Do not use it for anything
> important, and read what it asks before you approve a command. It is not affiliated with or endorsed by
> Nous Research or the Blood project.

[Hermes Agent](https://github.com/nousresearch/hermes-agent), written again in
[Blood](https://github.com/anomalyco/blood). One 56 MB program called `bhermes` and a native desktop app,
about 154,000 lines of source.

It covers most of what Hermes does in a terminal, in chat apps, as a server and on the desktop. Much of it has only been tried
against stand-ins for the real services. See [What is not ported](#what-is-not-ported) and
[Known limits](#known-limits).

## Credit: Nous Research

All the ideas that make this agent good come from [Nous Research](https://nousresearch.com), and they are
amazing. They designed and built [Hermes Agent](https://github.com/nousresearch/hermes-agent) and gave it
away under the MIT licence. The agent loop, the tools and how they are described to the model, the prompts,
memory, skills, subagents and safety rules here all follow their work. This project only asks what that
design feels like in Blood.

If you want the full, supported agent, use [theirs](https://github.com/nousresearch/hermes-agent), and give
it a star.

## Build and run

You need Blood 0.0.30, `bash` and `git`. Some features use other programs when they are there: `python3` for
`execute_code` and browser control, Chrome or Chromium for the browser, `ffmpeg` for speech and video, `cua-driver` for desktop control,
`docker` or `ssh` for commands that run elsewhere,
Node.js for WhatsApp on a linked phone, encrypted Matrix rooms, Discord voice and Photon (Node 24), `python3` for Hermes's Python plugins, `curl` for
MCP servers with client certificates.

```
blood build --release
./bhermes -z "what is in this folder?"     # one prompt
./bhermes                                  # full-screen session; --cli for the plain one
./bhermes setup                            # choose a provider and a model
./bhermes --help
```

Settings live in `~/.bhermes/config.yaml` (or the folder in `BHERMES_HOME`) and use Hermes's layout:

```yaml
model:
  default: MODEL_NAME
  base_url: https://openrouter.ai/api/v1   # or provider: anthropic, gemini, bedrock, openrouter, ...
```

Put the key in `OPENAI_API_KEY`, `OPENROUTER_API_KEY`, or `~/.bhermes/.env`. `SOUL.md`, `memories/` and
`skills/` are read from the same folder in Hermes's own format.

### Accounts and plans

Besides API keys, bhermes can use an account:

- `bhermes auth import` uses a sign-in that Hermes Agent, Codex CLI, Qwen CLI or the GitHub CLI already has on this machine. It stays there and is not copied.
- `bhermes auth login openrouter` signs in through the browser.
- Nous Portal, ChatGPT, xAI, MiniMax and GitHub Copilot can be signed in to directly with the client ID of an app registered with that provider. Put it in
  `auth.client_ids.PROVIDER` in `config.yaml` or in `BHERMES_PROVIDER_CLIENT_ID`, for example `BHERMES_NOUS_CLIENT_ID`. None is included, because those of the vendors are not ours to use.
- Coding plans of Z.AI, Kimi, MiniMax, Alibaba and StepFun work with their key: `bhermes auth add PROVIDER`.
- `bhermes auth status PROVIDER` shows how a sign-in stands and, for Nous, ChatGPT and OpenRouter, plan, credit or limits. With several accounts the next takes over when one is used up.

Claude works with API keys only. bhermes tells every provider its real name, so a provider may refuse a plan that is meant for its own programs.

### The desktop app

<img src="assets/desktop.png" width="720" alt="The desktop app: a chat where the agent fixed an export and asks before it runs a command">

```
cd desktop
blood build -o bhermes-desktop --release
./bhermes-desktop
```

Ready-made downloads for Windows and for Macs with Apple silicon, and how to open them, are in [docs/install.md](docs/install.md).
A ChatGPT plan is used through [Codex](https://github.com/openai/codex) on the same computer: the app finds its sign-in, or starts it for you
(`bhermes auth codex` in a terminal).

The app starts `bhermes` itself or connects to a running `bhermes serve`. See [desktop/README.md](desktop/README.md) for what it needs and
[desktop/SCREENS.md](desktop/SCREENS.md) for its screens.

## What works

| Area | What is there |
| --- | --- |
| Agent loop | Streaming, tool calls, read-only calls in parallel, retries, fallback models, long histories summarized, prompt caching, pictures, session titles |
| Models | Chat completions, OpenAI Responses, Anthropic, Gemini and Bedrock protocols; 44 providers by name; API keys, accounts and coding plans, several of each; `bhermes model`, `auth`, `fallback` |
| Tools | Files, search, patches, terminal and background processes, `execute_code` with a lasting Python session, web search and reading, browser, vision, image and video generation, speech, subagents, memory, skills, sessions, to-do list, kanban, jobs, questions to the user |
| Where commands run | This machine, Docker, SSH, Singularity, Modal, Daytona or Vercel Sandbox (`terminal.backend`) |
| Interfaces | Full-screen terminal with skins, pickers and a plain mode (`--cli`); nearly all of Hermes's slash commands |
| Voice | Dictation, spoken conversation and live voices (GPT-Live, Gemini Live, Grok Voice, ElevenLabs Realtime) in the terminal and the app. "Hey Hermes" wakes it. Linux needs alsa-utils, pulseaudio-utils, sox or ffmpeg |
| Local models | `bhermes local` and the app find, download and run models with llama.cpp, in a size that fits the machine |
| Browser | Chrome, Edge, Brave, Chromium, Lightpanda, Camofox or a hosted one; with your own sign-ins after you agree; logins from Bitwarden or 1Password without the model seeing them. On Linux the agent can have a screen of its own that you can watch and take over |
| Chat apps | `bhermes gateway`: Telegram, Discord with voice channels, Slack, Signal, Matrix with encrypted rooms, Mattermost, WhatsApp (linked phone or Cloud API), email, Google Chat, Teams, LINE, ntfy, iMessage through BlueBubbles or Photon, Buzz, Microsoft Graph notifications, and other agents (A2A). One gateway runs the bots of every profile. Live speech in Discord, summaries of Teams meetings, `/handoff` from a terminal to a chat, and sign-in with a code for Telegram (own server, `TELEGRAM_ONBOARDING_URL`), WhatsApp and Photon (own client ID, `PHOTON_CLIENT_ID`). Feature by feature: [docs/parity-chat.md](docs/parity-chat.md) |
| On its own | Scheduled jobs (`cron`), a task board with workers (`kanban`), goals, loops and webhooks. `bhermes pause` holds all of it back |
| Extending it | MCP servers, both as client and as server (`mcp`), with the protocol of 2026-07-28 and events that start a turn. Hermes's Python plugins, also those that add chat platforms, model providers, search, media and speech services, dashboard pages and themes, and our own kind. Plugins are off until you enable them and get only the keys they name. Also the plugin catalogue with a security scan and updates, hooks, skills from GitHub, LobeHub, browse.sh and URLs, skill bundles. Compared in [docs/parity-mcp-memory.md](docs/parity-mcp-memory.md) |
| Desktop app | Chat with tabs, agents, skills and plugins, routines, messaging, inbox, board, library, files, review of changes, terminal, learning map, settings, first start, updates; group chats of several agents, pets, web and plugin pages in the window, PDF pages, cards for GitHub and Linear links, moving a whole setup to another computer |
| Servers | `serve` for desktop apps, `dashboard` for the browser, `api-server` (OpenAI-compatible, with `/api/jobs`), `acp` for editors, `proxy` |
| Memory | `MEMORY.md` and `USER.md`, a local fact store with holographic vectors, external memory services, memory kept apart for each person in a chat app, a curator for skills the agent wrote |
| Keeping order | Profiles and profile archives, services for systemd, launchd and Windows, achievements, worktrees, backups, snapshots of changed files with `/rollback`, session export, pin, archive, repair and import from Claude Code and Codex |
| Safety | Risky commands and edits of `AGENTS.md` and shell startup files ask first, a few commands never run, credential files and private addresses are off limits |
| Secrets | Child programs, jobs and webhook scripts do not get API keys unless `terminal.env_passthrough` names them. Keys in tool output are replaced by a mark before the model or the session store sees them. Passwords for `sudo` and the browser vault never echo |
| Planted instructions | Context files, memory, skills, MCP tools and commit messages are checked before they enter the prompt, and web pages are marked as data. It knows common wordings, not every attack |

Settings keep the names Hermes uses. Files on LINE need `LINE_PUBLIC_URL` (https). For files on Google Chat, save the OAuth client as
`~/.bhermes/google_chat_user_client_secret.json` and send `/setup-files start`. The home folder is made private at every start;
`HERMES_HOME_MODE` sets another mode.

## What is not ported

[docs/parity-rest.md](docs/parity-rest.md) goes through Hermes's own lists of tools, commands, settings and routes. What is missing:

- **Nous Research's hosted services**: billing, connectors, Hermes Mail, cloud machines, relay, hosted search, media and rooms. Left out on purpose.
- **Accounts**: Claude subscriptions, which Anthropic keeps for its own programs, new Qwen sign-ins, which have ended, and Nous's guest access.
- **Chat apps**: `/moa`, cards of plugins and vault codes in chats, and some options of Slack, Matrix, Google Chat and A2A. Platforms that Hermes fetches from its
  catalogue (Feishu, DingTalk, WeCom, IRC, SMS and others) are not in its source. Their Python plugins may run here, but that was not tried.
- **Python plugins** that add Telegram buttons, skill catalogues, schedulers, sign-in backends, desktop control or browser backends, and plugin routes over WebSocket.
- **Desktop app**: pets in a window of their own, direct moves between two computers (it goes through a file), file choosers inside web pages, tools that press
  buttons of the app itself. On Windows, folders are typed rather than picked, and there are no system notifications.
- **Voice**: some settings of single services, listed in the table.
- **Small things**: vim mode, `browser install`, filling vault logins in Camofox, the iron-proxy for sandboxes, export of monitoring data, hand-off to a gateway on another machine.

## Compared with Hermes on GPT-6.2 Sol

Both agents ran the same 14 tasks on the same Mac, on the same ChatGPT plan, with GPT-6.2 Sol in fast mode: 260 runs on
2 January 2027. They took turns, got the same prompts and files, and a script they never saw checked each result.
Hermes Agent 1.1.3 against bhermes 0.1.0 (the Mac app of that day). Times are medians, with the fastest and slowest run.

**Small tasks**, low thinking, 20 runs each:

| Task | bhermes right | Hermes right | bhermes | Hermes | bhermes faster | Model calls | Tokens read |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Say one word (`answer`) | 20/20 | 20/20 | 1.4 s (1.2 to 2.6) | 3.4 s (2.8 to 4.8) | 20 of 20 | 1 / 1 | 6k / 13k |
| Add up three files (`read`) | 20/20 | 20/20 | 5.4 s (4.7 to 6.9) | 7.3 s (6.7 to 9.8) | 19 of 20 | 3 / 3 | 20k / 39k |
| Fix a one-line bug (`fix`) | 20/20 | 20/20 | 7.4 s (6.7 to 10.1) | 10.8 s (8.9 to 15.9) | 19 of 20 | 4 / 4 | 27k / 53k |
| Run five commands, one by one (`commands`) | 20/20 | 20/20 | 8.8 s (8.0 to 10.8) | 13.2 s (10.9 to 26.1) | 20 of 20 | 6 / 6 | 40k / 78k |

**Real-world tasks**, medium thinking, 5 runs each:

| Task | bhermes right | Hermes right | bhermes | Hermes | bhermes faster | Model calls | Tokens read |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Fix a past bug in humanize (`fix-humanize`) | 5/5 | 5/5 | 84.7 s (60.3 to 93.6) | 69.5 s (54.5 to 73.0) | 2 of 5 | 16 / 10 | 423k / 226k |
| Fix a past bug in sqlparse (`fix-sqlparse`) | 5/5 | 5/5 | 41.5 s (37.3 to 47.0) | 42.5 s (37.9 to 54.0) | 4 of 5 | 11 / 9 | 198k / 218k |
| Fix four past bugs in boltons (`fix-boltons`) | 5/5 | 5/5 | 53.2 s (40.3 to 56.4) | 40.2 s (38.7 to 63.7) | 2 of 5 | 10 / 10 | 183k / 233k |
| Rename a method across a library and its docs (`rename`) | 0/5 | 0/5 | 34.3 s (30.6 to 47.1) | 45.7 s (10.4 to 54.7) | not comparable | 10 / 3 | 158k / 56k |
| Find the commit that changed a price (`find-commit`) | 5/5 | 5/5 | 18.1 s (17.1 to 18.8) | 25.6 s (22.4 to 29.2) | 5 of 5 | 7 / 7 | 56k / 104k |
| Repair a web service, try it and stop it again (`service`) | 5/5 | 5/5 | 20.3 s (18.1 to 32.0) | 24.8 s (22.7 to 32.5) | 4 of 5 | 5 / 5 | 37k / 70k |
| Analyse a 6,000-line access log (`logs`) | 5/5 | 5/5 | 11.5 s (10.6 to 12.3) | 13.6 s (12.9 to 14.1) | 5 of 5 | 3 / 3 | 21k / 41k |
| Turn messy order exports into monthly revenue (`orders`) | 5/5 | 5/5 | 14.8 s (12.4 to 16.4) | 15.8 s (15.2 to 18.8) | 4 of 5 | 5 / 3 | 36k / 42k |
| Answer a question about a library's code (`question`) | 5/5 | 5/5 | 7.1 s (5.6 to 7.7) | 11.3 s (10.0 to 14.2) | 5 of 5 | 3 / 3 | 26k / 47k |
| Remember a date format and use it in a new session (`remember`) | 5/5 | 5/5 | 8.9 s (8.8 to 9.8) | 14.5 s (12.4 to 16.7) | 5 of 5 | 5 / 5 | 33k / 65k |

What this shows:

- **Short jobs are quicker with bhermes.** It won 78 of the 80 pairs of small runs, by about 2 to 4 seconds each.
- **Longer jobs are close.** Without the rename, bhermes took 1,267 seconds for 45 real-world runs and Hermes 1,327, which is 5% less.
  bhermes was quicker at the median in seven of these nine tasks. **Hermes was quicker in two, the humanize and boltons fixes**,
  by about 15 and 13 seconds.
- **Both got the same things right:** everything except the rename. So this says nothing about which of them solves harder problems.
- **Neither finished the rename.** Its last step is in `AGENTS.md`, which both agents only change when a person agrees, and nobody was
  there. bhermes changed all the other files and said which line was left. Hermes stopped to ask and had changed nothing yet.
  The check wants every mention gone, so both count as wrong, and their times cannot be compared.

Where the difference comes from:

- **The agent's own work.** With a stand-in model that answers at once, on the same Mac, bhermes needs 0.03 to 0.12 seconds for a small task
  and Hermes 0.9 to 1.4.
- **Waiting for the model.** In the small tasks Hermes sends the model about twice as many tokens with every call (13k against 6.5k).
  In "Say one word" it waited 2.1 seconds for the model, while the whole run of bhermes took 1.4. The longer prompt is the likely
  reason, but this test cannot prove it.
- **Where bhermes loses time.** In the humanize fix it asked the model more often, 16 times against 10. Over the real-world tasks 26% of what the
  model read for bhermes was not in the model server's cache, against 6% for Hermes, and that part is slower to read. That is where bhermes can still improve.

Limits: one computer, one model, one evening, and only 5 runs of each real-world task, whose times overlap in the three library fixes. Both agents had
internet access, so they could have looked up the libraries' own fixes. None of their 30 fixes is a copy of the original one.
Before each real-world run, both agents answered one short prompt that is not counted, so that Hermes's background process was already running.

**All the test material is in [`bench/dataset/`](bench/dataset/README.md)**: the prompts, files and checks of every task, and the time, tokens, answer and changes of
every run. To repeat it on a Mac with both agents signed in:

```
curl -fsSL https://raw.githubusercontent.com/cddani85/bloody-hermes/76780466a708d317efa771e15e72d80301485298/bench/full.sh | bash -s 76780466a708d317efa771e15e72d80301485298
```

## Benchmark of the agent's own work

Both agents got the same scripted model server, the same skills and the same tool calls. The server
answers at once, so the times show what the agent itself adds. They say nothing about answer quality.
Hermes 2026.9.24, bhermes at commit a6f10cb, before the accounts, the newer chat apps, Python plugins, voice, local models and most of the desktop app, 4 cores, Ubuntu 24.04. Medians; the raw numbers are in `bench/results.jsonl`.

| Scenario | Runs | Hermes | bhermes | Ratio |
| --- | --- | --- | --- | --- |
| One prompt, Hermes's background process already running | 20 | 954 ms | 12 ms | 79x |
| One prompt, first start | 5 | 7,120 ms | 12 ms | 589x |
| 20 shell commands | 5 | 2,792 ms | 337 ms | 8.3x |
| 32 file writes, reads and edits | 5 | 2,616 ms | 92 ms | 29x |
| 150 file reads in one session | 3 | 9,972 ms | 436 ms | 23x |
| 5 searches over the Hermes repository | 5 | 2,213 ms | 656 ms | 3.4x |
| 8 parallel subagents, model takes 300 ms a call | 3 | 3,410 ms | 1,267 ms | 2.7x |
| Memory, one prompt | 20 | 483 MB | 24 MB | 20x |

How to read it:

- **With a real model the gap is small**, as the tests with GPT-6.2 Sol above show. If each model call takes 2
  seconds, the 20-command task takes about 44.8 s with Hermes and 42.3 s with bhermes. That is a
  calculation from the table, not a run.
- In the subagent row 1,200 ms is the model's own time. The agents add 2,210 ms and 67 ms.
- Features cost time. The first version of bhermes, with the agent core alone, needed 4.8 ms for one prompt on a somewhat
  faster machine. Hermes still does more than bhermes does, so part of the gap is missing features, not Blood.
- Search is the closest race because Hermes uses ripgrep, which is native code too. Where neither
  agent cut its list short, both found the same matches.
- Hermes limits one-shot runs to 2 subagents by default. The benchmark raised that to 10.
- Memory for Hermes is its client plus its background process.

To repeat it, see `bench/`. The paths at the top of `bench.py` are from the machine it ran on.

For a quick comparison on your own plan, sign in with both and run `python3 bench/live.py`. It also measures each agent's own share, with a stand-in model that answers at once.

## Real-world tests with a small local model

Ten realistic tasks with a real model, [Qwen3.6-35B-A3B](https://huggingface.co/unsloth/Qwen3.6-35B-A3B-GGUF) in a 2-bit version on
llama.cpp, running on 4 CPU cores. Both agents got the same prompts, the same empty home folder and no internet.
A script that the agents never see checks each result; for the library bugs it is the project's own later test.
Each prompt had 40 minutes. The library tasks use sqlparse, boltons and humanize at the commit before the fix.
Versions: bhermes commit 748ebc3, from before secrets were hidden and prompts were checked, and Hermes commit 55fd0237.

| Task | bhermes | Hermes | Model calls | Tokens read by the model |
| --- | --- | --- | --- | --- |
| Remember a date format and use it in a new session | right | wrong | 4 / 6 | 23k / 65k |
| Answer a question about a library's code | right | right | 5 / 4 | 44k / 55k |
| Repair a web service, try it and stop it again | right | right | 16 / 13 | 140k / 166k |
| Turn messy order exports into monthly revenue | right | right | 5 / 9 | 94k / 251k |
| Find the commit that changed a price | right | wrong | 17 / 10 | 126k / 124k |
| Analyse a 6,000-line access log | wrong | right | 14 / 4 | 142k / 47k |
| Rename a method across a library and its docs | right | stopped to ask permission | 14 / 6 | 255k / 102k |
| Fix a past bug in sqlparse | right | right | 25 / 22 | 503k / 628k |
| Fix a past bug in humanize | wrong | out of time | 17 / 11 | 266k / 246k |
| Fix four past bugs in boltons | fix right, no answer in time | out of time | 28 / 23 | 567k / 581k |

**bhermes got 7 of 10 right in time and Hermes 5. That does not make bhermes the better agent.** Each task ran once,
with a small and heavily compressed model, so a second run could turn out the other way, and three of Hermes's misses
had little to do with its answers:

- **Two ran out of time.** Hermes sends the model longer prompts, which are slow to read on 4 CPU cores. A faster
  model server would have let them finish, though not necessarily with the right fix. bhermes hit the limit once, with
  its fix already in place.
- **One stopped by design.** In the rename Hermes had changed the code and wanted to edit `AGENTS.md`, which it protects:
  a person has to agree, and nobody was there. bhermes did not have that protection then and edited the file. It does now.

What else the runs show:

- **The wrong answers were the model's.** With bhermes it forgot negative numbers in humanize and read the wrong column
  in the log. With Hermes it saved the date format as a skill and did not open it in the next session, and it found the
  right commit but wrote the short hash where the full one was asked for.
- **The agent hardly matters for speed here.** Over those 10 tasks bhermes itself took 10 seconds and Hermes
  66, including the commands they ran. The model took 166 and 174 minutes.
- **Prompt size matters more on a slow machine.** The first request is about 5,600 tokens with bhermes and 10,500 with
  Hermes, which offers more tools and skills. Reading it took the model about 80 and 165 seconds.

A first trial of bhermes got 2 of 4 tasks right and showed three gaps that the scripted benchmark could not. They were
fixed before the runs above:

1. The model was not told that it was inside a code project, so it looked for the code elsewhere.
2. A server started with `&` kept running after the agent said it had stopped it.
3. One large file filled the model's memory, and the summary that followed made up results.

To repeat it, see `bench/real/` (needs root on Linux). The raw numbers are in `bench/results-real.jsonl`.

## Self-critique

The benchmark ran after these were fixed. First the core:

1. Reading `/dev/zero` used up all memory, and reading a pipe hung for ever.
2. Ctrl-C left the running command behind. It now stops the command, the model call and every subagent.
3. A short history with huge outputs was never summarized and could outgrow the model.
4. Summarizing lost the user's own words. The current request and open to-do items are now kept.
5. Repeated summaries nested the old ones and grew (found while re-testing).
6. A server's "context too long" refusal ended the run. It now shortens the history and tries again.
7. An empty answer was returned as the result.
8. An answer cut off by the output limit was returned as if complete.
9. Protection against deleting system folders missed extra arguments, `bash -c` and full paths to `rm`.
10. The file tools could read and change SSH keys, cloud credentials and the agent's own key.
11. Saved shell state, which holds environment variables, was readable by other users.
12. A deleted working folder could make every later command fail.
13. Turning a 2.6 MB web page into text took 3.1 s. It now takes 38 ms, run included.
14. The 60 s silence limit was too short for reasoning models.
15. A failed summary was tried again on every step.
16. The database had the same name as Hermes's, so pointing bhermes at a Hermes folder was risky.
17. Skills for other operating systems were listed.
18. A broken output pipe made the command loop spin.
19. Image links were dropped from web pages, against the tool's own description.
20. The credential check more than doubled search time. The first benchmark run showed it, so every
    scenario was run again after the fix.

Then everything around it, where four reviewers were told to assume that the code was wrong. The worst they found:

1. Eighteen shell variables that triple each other made the command check use up all memory.
2. About 30 API keys were visible to child programs, and job scripts printed them.
3. The file tools could read key stores through other profiles, backup copies and linked home folders.
4. A first prompt over 4 MB ended the server, and a web page cut inside a letter ended any run.
5. The server ignored the chosen profile, so changes landed in the default one.
6. After a switch of provider a session kept using the old address and key.
7. An unreadable `.env` was wiped when a key was saved.
8. On Signal the bot answered its own notes for ever. On Telegram it downloaded files from strangers.
9. Messages that arrived during a shutdown were lost.
10. Several AppleScript, `launchctl` and disguised `curl` commands ran without asking.
11. Google Chat, Teams, LINE and ntfy had no file or terminal tools at all.
12. Some steps did work that nothing needed. Without it, 20 shell commands took 45% less time.

The newer parts (accounts, desktop app, more of chats, MCP and memory) had their own review. The worst it found:

1. In a shared chat, a Python memory plugin answered one person with the memory of another.
2. Anyone in a Buzz channel could stop the gateway with one short message, before the check of who may write.
3. Any member of a Matrix room could silence the bot with a made-up message about encryption.
4. An update of a Python plugin could read another API key without asking.
5. A large paste into a program that does not read froze the desktop app's terminal and kept the server from ending.
6. In the desktop app, a question that appeared while you typed took the rest of the text, and Enter could overwrite a file that had changed on the disk.

So did the last round (voice, browser, groups, local models, moving to another computer). The worst it found:

1. A web page in the project could lead the preview to the file with the API keys, and the model could read it there.
2. The folder with the sign-ins of the agent's own screen was open to the file calls of the app.
3. A copied Chrome profile went into the package for another computer, and into backups.
4. A package opened without a passphrase could bring hooks and tasks that started by themselves.
5. On Windows, importing sessions always failed.

## Known limits

- **Most services have only been tried against stand-ins.** No account or key was available, so the chat apps, hosted models,
  media services, cloud sandboxes, memory services and the browser vault were tested with small fake servers written from Hermes's
  code. Expect surprises with the real ones. The only real model so far is the small local one described above.
- Public HTTPS works, also through `HTTPS_PROXY`. SOCKS proxies do not.
- The check of risky commands was compared with 7,357 commands from Hermes's own tests. PowerShell commands and scripts piped
  into a remote shell still run without asking.
- **No account sign-in was tried with a real provider.** They ran against stand-ins that follow Hermes's code.
- Linux, Windows x64 and macOS on Apple silicon are tested on GitHub's machines, not on anybody's own computer. On Windows, commands need Git for Windows,
  and starting its bash makes each command slower than on the other systems.
- Blood is at version 0.0.30 and calls itself pre-alpha, so expect breaking changes. Two gaps needed
  workarounds: its SQLite has no `snippet()`, and a database connection cannot be shared between tasks.
- Blood downloads its TLS library from `anoma.ly`. That host was blocked on the build machine, so the
  same file came from the project's GitHub release, with a matching checksum.

## Licence

MIT, the same as Hermes Agent. See [LICENSE](LICENSE). Tool descriptions, prompt text and safety rules come
from Hermes Agent, Copyright (c) 2025 Nous Research. [NOTICE](NOTICE) lists the files, and
[LICENSE-hermes-agent](LICENSE-hermes-agent) is its full licence. None of Nous Research's OAuth client
credentials are used here.
