# Test data: bhermes and Hermes on GPT-6.2 Sol

14 tasks and 260 runs from 2 January 2027. The [main README](../../README.md#compared-with-hermes-on-gpt-62-sol) says what they show.

| File | What it holds |
| --- | --- |
| `tasks.json` | Every task: prompts, what the folder holds at the start, the code of the check and, where there is one, the right result |
| `files/` | The files the agents found at the start. `find-commit.patch` is the whole history of that small project |
| `results.jsonl` | One line for each run |
| `runs/TASK-ROUND-AGENT.txt` | The answer, the agent's messages and, in projects with git, the changes of each run |
| `about.json`, `tables.txt` | Versions and settings, and the summary that the script printed |

The library tasks start from a commit of [sqlparse](https://github.com/andialbrecht/sqlparse), [humanize](https://github.com/python-humanize/humanize) or
[boltons](https://github.com/mahmoud/boltons), named in `tasks.json`, without its later history. For the bugs, the check is the library's own later test.
The changes in `runs/` quote lines of these libraries, which are under BSD and MIT licences.

Fields in `results.jsonl`: `secs` is the time from start to end of the agent, `calls` the calls to the model, `in` all tokens the model read, `cached` the part
of them from its cache, `out` the tokens it wrote, `why` what the check found wrong, and `waited` the time spent waiting for the model. Only Hermes reports `waited`.

The full hash that `find-commit` asks for depends on the time zone of the computer, so the check works it out on the spot.
Folders, the user name and sign-ins were replaced before the files left the computer.

The tasks come from `bench/real/tasks.py` and `bench/full.py`. `bench/dataset.py` writes this folder from them and a `results.zip`.
