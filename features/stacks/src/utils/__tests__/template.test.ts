import { expect, test } from 'vitest'
import { dependencies, order, parameterValues, parseTemplate, refsIn, resolve, TemplateError, UNKNOWN } from '../template.util'

const template = parseTemplate(`
parameters:
  size: { type: string, default: small }
  count: { type: number }
resources:
  net: { type: t::vpc, properties: { cidrBlock: 10.0.0.0/16 } }
  sub: { type: t::subnet, properties: { vpcId: '\${ref:net}', name: 'sub-\${param:size}' } }
  vm: { type: t::instance, properties: { subnetId: '\${ref:sub}', ip: '\${attr:net.cidrBlock}' } }
outputs:
  subnet: '\${ref:sub}'
`)

test('parses a template and finds its references', () => {
  expect(Object.keys(template.resources)).toEqual(['net', 'sub', 'vm'])
  expect(refsIn(template.resources.vm!.properties)).toEqual([
    { kind: 'ref', name: 'sub', field: undefined },
    { kind: 'attr', name: 'net', field: 'cidrBlock' },
  ])
  expect(dependencies(template)).toEqual({ net: [], sub: ['net'], vm: ['sub', 'net'] })
  expect(order(dependencies(template))).toEqual(['net', 'sub', 'vm'])
})

test('rejects bad YAML, unknown keys and cycles', () => {
  expect(() => parseTemplate('resources: [')).toThrow("The template isn't valid YAML")
  expect(() => parseTemplate('resources: {}\nextra: 1')).toThrow(TemplateError)
  expect(() => order({ a: ['b'], b: ['c'], c: ['a'] })).toThrow('The resources refer to each other in a cycle: a → b → c → a')
})

test('a whole-string reference keeps its type; one inside a string is spliced in, or unknown', () => {
  const lookup = (ref: { name: string }) => (ref.name === 'n' ? 3 : ref.name === 'u' ? UNKNOWN : 'x')
  expect(resolve({ a: '${param:n}', b: 'v-${param:n}', c: ['${ref:s}'], d: 'a-${ref:u}' }, lookup)).toEqual({ a: 3, b: 'v-3', c: ['x'], d: UNKNOWN })
})

test('parameters come from the caller or the defaults, with their types checked', () => {
  expect(parameterValues(template, { count: 2 })).toEqual({ size: 'small', count: 2 })
  expect(() => parameterValues(template, {})).toThrow('parameters.count: needs a value')
  expect(() => parameterValues(template, { count: 'two' })).toThrow('parameters.count: must be a number')
  expect(() => parameterValues(template, { count: 1, other: 1 })).toThrow('parameters.other: the template has no such parameter')
})
