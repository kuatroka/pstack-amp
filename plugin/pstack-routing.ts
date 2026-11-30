// @amp-agent-mode {"key":"pstack-bugfix","label":"pstack bugfix","color":"#dc2626"}
// @amp-agent-mode {"key":"pstack-judgment","label":"pstack judgment","color":"#7c3aed"}
// @amp-agent-mode {"key":"pstack-code","label":"pstack code","color":"#2563eb"}
// @amp-agent-mode {"key":"pstack-worker","label":"pstack worker","color":"#0891b2"}
// @amp-agent-mode {"key":"pstack-strongest","label":"pstack strongest","color":"#b45309"}
//
// pstack routing for Amp. Injects the poteto-mode mandate once per thread,
// resolves pstack roles to Amp models through the Amp sheet, registers a
// thread mode per role, and exposes the pstack_agent tool for role-based
// subagent dispatch. Content updates arrive through Claude Code's plugin
// updates: this plugin reads the mandate and skills from the active cache
// version at runtime. Never edit pstack files in the cache; edit the sheet
// at ~/.config/amp/pstack-models.md, or a project sheet at .amp/pstack-models.md.

import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { execSync } from 'node:child_process'
import type { PluginAPI } from '@ampcode/plugin'

export const description =
	'pstack routing for Amp: injects the poteto-mode mandate, maps pstack roles to Amp models, and adds pstack thread modes and role dispatch.'

// ---------- roles ----------

const SINGLE_ROLES = [
	'feature, refactoring',
	'bug-fix',
	'perf-issue',
	'hillclimb',
	'judgment and prose',
	'strongest judgment',
	'swarm workers',
	'thermos reviewers',
	'no-comments reviewer',
] as const

const PANEL_ROLES = ['arena runners', 'arena cross-judge pool', 'interrogate reviewers'] as const

const MODE_BY_ROLE: Record<string, { key: string; label: string; color: string; what: string }> = {
	'bug-fix': {
		key: 'pstack-bugfix',
		label: 'pstack bugfix',
		color: '#dc2626',
		what: 'pstack bug-fix role: root-cause debugging on the sheet model. Use when starting a thread for a bug whose cause is unknown.',
	},
	'judgment and prose': {
		key: 'pstack-judgment',
		label: 'pstack judgment',
		color: '#7c3aed',
		what: 'pstack judgment and prose role: careful writing and judgment calls on the sheet model. Use for reviews, explanations, and design prose.',
	},
	'feature, refactoring': {
		key: 'pstack-code',
		label: 'pstack code',
		color: '#2563eb',
		what: 'pstack feature/refactoring role: implementation work on the sheet model. Use for feature and refactoring threads.',
	},
	'swarm workers': {
		key: 'pstack-worker',
		label: 'pstack worker',
		color: '#0891b2',
		what: 'pstack swarm workers role: fast mechanical execution on the sheet model. Use for sweeps and routine parallel work.',
	},
	'strongest judgment': {
		key: 'pstack-strongest',
		label: 'pstack strongest',
		color: '#b45309',
		what: 'pstack strongest judgment role: the strongest sheet model for the hardest calls. Use only when the user names it or two xhigh runs failed their check.',
	},
}

const EFFORT_LEVELS = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'] as const
type Effort = (typeof EFFORT_LEVELS)[number]

// ---------- text decoding and sheet parsing ----------

function decodeText(path: string): string | null {
	try {
		const bytes = readFileSync(path)
		if (bytes[0] === 0xff && bytes[1] === 0xfe) {
			return new TextDecoder('utf-16le').decode(bytes.subarray(2))
		}
		return bytes.toString('utf8').replace(/^﻿/, '')
	} catch {
		return null
	}
}

type RoleValue = { entries: { model: string; effort?: Effort }[] }

type Sheet = {
	roles: Map<string, RoleValue>
	defaultEffort: Effort | 'session'
	sessionHook: 'on' | 'off' | null
	path: string | null
	warnings: string[]
}

function parseEffort(raw: string): Effort | undefined {
	return (EFFORT_LEVELS as readonly string[]).includes(raw) ? (raw as Effort) : undefined
}

