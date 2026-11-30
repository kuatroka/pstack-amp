// The session hook can be switched off from the sheet or the environment.
import { writeFileSync } from 'node:fs'
import { assert, ampApi, enterFixture, makeAmp, makeFixture, PLUGIN_URL, report } from './helpers.ts'

const fixture = makeFixture({ sheet: 'bug-fix: devin/swe-2-1-max\n' })
enterFixture(fixture)

const mock = makeAmp()
const { default: plugin } = await import(PLUGIN_URL)
plugin(ampApi(mock) as never)

let checks = 0
const injected = mock.agentStart!({ thread: { id: 'T-a' } })
assert(injected !== undefined, 'hook on injects')
checks++

process.env.PSTACK_SESSION_HOOK = 'off'
assert(mock.agentStart!({ thread: { id: 'T-b' } }) === undefined, 'PSTACK_SESSION_HOOK=off suppresses injection')
checks++
delete process.env.PSTACK_SESSION_HOOK

writeFileSync(fixture.sheetPath, 'bug-fix: devin/swe-2-1-max\nsession hook: off\n')
assert(mock.agentStart!({ thread: { id: 'T-c' } }) === undefined, 'sheet session hook off suppresses injection')
checks++

writeFileSync(fixture.sheetPath, 'bug-fix: devin/swe-2-1-max\nsession hook: on\n')
assert(mock.agentStart!({ thread: { id: 'T-d' } }) !== undefined, 'restoring the sheet re-enables injection')
checks++

fixture.cleanup()
report('toggles', checks)
process.exit(0)
