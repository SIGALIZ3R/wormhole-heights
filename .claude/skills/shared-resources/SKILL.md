---
name: shared-resources
description: Which globally installed skill pack (gstack, pstack, Matt Pocock) to use here, how to use the ~/wiki knowledge base for research and durable knowledge, and how SDK or API agents load these skills. Read before using any of them in this project.
---

# Shared resources

These are installed on the owner's Mac, not in this repository. If a skill or `~/wiki` is missing, carry on without it and say so.

## Project rules that override any skill
- A push to `main` publishes the game: push only when asked, and never through an auto-ship skill on your own.
- This repository is public: put no private notes or wiki content in it.
- Game content must stay original; design skills must not copy existing games or characters.
- Do not run setup skills that rewrite CLAUDE.md or AGENTS.md (`/mattpocock-skills:setup-matt-pocock-skills`, `/setup-gbrain`, `/sync-gbrain`) unless asked.

## Which to use
Run a skill when the user asks or types it. Many only run when typed. gstack is set up to start `/office-hours`, `/review`, `/qa` and `/gstack-ship` on its own when a request matches; in this project, do not let it commit, push or ship unless asked.

| Need | Use |
| --- | --- |
| Challenge an idea or a plan | `/office-hours`, `/plan-eng-review`, `/mattpocock-skills:grill-me` |
| Understand code or a past decision | `/pstack:how`, `/pstack:why` |
| Hard bug or slowdown | `/mattpocock-skills:diagnosing-bugs` |
| Test-first work | `/mattpocock-skills:tdd` |
| Module and interface design | `/mattpocock-skills:codebase-design` |
| Review a diff | `/review` (gstack; **edits code** to fix serious findings unless you ask for review only) or `/mattpocock-skills:code-review` |
| Report bugs without editing | `/qa-only` |
| Rigorous end-to-end working style | `/pstack:poteto-mode` (**commits and opens ready pull requests** and takes other external actions without asking; only when the user types it, and the rules above still apply) |

## The LLM Wiki at ~/wiki
- Consult it when a task involves research or knowledge worth keeping. Start: `~/wiki/SCHEMA.md`, `~/wiki/index.md`, `grep "^## \[" ~/wiki/log.md | tail -5`.
- Cite the pages you use. Treat their claims as sourced, not as verified.
- Write only when the user asks, following `SCHEMA.md`: the source goes in `raw/` with its record, then pages, index and log.
- Never put secrets, personal data or confidential project material in the wiki.

## Preserving sources and project knowledge
- Project documentation goes in `ROADMAP.md` and CLAUDE.md.
- Record where a fact came from (URL or file) and the date.
- Reusable, sourced research belongs in `~/wiki`; offer to file it at the end of the task.

## SDK and API agents
- **`claude -p`** (without `--bare`) loads project skills, user skills, installed plugins and CLAUDE.md. `--bare` loads none of them automatically, and the docs say it will become the default for `-p`, so check the `init` message for what loaded.
- **Claude Agent SDK:** set `cwd` to this repository and `setting_sources=["user", "project"]` (TypeScript: `settingSources`), with `skills="all"`. Do not rely on installed plugins loading by themselves; pass them in `plugins=[{"type": "local", "path": "<absolute install path>"}]`. Install paths are listed in `~/.claude/plugins/installed_plugins.json`. Check the `init` message for what loaded.
- **Raw Messages API:** discovers nothing on disk. Your code must read the needed `SKILL.md` files into the prompt, or upload your own skills through the Skills API. Do not upload third-party packs without the owner's approval.
