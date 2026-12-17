// Headless VS Code integration test runner (#72) via
// @vscode/test-electron. Downloads a VS Code build into .vscode-test/
// (gitignored) and runs test-electron/suite.cjs inside the real
// extension host. On Linux CI/headless machines wrap with xvfb:
//   xvfb-run -a npm run test:electron
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runTests } from '@vscode/test-electron'

const here = dirname(fileURLToPath(import.meta.url))
const extensionDevelopmentPath = join(here, '..')
const extensionTestsPath = join(here, 'suite.cjs')

try {
  await runTests({
    extensionDevelopmentPath,
    extensionTestsPath,
    // Optional: point at an existing VS Code install instead of
    // downloading one (useful where the tarball extract cannot chown).
    ...(process.env.VSCODE_EXECUTABLE_PATH
      ? { vscodeExecutablePath: process.env.VSCODE_EXECUTABLE_PATH }
      : {}),
    launchArgs: [
      '--disable-extensions',
      '--disable-gpu',
      '--no-sandbox',
      '--disable-workspace-trust',
    ],
  })
  console.log('test-electron: OK')
} catch (error) {
  console.error('test-electron: FAILED', error)
  process.exit(1)
}
