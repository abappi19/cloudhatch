/** A query request's parameters: `Action`, `InstanceId.1`, `Filter.1.Name` and so on. */
export type Params = Record<string, string>

/** The values of a numbered list (`InstanceId.1`, `InstanceId.2` …), in order. */
export const list = (params: Params, name: string) => {
  const prefix = `${name}.`
  return Object.keys(params)
    .filter((key) => key.startsWith(prefix) && /^\d+$/.test(key.slice(prefix.length)))
    .sort((a, b) => Number(a.slice(prefix.length)) - Number(b.slice(prefix.length)))
    .map((key) => params[key]!)
}

/** `Filter.N.Name` with its `Filter.N.Value.M` values, by name. */
export const filters = (params: Params) => {
  const found: Record<string, string[]> = {}
  for (const [key, name] of Object.entries(params)) {
    const n = key.match(/^Filter\.(\d+)\.Name$/)?.[1]
    if (n) found[name] = list(params, `Filter.${n}.Value`)
  }
  return found
}

/** The value of tag `key` on the `resourceType` in `TagSpecification.N.Tag.M`, if one names it. */
export function tag(params: Params, resourceType: string, key: string) {
  for (const [name, value] of Object.entries(params)) {
    const m = name.match(/^TagSpecification\.(\d+)\.Tag\.(\d+)\.Key$/)
    if (m && value === key && params[`TagSpecification.${m[1]}.ResourceType`] === resourceType) return params[`TagSpecification.${m[1]}.Tag.${m[2]}.Value`]
  }
  return undefined
}
