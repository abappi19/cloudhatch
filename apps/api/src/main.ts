import { env } from '@cloudhatch/core/consts/env'
import { migrate } from '@cloudhatch/db/migrate'
import { app } from './app'

// One process on one machine, so it brings the database up to date itself before it listens.
migrate()
app.listen({ port: env.CLOUDHATCH_PORT })
console.log(`Listening on http://localhost:${env.CLOUDHATCH_PORT}`)
