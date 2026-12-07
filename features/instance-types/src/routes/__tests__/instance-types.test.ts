import { expect, test } from 'vitest'
import { instanceTypesFeature } from '../..'

test('lists the instance types', async () => {
  const res = await instanceTypesFeature.handle(new Request('http://localhost/v1/instance-types'))
  expect(await res.json()).toContainEqual({ name: 't2.small', cpus: 1, memoryMb: 2048, diskGb: 20 })
})
