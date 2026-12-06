import { expect, test } from 'vitest'
import { searchServices } from '../service-search.component'

const kinds = (q: string) => searchServices(q).map((s) => s.kind)

test('matches name, category and summary, every word', () => {
  expect(kinds('bucket')).toEqual(['buckets'])
  expect(kinds('networking')).toEqual(['vpcs', 'subnets', 'security-groups', 'elastic-ips', 'load-balancers'])
  expect(kinds('ssh keys')).toEqual(['key-pairs'])
  expect(kinds('')).toHaveLength(21)
  expect(kinds('nothing like this')).toEqual([])
})
