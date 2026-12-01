# pstack model configuration (Amp)

Per-role model overrides for pstack skills running in Amp. Each pstack SKILL.md names its defaults in a Models section; the values here override those defaults for Amp only. This sheet is Amp's own: Claude Code reads `~/.claude/pstack-models.md` and never sees this file, and Amp never reads the Claude one. Delete a line to fall back to `inherit-parent`. A value of `inherit-parent` or `auto` runs that role on the parent session's model (dispatch through the Task tool, not pstack_agent). Amp model values use `provider/model` IDs as `amp plugins show-agent-options --json` lists them, such as `anthropic/claude-opus-5-5` or `openai/gpt-6-astra`. A model may carry a reasoning effort, as in `anthropic/claude-opus-5-5 @xhigh` (levels: none, minimal, low, medium, high, xhigh, max, where the model supports them); `default effort` sets the level for a value without one, and `session` leaves the effort unset; a model ID ending in an effort suffix, such as devin/swe-2-1-max, carries its effort in the ID and ignores the default. Panel roles take a comma-separated list, one subagent per entry. `session hook: off` stops the Amp plugin from injecting the poteto-mode mandate; any other value, or no line, leaves it on. Setting `PSTACK_SESSION_HOOK=off` in the environment also keeps the hook off. A project sheet at `.amp/pstack-models.md` in a repository root replaces this sheet inside that project. Edit this file and run `plugins: reload` (or wait for the next CLI thread) for model and effort changes to reach thread modes; the injection itself reads the sheet live on every turn.

feature, refactoring: devin/swe-2-1-max
bug-fix: devin/swe-2-1-max
perf-issue: devin/swe-2-1-max
hillclimb: devin/swe-2-1-max
judgment and prose: devin/swe-2-1-max
strongest judgment: openai/gpt-6.2-astra @xhigh
swarm workers: devin/swe-2-1-max
thermos reviewers: devin/swe-2-1-max
no-comments reviewer: devin/swe-2-1-max
arena runners: devin/gemini-4-neon-high, openai/gpt-6.2-astra @xhigh, engy/deepseek-v4.1-flash-1017(max), devin/swe-2-1-max
arena cross-judge pool: devin/gemini-4-neon-high, openai/gpt-6.2-astra @xhigh, engy/deepseek-v4.1-flash-1017(max), devin/swe-2-1-max
interrogate reviewers: devin/gemini-4-neon-high, openai/gpt-6.2-astra @xhigh, devin/swe-2-1-max, engy/deepseek-v4.1-flash-1017(max)

default effort: high
session hook: on
