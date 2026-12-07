import { expect, test } from 'vitest'
import { filters, list, tag } from '../query.util'
import { toXml } from '../xml.util'

test('reads numbered lists, filters and tags', () => {
  const params = {
    'InstanceId.10': 'c',
    'InstanceId.2': 'b',
    'InstanceId.1': 'a',
    'Filter.1.Name': 'instance-state-name',
    'Filter.1.Value.1': 'running',
    'Filter.1.Value.2': 'stopped',
    'TagSpecification.1.ResourceType': 'instance',
    'TagSpecification.1.Tag.1.Key': 'Name',
    'TagSpecification.1.Tag.1.Value': 'web',
  }
  expect(list(params, 'InstanceId')).toEqual(['a', 'b', 'c'])
  expect(filters(params)).toEqual({ 'instance-state-name': ['running', 'stopped'] })
  expect(tag(params, 'instance', 'Name')).toBe('web')
  expect(tag(params, 'volume', 'Name')).toBeUndefined()
})

test('writes lists as items and escapes text', () => {
  expect(toXml({ set: [{ id: 'a<b' }], skipped: undefined, empty: [] })).toBe('<set><item><id>a&#60;b</id></item></set><empty></empty>')
})
