// Run every test file in its own process. Each test builds a throwaway HOME,
// so no test touches the real ~/.config/amp or ~/.claude.
import { mkdtempSync, mkdirSync, rmSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const dir = new URL('.', import.meta.url)
const files = readdirSync(dir)
	.filter((file) => file.endsWith('.ts') && file !== 'helpers.ts' && file !== 'run.ts')
	.sort()

let failed = 0
for (const file of files) {
	// A fresh HOME per test, set before Bun starts so node:os resolves it.
	const root = mkdtempSync(join(tmpdir(), 'pstack-amp-'))
	const home = join(root, 'home')
	mkdirSync(home, { recursive: true })
	const result = Bun.spawnSync(['bun', new URL(file, dir).pathname], {
		stdout: 'inherit',
		stderr: 'inherit',
		env: { ...process.env, HOME: home },
	})
	rmSync(root, { recursive: true, force: true })
	if (result.exitCode !== 0) {
		failed++
		console.error(`FAILED ${file}`)
	}
}

if (failed) {
	console.error(`\n${failed} of ${files.length} test files failed`)
	process.exit(1)
}
console.log(`\n${files.length} test files passed`)