function parseSheetText(text: string, path: string, warnings: string[]): Sheet {
	const roles = new Map<string, RoleValue>()
	let defaultEffort: Effort | 'session' = 'session'
	let sessionHook: 'on' | 'off' | null = null
	for (const rawLine of text.split(/\r?\n/)) {
		const line = rawLine.trim()
		if (!line || line.startsWith('#')) continue
		const match = line.match(/^([a-z][a-z0-9 ,-]*[a-z0-9]):\s*(.+)$/i)
		if (!match) continue
		const role = match[1].trim()
		const rest = match[2].trim()
		if (role === 'default effort') {
			if (rest === 'session') defaultEffort = 'session'
			else {
				const e = parseEffort(rest)
				if (e) defaultEffort = e
				else warnings.push(`unknown default effort '${rest}'`)
			}
			continue
		}
		if (role === 'session hook') {
			sessionHook = rest === 'off' ? 'off' : 'on'
			continue
		}
		const entries: { model: string; effort?: Effort }[] = []
		for (const part of rest.split(',')) {
			const piece = part.trim()
			if (!piece) continue
			const em = piece.match(/^(.+?)\s+@([a-z]+)$/)
			if (em) {
				const e = parseEffort(em[2])
				if (!e) warnings.push(`unknown effort '@${em[2]}' on ${role}`)
				entries.push({ model: em[1].trim(), effort: e })
			} else {
				entries.push({ model: piece })
			}
		}
		if (entries.length) roles.set(role, { entries })
	}
	return { roles, defaultEffort, sessionHook, path, warnings }
}

function emptySheet(): Sheet {
	return { roles: new Map(), defaultEffort: 'session', sessionHook: null, path: null, warnings: [] }
}

function userSheetPath(): string {
	return join(homedir(), '.config', 'amp', 'pstack-models.md')
}

// Project sheet wins over the user sheet, like pstack's own per-runtime
// rule. Amp exposes no per-thread working directory to plugins, so the
// project sheet resolves against the plugin host's own cwd, which covers the
// common case of the Amp CLI or desktop app serving one checkout. When the
// host runs elsewhere the user sheet applies, and project behavior can still
// be forced per repo with .amp/plugins/ project plugins.
// Cache the repo root briefly: loadSheet runs on every first turn and every
// pstack_agent dispatch, and the host's repo cannot change faster than this.
let repoRootCache: { at: number; root: string | null } = { at: 0, root: null }

