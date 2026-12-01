// Panel roles dispatch per entry, and the tool rejects bad selections.
import { assert, ampApi, enterFixture, makeAmp, makeFixture, PLUGIN_URL, report } from './helpers.ts'

const sheet = [
	'arena runners: devin/gemini-4-neon-high, openai/gpt-6.2-astra @xhigh, engy/deepseek-v4.1-flash-1017(max), devin/swe-2-1-max',
	'arena cross-judge pool: devin/gemini-4-neon-high, openai/gpt-6.2-astra @xhigh, engy/deepseek-v4.1-flash-1017(max), devin/swe-2-1-max',
	'interrogate reviewers: devin/gemini-4-neon-high, openai/gpt-6.2-astra @xhigh, devin/swe-2-1-max, engy/deepseek-v4.1-flash-1017(max)',
	'bug-fix: devin/swe-2-1-max',
	'',
].join('\n')

const fixture = makeFixture({ sheet })
enterFixture(fixture)

const mock = makeAmp()
const { default: plugin } = await import(PLUGIN_URL)
plugin(ampApi(mock) as never)

const ctx = { thread: { id: 'T-panel' } }
let checks = 0

async function dispatch(input: Record<string, unknown>) {
	mock.created.length = 0
	return mock.toolExecute!(input, ctx)
}

assert(mock.toolExecute, 'pstack_agent tool registered')
checks++

// Entries carry either the expected model alone (effort-encoded IDs take no
// effort parameter) or [model, effort] for internal models with an @level.
const lineups: Record<string, (string | [string, string])[]> = {
	'arena runners': [
		'devin/gemini-4-neon-high',
		['openai/gpt-6.2-astra', 'xhigh'],
		'engy/deepseek-v4.1-flash-1017(max)',
		'devin/swe-2-1-max',
	],
	'arena cross-judge pool': [
		'devin/gemini-4-neon-high',
		['openai/gpt-6.2-astra', 'xhigh'],
		'engy/deepseek-v4.1-flash-1017(max)',
		'devin/swe-2-1-max',
	],
	'interrogate reviewers': [
		'devin/gemini-4-neon-high',
		['openai/gpt-6.2-astra', 'xhigh'],
		'devin/swe-2-1-max',
		'engy/deepseek-v4.1-flash-1017(max)',
	],
}
for (const [role, lineup] of Object.entries(lineups)) {
	for (const [index, spec] of lineup.entries()) {
		const entry = index + 1
		const [wantModel, wantEffort] = Array.isArray(spec) ? spec : [spec, undefined]
		const out = await dispatch({ role, entry, prompt: 'probe' })
		assert(
			mock.created[0]?.model === wantModel,
			`${role} entry ${entry} routes to ${wantModel}, got ${mock.created[0]?.model}`,
		)
		assert(
			mock.created[0]?.effort === wantEffort,
			`${role} entry ${entry} effort ${wantEffort ?? 'unset'}, got ${mock.created[0]?.effort ?? 'unset'}`,
		)
		assert(typeof out === 'string', `${role} entry ${entry} returns a string`)
		checks += 3
	}
}

const extra = await dispatch({ role: 'arena cross-judge pool', entry: 5, prompt: 'probe' })
assert(extra.includes('out of range'), 'cross-judge entry 5 is rejected, pool has 4 entries')
checks++

const seat4 = await dispatch({ role: 'arena cross-judge pool', entry: 4, prompt: 'probe' })
assert(mock.created[0]?.model === 'devin/swe-2-1-max', 'cross-judge entry 4 routes to swe-2-1-max')
assert(mock.created[0]?.effort === undefined, 'cross-judge entry 4 sets no explicit effort')
checks += 2

const outOfRange = await dispatch({ role: 'interrogate reviewers', entry: 5, prompt: 'probe' })
assert(outOfRange.includes('4 sheet entries') && outOfRange.includes('out of range'), 'entry 5 is rejected with the entry count')
checks++

const missingEntry = await dispatch({ role: 'arena runners', prompt: 'probe' })
assert(missingEntry.includes('needs the entry parameter'), 'panel role without entry is rejected')
checks++

const singleWithEntry = await dispatch({ role: 'bug-fix', entry: 1, prompt: 'probe' })
assert(singleWithEntry.includes('takes no entry parameter'), 'single role rejects an entry')
checks++

const unknown = await dispatch({ role: 'nonexistent-role', prompt: 'probe' })
assert(unknown.includes('Unknown role'), 'unknown role is rejected')
checks++

const emptyPrompt = await dispatch({ role: 'bug-fix', prompt: '   ' })
assert(emptyPrompt === 'Missing prompt.', 'empty prompt is rejected')
checks++

fixture.cleanup()
report('panel-dispatch', checks)
process.exit(0)
