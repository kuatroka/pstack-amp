# pstack-amp

pstack routing for [Amp](https://ampcode.com). The plugin injects the pstack mandate into every Amp turn, maps pstack roles to Amp models through a sheet, registers a thread mode per role, and exposes the `pstack_agent` tool for role-based subagent dispatch.

This repo is the source of truth for the Amp side. pstack itself stays in the Claude Code plugin cache and updates there; only the Amp glue lives here.

## Layout

| Path | Purpose |
|---|---|
| `plugin/pstack-routing.ts` | the Amp plugin |
| `plugin/install.sh` | copies the plugin and configs into `~/.config/amp/` |
| `config/pstack-models.md` | role-to-model sheet, the live copy is `~/.config/amp/pstack-models.md` |
| `config/pstack-amp-tools.md` | Amp adaptation text appended after the mandate |
| `tests/` | one process per test, each with a throwaway HOME |

## Install

```sh
sh plugin/install.sh
```

Then reload Amp plugins (`plugins: reload`, or wait for the next CLI thread). `AMP_CONFIG_DIR` overrides the destination.

## Configure

Edit `config/pstack-models.md` here, or the live copy at `~/.config/amp/pstack-models.md`. A project sheet at `.amp/pstack-models.md` in a repo root wins over the user sheet. Sheet syntax:

```
bug-fix: devin/swe-2-1-max
judgment and prose: anthropic/claude-opus-5-5 @xhigh
arena runners: devin/gemini-4-neon-high, openai/gpt-6.2-astra @xhigh, engy/deepseek-v4.1-flash-1017(max)
default effort: high
session hook: on
```

A model ID that ends in an effort suffix (`-max`, `(max)`) carries its effort and gets no separate `reasoningEffort`. A plain model takes the sheet's default effort. `inherit-parent` runs the role on the parent session model.

Set `session hook: off` or `PSTACK_SESSION_HOOK=off` to stop mandate injection.

## Test

```sh
bun run test
```

Each test file runs in its own process with a temporary HOME and a fake pstack cache, so tests never read or write the real `~/.config/amp` or `~/.claude`.

## How it works

- `resolvePstackRoot()` finds the active pstack install in the Claude Code plugin cache and reads `hooks/session-start-context.md` from it at runtime.
- `adaptMandate()` strips the `pstack:` prefix so skill names match what Amp accepts.
- `agent.start` re-reads the sheet on every turn and returns the mandate plus the adapter, hidden from the transcript.
- Modes and the `pstack_agent` tool resolve through the same sheet, so one edit changes both.

## Provenance

The plugin started as a live file in `~/.config/amp/plugins/` with no source repo. The tests started as scratch scripts in another project's `.amp/in/` folder. This repo is their home.
