// Role resolution: explicit @effort, effort-in-id, default effort, and
// inherit-parent aliases.
import { assert, ampApi, enterFixture, makeAmp, makeFixture, PLUGIN_URL, report } from './helpers.ts'

const sheet = [
	'strongest judgment: devin/gemini-4-neon-high',
	'bug-fix: devin/swe-2-1-max',
	'judgment and prose: anthropic/claude-opus-5-5 @xhigh',
	'feature, refactoring: anthropic/claude-opus-5-5',
	'perf-issue: inherit-parent',
	'default effort: high',
	'',
].join('\n')

const fixture = makeFixture({ sheet })
enterFixture(fixture)

const mock = makeAmp()
const { default: plugin } = await import(PLUGIN_URL)
plugin(ampApi(mock) as never)

let checks = 0
const modelFor = (model: string) => mock.created.find((agent) => agent.model === model)

assert(modelFor('devin/swe-2-1-max')?.effort === undefined, 'effort-in-id model carries no explicit effort')
checks++
assert(modelFor('devin/gemini-4-neon-high')?.effort === undefined, 'neon high carries no explicit effort')
checks++
const opus = mock.created.filter((agent) => agent.model === 'anthropic/claude-opus-5-5')
assert(
	opus.some((agent) => agent.effort === 'high'),
	'default effort applies to a plain model',
)
checks++
assert(
	opus.some((agent) => agent.effort === 'xhigh'),
	'explicit @xhigh wins over the default',
)
checks++

assert(!mock.modes.includes('pstack-strongest') || modelFor('devin/gemini-4-neon-high'), 'strongest mode registers on its sheet model')
checks++

const inherited = await mock.toolExecute!({ role: 'perf-issue', prompt: 'probe' }, { thread: { id: 'T-1' } })
assert(inherited.includes('inherit-parent') && inherited.includes('Task tool'), 'inherit-parent role tells the caller to use Task')
checks++

const dispatched = await mock.toolExecute!({ role: 'strongest judgment', prompt: 'probe' }, { thread: { id: 'T-1' } })
assert(dispatched.includes('devin/gemini-4-neon-high'), 'strongest judgment dispatches on its sheet model')
checks++

fixture.cleanup()
report('strongest', checks)
process.exit(0)
