const fs = require('node:fs/promises')
const path = require('node:path')

module.exports = async function globalSetup() {
  const port = process.env.POKER_TEST_PORT || '3103'
  const dataDir = path.join(process.cwd(), '.test-data', `playwright-state-${port}`)
  await fs.rm(dataDir, { recursive: true, force: true })
  await fs.mkdir(dataDir, { recursive: true })
}
