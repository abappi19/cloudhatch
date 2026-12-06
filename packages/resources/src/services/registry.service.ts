import { z } from 'zod'
import type { ResourceType } from '../types/resource-type.type'

export type { Attributes, ResourceContext, ResourceType } from '../types/resource-type.type'

const registry = new Map<string, ResourceType>()

/** Adds a feature's resource type. Each type is registered once, from its feature's index. */
export function registerResource<I extends Record<string, unknown>>(definition: ResourceType<I>) {
  if (registry.has(definition.type)) throw new Error(`The resource type ${definition.type} is registered twice.`)
  registry.set(definition.type, definition as unknown as ResourceType)
}

export const resourceType = (type: string) => registry.get(type)

export const resourceTypes = () => [...registry.values()].sort((a, b) => a.type.localeCompare(b.type))

/** The registry as JSON, for the console, the docs and the Terraform provider: each type's input as JSON Schema. */
export const registryJson = () =>
  resourceTypes().map((r) => ({
    type: r.type,
    description: r.description,
    input: z.toJSONSchema(r.input, { io: 'input', unrepresentable: 'any' }),
    outputs: r.outputs,
    replaceOn: r.replaceOn ?? [],
    updatable: r.update !== undefined,
  }))
export { found, plain } from '../utils/service-call.util'
