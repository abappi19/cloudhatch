import { z } from 'zod'

/** What a value shows until the resource it refers to is made. */
export const UNKNOWN = '(known after apply)'

const Name = z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,62}$/, 'Names are letters, digits, - and _, starting with a letter')

export const TemplateSchema = z.strictObject({
  description: z.string().optional(),
  parameters: z
    .record(
      Name,
      z.strictObject({
        type: z.enum(['string', 'number', 'boolean']),
        default: z.union([z.string(), z.number(), z.boolean()]).optional(),
        description: z.string().optional(),
      }),
    )
    .default({}),
  resources: z.record(Name, z.strictObject({ type: z.string(), properties: z.record(z.string(), z.unknown()).default({}) })),
  outputs: z.record(Name, z.unknown()).default({}),
})

export type Template = z.infer<typeof TemplateSchema>
export type Params = Record<string, string | number | boolean>

/** Parses a YAML (or JSON) template. Throws a message per problem. */
export function parseTemplate(text: string): Template {
  let raw: unknown
  try {
    raw = Bun.YAML.parse(text)
  } catch (error) {
    throw new TemplateError([`The template isn't valid YAML: ${(error as Error).message}`])
  }
  const parsed = TemplateSchema.safeParse(raw)
  if (!parsed.success) throw new TemplateError(parsed.error.issues.map((i) => `${i.path.join('.') || 'template'}: ${i.message}`))
  return parsed.data
}

export class TemplateError extends Error {
  constructor(readonly problems: string[]) {
    super(problems.join('\n'))
  }
}

export type Ref = { kind: 'ref' | 'attr' | 'param'; name: string; field?: string }

const REF = /\$\{(ref|attr|param):([A-Za-z][A-Za-z0-9_-]*)(?:\.([A-Za-z0-9_]+))?\}/g

/** Every `${ref:name}`, `${attr:name.field}` and `${param:name}` in a value, at any depth. */
export function refsIn(value: unknown): Ref[] {
  if (typeof value === 'string') return [...value.matchAll(REF)].map((m) => ({ kind: m[1] as Ref['kind'], name: m[2]!, field: m[3] }))
  if (Array.isArray(value)) return value.flatMap(refsIn)
  if (value && typeof value === 'object') return Object.values(value).flatMap(refsIn)
  return []
}

/**
 * Replaces the references in a value with what `lookup` gives, or UNKNOWN. A string that is one reference
 * becomes the value itself (a number stays a number); a reference inside a longer string is spliced in.
 */
export function resolve(value: unknown, lookup: (ref: Ref) => unknown): unknown {
  if (typeof value === 'string') {
    const refs = refsIn(value)
    if (!refs.length) return value
    const values = refs.map(lookup)
    if (refs.length === 1 && value.match(REF)?.[0] === value) return values[0]
    if (values.includes(UNKNOWN)) return UNKNOWN
    let i = 0
    return value.replace(REF, () => String(values[i++]))
  }
  if (Array.isArray(value)) return value.map((v) => resolve(v, lookup))
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, resolve(v, lookup)]))
  return value
}

/** The resources each resource refers to. */
export const dependencies = (template: Template) =>
  Object.fromEntries(
    Object.entries(template.resources).map(([name, r]) => [
      name,
      [
        ...new Set(
          refsIn(r.properties)
            .filter((ref) => ref.kind !== 'param')
            .map((ref) => ref.name),
        ),
      ],
    ]),
  )

/** The names in an order where each comes after everything it depends on. Throws on a cycle. */
export function order(deps: Record<string, string[]>) {
  const done: string[] = []
  const visiting = new Set<string>()
  const visit = (name: string, path: string[]) => {
    if (done.includes(name)) return
    if (visiting.has(name)) throw new TemplateError([`The resources refer to each other in a cycle: ${[...path, name].join(' → ')}`])
    visiting.add(name)
    for (const dep of deps[name] ?? []) visit(dep, [...path, name])
    visiting.delete(name)
    done.push(name)
  }
  for (const name of Object.keys(deps)) visit(name, [])
  return done
}

/** The parameters' values: the given ones checked against their types, else the defaults. */
export function parameterValues(template: Template, given: Params) {
  const problems: string[] = []
  for (const name of Object.keys(given)) if (!(name in template.parameters)) problems.push(`parameters.${name}: the template has no such parameter`)
  const values: Params = {}
  for (const [name, p] of Object.entries(template.parameters)) {
    const value = given[name] ?? p.default
    if (value === undefined) problems.push(`parameters.${name}: needs a value`)
    else if (typeof value !== p.type) problems.push(`parameters.${name}: must be a ${p.type}`)
    else values[name] = value
  }
  if (problems.length) throw new TemplateError(problems)
  return values
}
