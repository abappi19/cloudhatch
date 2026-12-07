import type { ResourceType } from '@cloudhatch/resources'
import type { StackResource } from '../db/stacks.schema'
import { dependencies, order, type Params, type Ref, refsIn as refsOf, resolve, type Template, TemplateError, UNKNOWN } from './template.util'

export type Action = 'create' | 'update' | 'replace' | 'delete' | 'no-op'
/** `deleteFirst` says why a replacement deletes the old resource before making the new one. */
export type Change = { name: string; type: string; action: Action; changed?: string[]; deleteFirst?: string; properties?: Record<string, unknown> }

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** The property a type keeps unique in the project, if any. */
const uniqueKey = (type: ResourceType) =>
  type.uniqueName === undefined ? ('shape' in type.input && 'name' in (type.input.shape as object) ? 'name' : undefined) : type.uniqueName || undefined

/** Finds a resource's value for a reference: its ID for `ref`, an attribute for `attr`. */
export function lookupIn(state: Map<string, Pick<StackResource, 'physicalId' | 'attributes'>>, params: Params, pending: Set<string> = new Set()) {
  return (ref: Ref) => {
    if (ref.kind === 'param') return params[ref.name]
    const row = state.get(ref.name)
    if (!row || pending.has(ref.name)) return UNKNOWN
    return ref.kind === 'ref' ? row.physicalId : ref.field === 'id' ? row.physicalId : row.attributes[ref.field!]
  }
}

/** Checks the template's types and references. Throws a message per problem. */
export function validate(template: Template, typeOf: (type: string) => ResourceType | undefined) {
  const problems: string[] = []
  for (const [name, resource] of Object.entries(template.resources)) {
    const type = typeOf(resource.type)
    if (!type) problems.push(`resources.${name}: there is no resource type ${resource.type}`)
    for (const ref of refsOf(resource.properties)) checkRef(`resources.${name}`, ref, template, typeOf, problems)
  }
  for (const [name, value] of Object.entries(template.outputs)) for (const ref of refsOf(value)) checkRef(`outputs.${name}`, ref, template, typeOf, problems)
  if (problems.length) throw new TemplateError(problems)
}

function checkRef(where: string, ref: Ref, template: Template, typeOf: (type: string) => ResourceType | undefined, problems: string[]) {
  if (ref.kind === 'param') {
    if (!(ref.name in template.parameters)) problems.push(`${where}: \${param:${ref.name}} names no parameter`)
    return
  }
  const target = template.resources[ref.name]
  if (!target) return problems.push(`${where}: \${${ref.kind}:${ref.name}} names no resource`)
  if (ref.kind === 'attr') {
    const outputs = typeOf(target.type)?.outputs
    if (!ref.field) problems.push(`${where}: \${attr:${ref.name}} needs a field, as in \${attr:${ref.name}.id}`)
    else if (outputs && ref.field !== 'id' && !(ref.field in outputs))
      problems.push(`${where}: ${target.type} has no attribute ${ref.field} (it has ${['id', ...Object.keys(outputs)].join(', ')})`)
  }
}

/**
 * The change set: what applying `template` does to a stack whose resources are `state`, in the order it
 * does it. Creates, updates and replacements run in dependency order; deletes after them, dependents first.
 */
export function plan(template: Template, params: Params, state: StackResource[], typeOf: (type: string) => ResourceType | undefined): Change[] {
  validate(template, typeOf)
  const deps = dependencies(template)
  const rows = new Map(state.map((r) => [r.name, r]))
  const pending = new Set<string>() // made new by this apply, so their IDs aren't known yet
  const lookup = lookupIn(rows, params, pending)
  const problems: string[] = []
  const changes: Change[] = []
  for (const name of order(deps)) {
    const { type: typeName, properties } = template.resources[name]!
    const type = typeOf(typeName)!
    const resolved = resolve(properties, lookup) as Record<string, unknown>
    const parsed = type.input.safeParse(resolved)
    // A property still waiting on another resource's ID is checked when the apply gets there.
    if (!parsed.success)
      for (const issue of parsed.error.issues)
        if (resolved[String(issue.path[0])] !== UNKNOWN) problems.push(`resources.${name}.properties.${issue.path.join('.')}: ${issue.message}`)
    const old = rows.get(name)
    let action: Action
    let changed: string[] | undefined
    if (!old) action = 'create'
    else if (old.type !== typeName) action = 'replace'
    else {
      changed = [...new Set([...Object.keys(resolved), ...Object.keys(old.inputs)])].filter((k) => !same(resolved[k], old.inputs[k]))
      action = !changed.length ? 'no-op' : !type.update || changed.some((k) => type.replaceOn?.includes(k)) ? 'replace' : 'update'
    }
    if (action === 'create' || action === 'replace') pending.add(name)
    const key = action === 'replace' && old?.type === typeName ? uniqueKey(type) : undefined
    const deleteFirst = key && same(resolved[key], old!.inputs[key]) ? `its ${key} stays the same, so the old one is deleted first` : undefined
    changes.push({ name, type: typeName, action, ...(changed?.length ? { changed } : {}), ...(deleteFirst ? { deleteFirst } : {}), properties: resolved })
  }
  if (problems.length) throw new TemplateError(problems)
  const gone = state.filter((r) => !(r.name in template.resources))
  const goneOrder = order(Object.fromEntries(gone.map((r) => [r.name, r.dependsOn.filter((d) => gone.some((g) => g.name === d))])))
  for (const name of goneOrder.reverse()) changes.push({ name, type: rows.get(name)!.type, action: 'delete' })
  return changes
}
