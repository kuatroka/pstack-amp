// Panel roles dispatch per entry, and the tool rejects bad selections.
import { assert, ampApi, enterFixture, makeAmp, makeFixture, PLUGIN_URL, report } from './helpers.ts'

const sheet = [
	'arena runners: devin/gemini-4-neon-high, devin/gpt-6-2-astra-high, engy/deepseek-v4.1-flash-1017(max)',
	'arena cross-judge pool: devin/gemini-4-neon-high, devin/gpt-6-2-astra-high, engy/deepseek-v4.1-flash-1017(max), devin/opus-5-5-high',
	'interrogate reviewers: devin/gemini-4-neon-high, devin/gpt-6-2-sol-max, devin/swe-2-1-max, engy/deepseek-v4.1-flash-1017(max)',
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

const lineups: Record<string, string[]> = {
	'arena runners': [
		'devin/gemini-4-neon-high',
		'devin/gpt-6-2-astra-high',
		'engy/deepseek-v4.1-flash-1017(max)',
	],
	'arena cross-judge pool': [
		'devin/gemini-4-neon-high',
		'devin/gpt-6-2-astra-high',
		'engy/deepseek-v4.1-flash-1017(max)',
		'devin/opus-5-5-high',
	],
	'interrogate reviewers': [
		'devin/gemini-4-neon-high',
		'devin/gpt-6-2-sol-max',
		'devin/swe-2-1-max',
		'engy/deepseek-v4.1-flash-1017(max)',
	],
}
for (const [role, lineup] of Object.entries(lineups)) {
	for (const [index, want] of lineup.entries()) {
		const entry = index + 1
		const out = await dispatch({ role, entry, prompt: 'probe' })
		assert(
			mock.created[0]?.model === want,
			`${role} entry ${entry} routes to ${want}, got ${mock.created[0]?.model}`,
		)
		assert(mock.created[0]?.effort === undefined, `${role} entry ${entry} sets no explicit effort`)
		assert(typeof out === 'string', `${role} entry ${entry} returns a string`)
		checks += 3
	}
}

const extra = await dispatch({ role: 'arena cross-judge pool', entry: 4, prompt: 'probe' })
assert(mock.created[0]?.model === 'devin/opus-5-5-high', 'cross-judge entry 4 routes to opus-5-5-high')
checks++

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
