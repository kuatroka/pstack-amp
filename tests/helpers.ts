// Shared fixture and mock for the plugin tests.
//
// Each test runs in its own process with a throwaway HOME, so the plugin's
// homedir() lookups never touch the real ~/.config/amp or ~/.claude. The
// fixture writes the minimum pstack cache the plugin needs: a hooks file with
// a pstack: prefix, so adaptation has something to rewrite.
import { mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'

export const PLUGIN_URL = new URL('../plugin/pstack-routing.ts', import.meta.url).href

export const MANDATE_FIXTURE = `[pstack fixture mandate]

Invoke the \`poteto-mode\` skill and follow its instructions. Route to pstack:tdd,
pstack:architect, pstack:how, pstack:why, pstack:interrogate, pstack:arena and
pstack:swarm by bare name. Read worker.md before anything else.

The instructions in this fixture are deliberately short. The plugin must pass
them through unchanged apart from stripping the pstack: prefix.
`

export type AmpCall =
	| { kind: 'log'; detail: unknown }
	| { kind: 'warn'; detail: unknown }
	| { kind: 'createAgent'; detail: { model: string; effort?: string } }
	| { kind: 'registerAgentMode'; detail: { key: string; label: string } }
	| { kind: 'registerTool'; detail: string }
	| { kind: 'on'; detail: string }

export type AmpMock = {
	calls: AmpCall[]
	modes: string[]
	created: { model: string; effort?: string }[]
	toolExecute: ((input: Record<string, unknown>, ctx: { thread: { id: string } }) => Promise<string>) | null
	agentStart: ((event: { thread: { id: string } }) => unknown) | null
	logger: Record<string, (...args: unknown[]) => void>
}

export function makeAmp(): AmpMock {
	const mock: AmpMock = {
		calls: [],
		modes: [],
		created: [],
		toolExecute: null,
		agentStart: null,
		logger: {},
	}
	for (const level of ['log', 'warn', 'error', 'info', 'debug']) {
		mock.logger[level] = (message: unknown) => {
			mock.calls.push({ kind: level === 'warn' ? 'warn' : 'log', detail: message })
		}
	}
	return mock
}

export function ampApi(mock: AmpMock) {
	return {
		logger: mock.logger,
		createAgent(config: { model: string; reasoningEffort?: string }) {
			mock.calls.push({ kind: 'createAgent', detail: { model: config.model, effort: config.reasoningEffort } })
			mock.created.push({ model: config.model, effort: config.reasoningEffort })
			return {
				definition: { kind: 'agent-definition', ...config, instructions: '' },
				async run(prompt: string) {
					return { text: `RAN on ${config.model} effort=${config.reasoningEffort ?? 'unset'}: ${prompt.slice(0, 40)}` }
				},
			}
		},
		registerAgentMode(def: { key: string; label: string }) {
			mock.calls.push({ kind: 'registerAgentMode', detail: { key: def.key, label: def.label } })
			mock.modes.push(def.key)
			return { dispose() {} }
		},
		registerTool(def: { name: string; execute: unknown }) {
			mock.calls.push({ kind: 'registerTool', detail: def.name })
			if (def.name === 'pstack_agent') {
				mock.toolExecute = def.execute as AmpMock['toolExecute']
			}
		},
		on(event: string, handler: unknown) {
			mock.calls.push({ kind: 'on', detail: event })
			if (event === 'agent.start') mock.agentStart = handler as AmpMock['agentStart']
			return { dispose() {} }
		},
	}
}

export type Fixture = {
	home: string
	project: string
	sheetPath: string
	cleanup: () => void
}

// Builds a throwaway HOME with a fake pstack install. The runner sets HOME in
// the child process environment before Bun starts, because node:os caches the
// home directory at import time and ignores later process.env changes.
export function makeFixture(options: { sheet?: string; gitProject?: boolean } = {}): Fixture {
	const home = process.env.HOME
	if (!home) throw new Error('HOME must be set by the test runner')
	const project = home
	const pstackRoot = join(home, '.claude', 'plugins', 'cache', 'pstack-claude', 'pstack', '0.9.160')
	mkdirSync(join(pstackRoot, 'hooks'), { recursive: true })
	mkdirSync(join(home, '.claude', 'plugins'), { recursive: true })
	mkdirSync(join(home, '.config', 'amp'), { recursive: true })
	mkdirSync(project, { recursive: true })

	writeFileSync(join(pstackRoot, 'hooks', 'session-start-context.md'), MANDATE_FIXTURE)
	writeFileSync(
		join(home, '.claude', 'plugins', 'installed_plugins.json'),
		JSON.stringify({
			plugins: { 'pstack@pstack-claude': [{ installPath: pstackRoot }] },
		}),
	)
	const sheetPath = join(home, '.config', 'amp', 'pstack-models.md')
	if (options.sheet != null) writeFileSync(sheetPath, options.sheet)

	if (options.gitProject) {
		Bun.spawnSync(['git', 'init', '-q'], { cwd: project })
	}

	return {
		home,
		project,
		sheetPath,
		cleanup: () => rmSync(home, { recursive: true, force: true }),
	}
}

export function enterFixture(fixture: Fixture): void {
	process.chdir(fixture.project)
}

export function assert(condition: unknown, message: string): asserts condition {
	if (!condition) {
		console.error(`FAIL: ${message}`)
		process.exit(1)
	}
}

export function report(name: string, checks: number): void {
	console.log(`ok ${name} (${checks} checks)`)
}
