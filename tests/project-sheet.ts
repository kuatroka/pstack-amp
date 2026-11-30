// A project sheet at <repo>/.amp/pstack-models.md wins over the user sheet,
// including its session hook and role models.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { assert, ampApi, enterFixture, makeAmp, makeFixture, PLUGIN_URL, report } from './helpers.ts'

const fixture = makeFixture({
	sheet: 'bug-fix: devin/swe-2-1-max\n',
	gitProject: true,
})
enterFixture(fixture)
mkdirSync(join(fixture.home, '.amp'), { recursive: true })
writeFileSync(
	join(fixture.home, '.amp', 'pstack-models.md'),
	['# project sheet', 'bug-fix: zhipuai/glm-5.3', 'session hook: off', ''].join('\n'),
)

const mock = makeAmp()
const { default: plugin } = await import(PLUGIN_URL)
plugin(ampApi(mock) as never)

let checks = 0
assert(mock.modes.includes('pstack-bugfix'), 'project sheet registers the bugfix mode')
checks++
const bugfix = mock.created.find((agent) => agent.model === 'zhipuai/glm-5.3')
assert(bugfix, 'project sheet model drives the bugfix mode')
checks++
assert(mock.agentStart!({ thread: { id: 'T-proj' } }) === undefined, 'project sheet hook off suppresses injection')
checks++

fixture.cleanup()
report('project-sheet', checks)
process.exit(0)
