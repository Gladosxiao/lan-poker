import path from 'node:path'
import net from 'node:net'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const install = process.argv.includes('--install')
const listener = net.createServer()
await new Promise((resolve) => listener.listen(0, '127.0.0.1', resolve))
const { port } = listener.address()
await new Promise((resolve) => listener.close(resolve))
const args = install ? ['install', 'chromium'] : ['test', ...process.argv.slice(2)]
const child = spawn(process.execPath, [path.join(root, 'node_modules', 'playwright', 'cli.js'), ...args], {
  cwd: root,
  env: {
    ...process.env,
    PLAYWRIGHT_BROWSERS_PATH: path.join(root, '.test-data', 'browser'),
    POKER_TEST_PORT: String(port),
  },
  stdio: 'inherit',
})
child.on('exit', (code, signal) => {
  if (signal) process.exitCode = 1
  else process.exitCode = code ?? 1
})
