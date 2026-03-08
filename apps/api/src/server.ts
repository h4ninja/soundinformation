import { createApp } from './app'
import { initDb, pool } from './db'

const port = Number(process.env.PORT || 3839)

async function main() {
  await initDb()
  const app = createApp()

  const server = app.listen(port, () => {
    console.log(`sound-information api listening on http://localhost:${port}`)
  })

  const shutdown = async () => {
    server.close()
    await pool.end()
    process.exit(0)
  }

  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
