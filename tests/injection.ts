// The plugin loads against a fake pstack install and injects the adapted
// mandate plus the Amp adapter on agent.start.
import { assert, ampApi, enterFixture, makeAmp, makeFixture, PLUGIN_URL, report } from './helpers.ts'

const fixture = makeFixture({ sheet: 'bug-fix: devin/swe-2-1-max\n' })
enterFixture(fixture)

const mock = makeAmp()
const { default: plugin } = await import(PLUGIN_URL)
assert(typeof plugin === 'function', 'default export is a function')
plugin(ampApi(mock) as never)

let checks = 0

assert(mock.agentStart, 'agent.start handler registered')
checks++

const injected = mock.agentStart!({ thread: { id: 'T-1' } }) as { message?: { content?: string; display?: boolean } } | undefined
assert(injected?.message?.content, 'agent.start returns a message')
checks++

const content = injected!.message!.content!
assert(content.includes('[pstack on Amp]'), 'content carries the Amp adapter')
checks++
assert(content.includes('poteto-mode'), 'content mentions poteto-mode')
checks++
const adapterAt = content.indexOf('[pstack on Amp]')
assert(adapterAt > 0, 'adapter follows the mandate')
checks++
const mandatePart = content.slice(0, adapterAt)
assert(!/pstack:[a-z]/.test(mandatePart), 'no pstack: prefix residue in the adapted mandate')
checks++
assert(injected!.message!.display === false, 'injection is hidden from the transcript')
checks++

// The fixture mandate has pstack:tdd, pstack:architect and others; adaptation
// must rewrite every one of them.
assert(content.includes('tdd'), 'adapted mandate keeps the bare skill name')
checks++
assert(!mandatePart.includes('pstack:tdd'), 'adapted mandate has no pstack:tdd')
checks++

fixture.cleanup()
report('injection', checks)
process.exit(0)
