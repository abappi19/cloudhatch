import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { z } from 'zod'
import { InstallConfig } from '../schemas/install-config.schema'

/** Where a setting's value came from, highest first. */
export type Source = 'flag' | 'env' | 'file' | 'default'

type Meta = { env: string; description: string; secret?: boolean }
/** One setting: its dotted key (`ports.console`), flag name (`ports-console`), schema and metadata. */
export type Setting = { key: string; flag: string; schema: z.ZodType; meta: Meta; boolean: boolean }

const kebab = (name: string) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)

/** Every setting in InstallConfig, read off the schema, nested objects flattened. */
export const settings = (shape = InstallConfig.shape as Record<string, z.ZodType>, prefix: string[] = []): Setting[] =>
  Object.entries(shape).flatMap(([name, schema]) =>
    schema instanceof z.ZodObject
      ? settings(schema.shape as Record<string, z.ZodType>, [...prefix, name])
      : [{ key: [...prefix, name].join('.'), flag: kebab([...prefix, name].join('-')), schema, meta: schema.meta() as Meta, boolean: name === 'public' }],
  )

/** Whether a setting has a flag: a secret has none, since every user of the machine sees a process's arguments. */
const flagged = (s: Setting) => !s.meta.secret

/** The flags for parseArgs, one per setting, plus `--config`. */
export const configFlags = () =>
  Object.fromEntries([
    ['config', { type: 'string' as const }],
    ...settings()
      .filter(flagged)
      .map((s) => [s.flag, { type: s.boolean ? ('boolean' as const) : ('string' as const) }]),
  ])

/** The config file read when `--config` isn't given. */
export const defaultConfigFile = () =>
  process.platform === 'darwin' ? join(homedir(), 'Library/Application Support/cloudhatch/config.yaml') : '/etc/cloudhatch/config.yaml'

const at = (value: unknown, key: string) =>
  key.split('.').reduce<unknown>((v, k) => (v && typeof v === 'object' ? (v as Record<string, unknown>)[k] : undefined), value)
const leaves = (value: unknown, prefix = ''): string[] =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? Object.entries(value).flatMap(([k, v]) => (v && typeof v === 'object' && !Array.isArray(v) ? leaves(v, `${prefix}${k}.`) : [`${prefix}${k}`]))
    : []

/** Reads and parses the YAML config file; undefined when it doesn't exist or can't be read. */
export function readConfigFile(path: string) {
  let text: string
  try {
    text = readFileSync(path, 'utf8')
  } catch {
    return undefined // missing, or root's and this isn't root
  }
  try {
    return Bun.YAML.parse(text) ?? {}
  } catch (error) {
    throw new Error(`${path} is not valid YAML: ${(error as Error).message}`)
  }
}

export type Resolved = { config: InstallConfig; sources: Record<string, Source> }

/**
 * Each setting from the highest source that has it: a flag, else its environment variable, else the file,
 * else the default. Throws with every bad value, naming where it came from.
 */
export function resolveConfig({
  flags = {},
  env = {},
  file,
}: {
  flags?: Record<string, unknown>
  env?: Record<string, string | undefined>
  file?: unknown
}): Resolved {
  const all = settings()
  const problems = leaves(file)
    .filter((key) => !all.some((s) => s.key === key))
    .map((key) => `${key} (file): not a setting cloudhatch knows`)
  const config: Record<string, unknown> = {}
  const sources: Record<string, Source> = {}
  for (const s of all) {
    const [source, raw]: [Source, unknown] =
      flagged(s) && flags[s.flag] !== undefined
        ? ['flag', flags[s.flag]]
        : env[s.meta.env] !== undefined && env[s.meta.env] !== ''
          ? ['env', env[s.meta.env]]
          : at(file, s.key) !== undefined
            ? ['file', at(file, s.key)]
            : ['default', undefined]
    const parsed = s.schema.safeParse(raw)
    if (!parsed.success) {
      const where = { flag: `--${s.flag}`, env: s.meta.env, file: s.key, default: s.key }[source]
      problems.push(`${where} (${source}): ${parsed.error.issues[0]!.message}`)
      continue
    }
    sources[s.key] = source
    if (parsed.data !== undefined) {
      const path = s.key.split('.')
      let into = config
      for (const part of path.slice(0, -1)) into = (into[part] ??= {}) as Record<string, unknown>
      into[path.at(-1)!] = parsed.data
    }
  }
  if (problems.length) throw new Error(`The install settings have problems:\n  ${problems.join('\n  ')}`)
  return { config: config as InstallConfig, sources }
}

/** The rows `config show` prints: each setting's value (secrets hidden) and where it came from. */
export const configRows = ({ config, sources }: Resolved): [string, string][] =>
  settings().map((s) => {
    const value = at(config, s.key)
    return [s.key, `${value === undefined ? '(not set)' : s.meta.secret ? '(set, hidden)' : String(value)}  [${sources[s.key]}]`]
  })

/** A commented YAML template of every setting with its default, for `init --print-config`. */
export function configTemplate() {
  const lines = ['# cloudhatch install settings. A flag or a CLOUDHATCH_* variable wins over this file.']
  let section = ''
  for (const s of settings()) {
    const [head, leaf] = s.key.includes('.') ? s.key.split('.') : ['', s.key]
    if (head && head !== section) lines.push(`${head}:`)
    section = head!
    const indent = head ? '  ' : ''
    const fallback = s.schema.safeParse(undefined)
    lines.push(`${indent}# ${s.meta.description} (${s.meta.env})`)
    lines.push(fallback.success && fallback.data !== undefined ? `${indent}${leaf}: ${fallback.data}` : `${indent}# ${leaf}:`)
  }
  return `${lines.join('\n')}\n`
}

/**
 * Puts the settings given by a flag or the file that other parts of cloudhatch read from the environment (the ports, the join token,
 * the public range) into `env` where it doesn't have them, so the file's values reach them too.
 */
export function exportConfig({ config, sources }: Resolved, env: Record<string, string | undefined> = process.env) {
  for (const s of settings()) {
    const value = at(config, s.key)
    // Defaults stay out, so the code that reads a variable keeps its own fallback (an edge node moves the ports).
    if (value !== undefined && sources[s.key] !== 'default' && env[s.meta.env] === undefined) env[s.meta.env] = String(value)
  }
}

/** The install settings' part of `cloudhatch --help`: `--config` and one flag per setting. */
export const settingsHelp = () =>
  [
    'Install settings (any command): a flag, else its variable, else the config file, else the default',
    `  --config <file>\n      The config file (default ${defaultConfigFile()})`,
    ...settings().map((s) =>
      flagged(s)
        ? `  --${s.flag}${s.boolean ? '' : ' <value>'}\n      ${s.meta.description} (${s.meta.env})`
        : `  ${s.meta.env}\n      ${s.meta.description}, never a flag`,
    ),
  ].join('\n')
