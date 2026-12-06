import { expect, test } from 'vitest'
import { SERVICES } from '../../../consts/services.const'
import { searchServices } from '../service-search.component'

const kinds = (q: string) => searchServices(q).map((s) => s.kind)

test('matches name, category and summary, every word', () => {
  expect(kinds('bucket')).toEqual(['buckets'])
  expect(kinds('networking')).toEqual(SERVICES.filter((s) => s.category === 'Networking').map((s) => s.kind))
  expect(kinds('ssh keys')).toEqual(['key-pairs'])
  expect(kinds('')).toHaveLength(SERVICES.length)
  expect(kinds('nothing like this')).toEqual([])
})