function hostRepoRoot(): string | null {
	const now = Date.now()
	if (now - repoRootCache.at < 30_000) return repoRootCache.root
	let root: string | null = null
	try {
		root = execSync('git rev-parse --show-toplevel', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || null
	} catch {
		root = null
	}
	repoRootCache = { at: now, root }
	return root
}

function loadSheet(): Sheet {
	const root = hostRepoRoot()
	if (root) {
		const projectPath = join(root, '.amp', 'pstack-models.md')
		const projectText = decodeText(projectPath)
		if (projectText != null) return parseSheetText(projectText, projectPath, [])
	}
	const userPath = userSheetPath()
	const userText = decodeText(userPath)
	if (userText != null) return parseSheetText(userText, userPath, [])
	return emptySheet()
}

// ---------- pstack cache location ----------

// Claude Code's plugin cache is the single source of pstack content. The
// active version is the installPath of installed_plugins.json when present,
// else the newest version directory. Returns null when pstack is not
// installed for Claude Code at all.
function resolvePstackRoot(): string | null {
	const cacheRoot = join(homedir(), '.claude', 'plugins')
	try {
		const installed = JSON.parse(readFileSync(join(cacheRoot, 'installed_plugins.json'), 'utf8')) as {
			plugins?: Record<string, { installPath?: string }[]>
		}
		const entries = installed.plugins?.['pstack@pstack-claude']
		const path = entries?.[0]?.installPath
		if (path && existsSync(join(path, 'hooks', 'session-start-context.md'))) return path
	} catch {
		// fall through to the cache scan
	}
	try {
		const base = join(cacheRoot, 'cache', 'pstack-claude', 'pstack')
		const versions = readdirSync(base)
			.filter((d) => /^\d+\.\d+\.\d+$/.test(d))
			.sort((a, b) => cmpVersion(b, a))
		for (const v of versions) {
			const candidate = join(base, v)
			if (existsSync(join(candidate, 'hooks', 'session-start-context.md'))) return candidate
		}
	} catch {
		// no cache at all
	}
	return null
}

function cmpVersion(a: string, b: string): number {
	const pa = a.split('.').map(Number)
	const pb = b.split('.').map(Number)
	for (let i = 0; i < 3; i++) {
		if (pa[i] !== pb[i]) return pa[i] - pb[i]
	}
	return 0
}

// ---------- mandate ----------

function readMandate(root: string): string | null {
	const text = decodeText(join(root, 'hooks', 'session-start-context.md'))
	if (text == null) return null
	return text.trim()
}

// Amp loads the same skills by bare name. Rewrite Claude's plugin prefix so
// the injected text names the invocations Amp actually accepts.
function adaptMandate(mandate: string): string {
	return mandate.replace(/pstack:([a-z][a-z0-9-]*)/g, '$1')
}

const AMP_ADAPTER = `[pstack on Amp]
You are running pstack skills inside Amp, not Claude Code. The skills are written for Claude Code; apply these translations.

- Invoke skills by bare name with Amp's skill tool: poteto-mode, tdd, architect, how, why, interrogate, swarm, arena. The Claude form pstack:<name> is not an Amp invocation; strip the prefix.
- Skill files live under the pstack plugin cache. When a skill references a relative file such as ../<name>/SKILL.md or references/<file>, read it with Amp's file tools at the absolute path inside the cache directory given in the skill's base directory note.
- Where a skill dispatches the Claude Agent tool or names subagent_type such as pstack:poteto-agent or general-purpose: for same-model work use Amp's Task tool and include the role instructions in its brief. Where the role maps to a different model or effort, use the pstack_agent plugin tool with the role name; it dispatches a dedicated Amp agent on that role's model. Never pass Claude model aliases (opus, sonnet, fable, haiku) anywhere; Amp models use provider/model IDs.
- Role-to-model mapping lives in the Amp sheet at ~/.config/amp/pstack-models.md (project override: .amp/pstack-models.md in the repo root). A role value of inherit-parent or auto means: use Task on the session model. A line naming an Amp model ID or an effort suffix @<level> means: dispatch through pstack_agent.
- run_in_background maps to Task with mode async. Parallel review panels map to parallel async Task calls, or to parallel pstack_agent calls when the panel entries name distinct models: pass the panel role (arena runners, arena cross-judge pool, interrogate reviewers) with entry 1 for the first sheet entry, entry 2 for the second, and so on, one pstack_agent call per seat.
- AskUserQuestion maps to Amp's ask_user_choice. TodoWrite or TaskCreate/TaskUpdate maps to an uncommitted Markdown checklist (todo.md) in the work directory, since Amp has no task-tracking tool.
- Where poteto-mode requires worker.md as a subagent's first read, include its absolute cache path in the Task brief.
- Scripts under the plugin, written as <plugin>/skills/<name>/<path>, run by their absolute cache path with bun or node as the script shebang names.
- Claude Code's hook fires once per session; in Amp this injection is appended to every turn, so the routing mandate stays present as the transcript grows. Routing state does not persist across threads.
- Amp does not read CLAUDE.md; project instructions live in AGENTS.md. Do not write pstack state into .claude/ paths for Amp's benefit; the Amp sheet is the only pstack configuration Amp reads.
- Amp delegates long-running independent work to child threads with create_thread, which accepts an agent_mode. The pstack thread modes (pstack-bugfix, pstack-judgment, pstack-code, pstack-worker, pstack-strongest) run a whole thread on the role's sheet model; prefer them over pstack_agent for work that should keep its own context.`

// The adapter ships in the plugin as a fallback, but the editable copy is
// ~/.config/amp/pstack-amp-tools.md, mirroring how omp-tools.md exists per
// runtime upstream. Editing the file beats editing this constant; a missing
// or empty file falls back to the embedded text.
function readAdapter(): string {
	const path = join(homedir(), '.config', 'amp', 'pstack-amp-tools.md')
	const text = decodeText(path)
	if (text != null && text.trim()) return text.trim()
	return AMP_ADAPTER
}

// ---------- model resolution ----------

function isModelId(model: string): boolean {
	return /^[a-z0-9][a-z0-9._-]*\/\S+$/i.test(model) && !/\s/.test(model)
}

function isAlias(model: string): boolean {
	return model === 'inherit-parent' || model === 'auto'
}

type ResolvedRole = {
	model: string | null // null means inherit the parent session model
	effort?: Effort
}

function resolveRole(sheet: Sheet, role: string): ResolvedRole {
	return resolveEntry(sheet, role, 0)
}

// Model IDs ending in an effort suffix, such as the devin bridge modes
// (devin/swe-2-1-max, devin/gemini-4-neon-high) or the router effort form
// (engy/deepseek-v4.1-flash-1017(max)), carry their effort in the ID
// itself: the upstream request is built with that level. Such a model
// takes no reasoningEffort parameter, and the sheet's default effort must
// not apply on top of it, or a default of high would silently demote a
// max-encoded model. An explicit @level in the sheet still wins, since the
// user wrote it on purpose.
function idCarriesEffort(model: string): boolean {
	return /-(none|minimal|low|medium|high|xhigh|max)$/.test(model) || /\((none|minimal|low|medium|high|xhigh|max)\)$/.test(model)
}

// index is 0-based into the role's entry list. Panel roles select per entry;
// single roles always use index 0.
function resolveEntry(sheet: Sheet, role: string, index: number): ResolvedRole {
	const value = sheet.roles.get(role)
	const entry = value?.entries[index]
	if (!entry || isAlias(entry.model)) {
		return { model: null, effort: entry?.effort }
	}
	if (!isModelId(entry.model)) {
		return { model: null, effort: entry.effort }
	}
	if (entry.effort) {
		return { model: entry.model, effort: entry.effort }
	}
	if (idCarriesEffort(entry.model)) {
		return { model: entry.model }
	}
	const effort = sheet.defaultEffort === 'session' ? undefined : sheet.defaultEffort
	return { model: entry.model, effort }
}

function entryCount(sheet: Sheet, role: string): number {
	return sheet.roles.get(role)?.entries.length ?? 0
}

function sessionHookEnabled(sheet: Sheet): boolean {
	if (process.env.PSTACK_SESSION_HOOK === 'off') return false
	if (sheet.sessionHook === 'off') return false
	return true
}

// ---------- plugin ----------

export default function (amp: PluginAPI) {
	const root = resolvePstackRoot()
	const sheet = loadSheet()
	const warnings: string[] = [...sheet.warnings]

	if (!root) {
		warnings.push('pstack is not installed for Claude Code; routing injection disabled')
		amp.logger.warn('pstack cache not found; mandate injection disabled')
	}

	// --- thread modes, one per mapped role ---
	for (const [role, mode] of Object.entries(MODE_BY_ROLE)) {
		const resolved = resolveRole(sheet, role)
		if (!resolved.model) {
			amp.logger.log(`mode ${mode.key}: role '${role}' inherits the parent model, no mode registered`)
			continue
		}
		try {
			const agent = amp.createAgent({
				model: resolved.model as never,
				instructions: [
					'You are running a pstack role thread in Amp.',
					'Invoke the poteto-mode skill and follow its instructions for the task at hand.',
					'Read the pstack-on-Amp translations in the first injected message before following any pstack skill.',
				].join(' '),
				reasoningEffort: resolved.effort,
				display: { label: mode.label, color: mode.color },
			})
			amp.registerAgentMode({
				key: mode.key,
				label: mode.label,
				description: `${mode.what} Model: ${resolved.model}${resolved.effort ? ` @${resolved.effort}` : ''}. Configure in ~/.config/amp/pstack-models.md.`,
				color: mode.color,
				agent: agent.definition,
			})
		} catch (error) {
			warnings.push(`mode ${mode.key}: ${(error as Error).message}`)
			amp.logger.warn(`failed to register ${mode.key}: ${(error as Error).message}`)
		}
	}

	// --- role dispatch tool ---
	const ALL_ROLES = [...SINGLE_ROLES, ...PANEL_ROLES] as const
	amp.registerTool({
		name: 'pstack_agent',
		description:
			"Dispatch a pstack role subagent on the model and effort the Amp pstack sheet assigns to that role, such as 'bug-fix', 'judgment and prose', or 'swarm workers'. Use instead of Task when the role's sheet line names a model other than the parent session's. For inherit-parent roles use Task instead. Panel roles (arena runners, arena cross-judge pool, interrogate reviewers) take the entry number to pick which sheet entry runs: one pstack_agent call per runner seat, each with its own entry. Returns the subagent's final message.",
		inputSchema: {
			type: 'object',
			properties: {
				role: {
					type: 'string',
					description: `The pstack role: ${ALL_ROLES.join(', ')}.`,
				},
				entry: {
					type: 'number',
					description:
						'Panel roles only: 1-based index into the role\'s comma-separated sheet entries, picking which runner or reviewer this dispatch covers. Omit for single roles.',
				},
				prompt: {
					type: 'string',
					description: 'The full brief for the subagent, as a Task brief would be written.',
				},
			},
			required: ['role', 'prompt'],
		},
		async execute(input, ctx) {
			const role = typeof input.role === 'string' ? input.role.trim() : ''
			const prompt = typeof input.prompt === 'string' ? input.prompt : ''
			if (!prompt.trim()) return 'Missing prompt.'
			if (!(ALL_ROLES as readonly string[]).includes(role)) {
				return `Unknown role '${role}'. Expected one of: ${ALL_ROLES.join(', ')}.`
			}
			const isPanel = (PANEL_ROLES as readonly string[]).includes(role)
			const rawEntry = typeof input.entry === 'number' ? input.entry : undefined
			const liveSheet = loadSheet()
			let index = 0
			if (isPanel) {
				if (rawEntry == null) {
					return `Panel role '${role}' needs the entry parameter: one pstack_agent call per seat, entry 1 through ${entryCount(liveSheet, role)} on the current sheet.`
				}
				index = Math.floor(rawEntry) - 1
				if (index < 0 || index >= entryCount(liveSheet, role)) {
					return `Panel role '${role}' has ${entryCount(liveSheet, role)} sheet entries; entry ${rawEntry} is out of range.`
				}
			} else if (rawEntry != null) {
				return `Role '${role}' is a single role and takes no entry parameter.`
			}
			const resolved = resolveEntry(liveSheet, role, index)
			if (!resolved.model) {
				return `Role '${role}'${isPanel ? ` entry ${rawEntry}` : ''} resolves to inherit-parent; use the Task tool instead of pstack_agent.`
			}
			try {
				const agent = amp.createAgent({
					model: resolved.model as never,
					reasoningEffort: resolved.effort,
				})
				const result = await agent.run(prompt, {
					parentThreadID: ctx.thread.id,
					timeoutMs: 20 * 60 * 1000,
				})
				return result.text
			} catch (error) {
				return `pstack_agent failed for role '${role}'${isPanel ? ` entry ${rawEntry}` : ''} on ${resolved.model}: ${(error as Error).message}`
			}
		},
	})

	// --- mandate injection on every turn ---
	// pstack's design intent is continuous presence: Cursor's custom modes keep
	// poteto-mode "in context every turn", OMP re-injects before every agent
	// start, and Claude Code re-injects after every compaction, because
	// instructions attached once fade as the transcript fills. Amp has no
	// system-prompt hook, so each turn carries the mandate and adapter
	// appended to the user message, at the cost of one copy per turn in the
	// transcript. That is the original plugin's trade-off, chosen over the
	// fade.
	amp.on('agent.start', () => {
		if (!root) return
		const liveSheet = loadSheet()
		if (!sessionHookEnabled(liveSheet)) return
		const mandate = readMandate(root)
		if (!mandate) return
		const content = `${adaptMandate(mandate)}\n\n${readAdapter()}`
		return { message: { content, display: false } }
	})

	// --- surface configuration problems once per load ---
	if (warnings.length) {
		amp.logger.warn(`pstack-routing loaded with warnings: ${warnings.join('; ')}`)
	}
	amp.logger.log(
		`pstack-routing loaded: cache ${root ?? 'missing'}, sheet ${sheet.path ?? 'none'}, hook ${sessionHookEnabled(sheet) ? 'on' : 'off'}`,
	)
}
