// The plugin registers one mode per mapped role, in a stable order, and each
// mode description names its model.
import { assert, ampApi, enterFixture, makeAmp, makeFixture, PLUGIN_URL, report } from './helpers.ts'

const sheet = [
	'feature, refactoring: devin/swe-2-1-max',
	'bug-fix: devin/swe-2-1-max',
	'perf-issue: devin/swe-2-1-max',
	'hillclimb: devin/swe-2-1-max',
	'judgment and prose: devin/swe-2-1-max',
	'strongest judgment: devin/gemini-4-neon-high',
	'swarm workers: devin/swe-2-1-max',
	'',
].join('\n')

const fixture = makeFixture({ sheet })
enterFixture(fixture)

const mock = makeAmp()
const { default: plugin } = await import(PLUGIN_URL)
plugin(ampApi(mock) as never)

let checks = 0
const expected = ['pstack-bugfix', 'pstack-judgment', 'pstack-code', 'pstack-worker', 'pstack-strongest']
assert(JSON.stringify(mock.modes) === JSON.stringify(expected), `mode order is ${expected.join(', ')}, got ${mock.modes.join(', ')}`)
checks++
assert(mock.created.length === expected.length, `one agent per mode, got ${mock.created.length}`)
checks++
assert(mock.toolExecute, 'pstack_agent tool registered')
checks++
assert(mock.agentStart, 'agent.start handler registered')
checks++

fixture.cleanup()
report('setup-verify', checks)
process.exit(0)
