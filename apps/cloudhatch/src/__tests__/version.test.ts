import { expect, test } from 'vitest'
import { PROTOCOL } from '@cloudhatch/protocol/version'
import { version } from '../../package.json'
import { versionRoute } from '../routes/version.route'

test('/v1/version says the version and the agent protocols, to anyone', async () => {
  const res = await versionRoute.handle(new Request('http://localhost/v1/version'))
  expect(await res.json()).toEqual({ version, protocol: { current: PROTOCOL, oldest: Math.max(1, PROTOCOL - 1) } })
})
