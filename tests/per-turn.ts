// Every agent.start event injects, for the same thread and across threads.
import { assert, ampApi, enterFixture, makeAmp, makeFixture, PLUGIN_URL, report } from './helpers.ts'

const fixture = makeFixture({ sheet: 'bug-fix: devin/swe-2-1-max\n' })
enterFixture(fixture)

const mock = makeAmp()
const { default: plugin } = await import(PLUGIN_URL)
plugin(ampApi(mock) as never)

let checks = 0
const start = () => mock.agentStart!({ thread: { id: 'T-x' } }) as { message?: { content?: string } } | undefined

const first = start()
assert(typeof first?.message?.content === 'string', 'turn 1 injects')
checks++
const second = start()
assert(typeof second?.message?.content === 'string', 'turn 2 on the same thread injects')
checks++
const third = start()
assert(typeof third?.message?.content === 'string', 'turn 3 on the same thread injects')
checks++

const other = mock.agentStart!({ thread: { id: 'T-y' } }) as { message?: { content?: string } } | undefined
assert(typeof other?.message?.content === 'string', 'a new thread injects')
checks++
assert(first!.message!.content!.includes('appended to every turn'), 'the adapter states the per-turn behavior')
checks++

fixture.cleanup()
report('per-turn', checks)
process.exit(0)
