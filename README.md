# Bloody Hermes

<p align="center">
  <img src="assets/bloody-hermes.jpg" width="360" alt="Ink drawing of a dark-haired woman in a black and white dress, holding two swords that drip red, next to a pile of rusty steel beams">
</p>

> [!WARNING]
> **This is an experiment.** It runs shell commands and changes files on your machine, it is young, and
> it is built on a pre-alpha language. Expect bugs and breaking changes. Do not use it for anything
> important, and read what it asks before you approve a command. It is not affiliated with or endorsed by
> Nous Research or the Blood project.

The core of [Hermes Agent](https://github.com/nousresearch/hermes-agent), written in
[Blood](https://github.com/anomalyco/blood). One 10 MB program called `bhermes`, about 4,000 lines of source.

It covers the agent core, not all of Hermes. See [What is not ported](#what-is-not-ported).

## Credit: Nous Research

All the ideas that make this agent good come from [Nous Research](https://nousresearch.com), and they are
amazing. They designed and built [Hermes Agent](https://github.com/nousresearch/hermes-agent) and gave it
away under the MIT licence. The agent loop, the tools and how they are described to the model, the prompts,
memory, skills, subagents and safety rules here all follow their work. This project only asks what that
design feels like in Blood.

If you want the full, supported agent, use [theirs](https://github.com/nousresearch/hermes-agent), and give
it a star.

## Build and run

You need Blood 0.0.30, `bash`, and `python3` if you want syntax checks on `.py` files.

```
blood build --release
./bhermes -z "what is in this folder?"     # one prompt
./bhermes                                  # interactive session
./bhermes --help
```

Settings live in `~/.bhermes/config.yaml` (or the folder in `BHERMES_HOME`) and use Hermes's layout:

```yaml
model:
  default: MODEL_NAME
  base_url: https://openrouter.ai/api/v1   # any OpenAI-style chat completions server
```

Put the key in `OPENAI_API_KEY`, `OPENROUTER_API_KEY`, or `~/.bhermes/.env`. `SOUL.md`, `memories/` and
`skills/` are read from the same folder in Hermes's own format.

## What works

| Area | What is there |
| --- | --- |
| Agent loop | Streaming, tool calls, read-only calls in parallel, retries, cut-off and empty answers continued, long histories summarized |
| Tools | `read_file`, `write_file`, `patch`, `search_files`, `terminal`, `process_manage`, `web_extract`, `memory`, `skills_list`, `skill_view`, `skill_manage`, `session_search`, `todo_list`, `delegate_task` |
| Sessions | SQLite with full-text search, `--resume`, `--continue` |
| Subagents | Up to 10 in parallel, each with its own shell and history |
| Safety | Risky commands ask first, a few never run, credential files are off limits, private network addresses are blocked for `web_extract` |
| Secrets | Keys, tokens, private key blocks and passwords in tool output are replaced by a mark before the model or the session store sees them. `security.redact_secrets: false` turns it off |
| Planted instructions | `AGENTS.md`, `CLAUDE.md`, memory, skill descriptions and commit messages are checked before they enter the prompt, and web pages are marked as data. It knows common wordings, not every attack |

## What is not ported

Messaging gateway (Telegram, Discord and so on), browser control, desktop and full-screen terminal
apps, scheduled jobs, MCP servers, `execute_code`, `web_search`, images and speech, plugins, kanban,
sandboxed terminals (Docker, SSH), Anthropic's native API and prompt caching. Hermes has about 1.36 million lines of Python outside its
tests, plugins and skills, so a full port is a large project of its own.

## Benchmark

Both agents got the same scripted model server, the same skills and the same tool calls. The server
answers at once, so the times show what the agent itself adds. They say nothing about answer quality.
Hermes commit 55fd0237, 4 cores, Ubuntu 24.04. Medians; the raw numbers are in `bench/results.jsonl`.

| Scenario | Runs | Hermes | bhermes | Ratio |
| --- | --- | --- | --- | --- |
| One prompt, Hermes's background process already running | 20 | 677 ms | 4.4 ms | 153x |
| One prompt, first start | 5 | 4,983 ms | 4.4 ms | 1,125x |
| 20 shell commands | 5 | 1,789 ms | 125 ms | 14x |
| 32 file writes, reads and edits | 5 | 1,628 ms | 52 ms | 32x |
| 150 file reads in one session | 3 | 5,960 ms | 245 ms | 24x |
| 5 searches over the Hermes repository | 5 | 1,595 ms | 465 ms | 3.4x |
| 8 parallel subagents, model takes 300 ms a call | 3 | 2,381 ms | 1,224 ms | 1.9x |
| Memory, one prompt | 20 | 467 MB | 24 MB | 20x |

How to read it:

- **With a real model the gap is small.** If each model call takes 2 seconds, the 20-command task takes
  about 43.8 s with Hermes and 42.1 s with bhermes. That is a calculation from the table, not a run.
- In the subagent row 1,200 ms is the model's own time. The agents add 1,181 ms and 24 ms.
- Hermes does more per step than bhermes does, such as plugin hooks and broader safety checks. Part of
  the gap is missing features, not Blood.
- Search is the closest race because Hermes uses ripgrep, which is native code too. Where neither
  agent cut its list short, both found the same matches.
- Hermes limits one-shot runs to 2 subagents by default. The benchmark raised that to 10.
- Memory for Hermes is its client plus its background process.

To repeat it, see `bench/`. The paths at the top of `bench.py` are from the machine it ran on.

## Self-critique

The benchmark ran after these were fixed.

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

## Known limits

- No real model has been used yet, and HTTPS to the public internet is untested: the build machine had
  neither a key nor direct access. A bad certificate was correctly refused in a local test.
- Blood's HTTP client ignores `HTTPS_PROXY`, so bhermes does not work behind a required proxy.
- Only Linux was tested.
- Blood is at version 0.0.30 and calls itself pre-alpha, so expect breaking changes. Two gaps needed
  workarounds: its SQLite has no `snippet()`, and a database connection cannot be shared between tasks.
- Blood downloads its TLS library from `anoma.ly`. That host was blocked on the build machine, so the
  same file came from the project's GitHub release, with a matching checksum.

## Licence

MIT, the same as Hermes Agent. See [LICENSE](LICENSE). Tool descriptions, prompt text and safety rules come
from Hermes Agent, Copyright (c) 2025 Nous Research. [NOTICE](NOTICE) lists the files, and
[LICENSE-hermes-agent](LICENSE-hermes-agent) is its full licence. None of Nous Research's OAuth client
credentials are used here.
