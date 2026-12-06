import type { Incus } from '@cloudhatch/incus'
import type { Command } from '@cloudhatch/managed'

const quote = (arg: string) => `'${arg.replaceAll("'", `'\\''`)}'`
const TMP = '/tmp/cloudhatch-exec'

/**
 * Runs `command` in the instance and returns its exit code and stdout. Incus's exec has no stdin without a
 * websocket, so `input` is pushed in as a file first; both ways go as base64, so a binary dump survives.
 * A command with `shell: false` runs as it is, for images without a shell, and takes no input.
 *
 * ponytail: waits for the command within one job step and holds the output in memory, because the Incus
 * transport (the node agent's relay) answers whole bodies; stream once it relays raw answers in chunks.
 */
export async function run(incus: Incus, instance: string, { command, env, shell }: Command, input?: Blob) {
  const raw = shell === false
  if (input) await incus.instances.push(instance, `${TMP}.in`, Buffer.from(await input.arrayBuffer()).toString('base64'))
  const script = `${input ? `base64 -d ${TMP}.in | ` : ''}${command.map(quote).join(' ')} > ${TMP}.out; s=$?; base64 ${TMP}.out; rm -f ${TMP}.in ${TMP}.out; exit $s`
  const operation = await incus.operations.wait(
    (await incus.instances.exec(instance, { command: raw ? command : ['sh', '-c', script], environment: env })).id,
    50,
  )
  const result = operation.metadata as { return?: number; output?: Record<string, string> } | null
  if (result?.return === undefined || !result.output?.['1']) throw new Error(`${command[0]} did not finish within 50 seconds`)
  const stdout = await incus.instances.output(result.output['1'])
  return { exitCode: result.return, output: new Blob([raw ? stdout : Buffer.from(stdout, 'base64')]) }
}
