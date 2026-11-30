// The shipped adapter text and the plugin's embedded fallback must agree on
// the facts that matter: bare skill names and the per-turn behavior.
import { readFileSync } from 'node:fs'
import { assert, report } from './helpers.ts'

const adapter = readFileSync(new URL('../config/pstack-amp-tools.md', import.meta.url), 'utf8')
const plugin = readFileSync(new URL('../plugin/pstack-routing.ts', import.meta.url), 'utf8')

let checks = 0
assert(adapter.includes('[pstack on Amp]'), 'adapter names the runtime')
checks++
assert(adapter.includes('appended to every turn'), 'adapter states per-turn injection')
checks++
const adapterRefs = adapter.match(/pstack:[a-z<][a-z0-9-]*/g) ?? []
assert(
	JSON.stringify(adapterRefs.sort()) === JSON.stringify(['pstack:<name', 'pstack:poteto-agent']),
	`adapter has only the two explanatory pstack: references, got ${adapterRefs.join(', ')}`,
)
checks++

const embedded = plugin.match(/const AMP_ADAPTER = `([\s\S]*?)`/)
assert(embedded, 'plugin has an embedded adapter fallback')
checks++
assert(embedded![1].trim() === adapter.trim(), 'embedded fallback matches config/pstack-amp-tools.md')
checks++

const skillNames = ['poteto-mode', 'tdd', 'architect', 'how', 'why', 'interrogate', 'swarm', 'arena']
for (const name of skillNames) {
	assert(adapter.includes(name), `adapter names ${name}`)
	checks++
}

report('residue', checks)
process.exit(0)
