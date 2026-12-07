import type { Incus } from '@cloudhatch/incus'
import type { Command } from '@cloudhatch/managed'

const quote = (arg: string) => `'${arg.replaceAll("'", `'\\''`)}'`
const INPUT = '/tmp/cloudhatch-exec.in'

/**
 * Runs `command` in the instance and returns its exit code and its stdout as a stream, read from Incus's
 * recording without holding it in memory. Incus's exec has no stdin without a websocket, so `input` is
 * streamed into a file first and fed from there. A command with `shell: false` runs as it is, for images
 * without a shell, and takes no input.
 *
 * ponytail: the command must end within one job step (50 seconds of waiting); poll the operation across
 * steps once dumps take longer.
 */
export async function run(incus: Incus, instance: string, { command, env, shell }: Command, input?: ReadableStream<Uint8Array>) {
  if (input) await incus.instances.push(instance, INPUT, input)
  const script = input ? `${command.map(quote).join(' ')} < ${INPUT}; s=$?; rm -f ${INPUT}; exit $s` : command.map(quote).join(' ')
  const argv = shell === false ? command : ['sh', '-c', script]
  const operation = await incus.operations.wait((await incus.instances.exec(instance, { command: argv, environment: env })).id, 50)
  const result = operation.metadata as { return?: number; output?: Record<string, string> } | null
  if (result?.return === undefined || !result.output?.['1']) throw new Error(`${command[0]} did not finish within 50 seconds`)
  return { exitCode: result.return, output: await incus.download(result.output['1']) }
}

/** `run`, with the output read whole as text: for short answers such as SQL rows. */
export async function runText(incus: Incus, instance: string, command: Command) {
  const { exitCode, output } = await run(incus, instance, command)
  return { exitCode, text: await new Response(output).text() }
}

/** For scheduled jobs (features/schedules): `runText`, with the output as a Blob as before. */
export async function runInInstance(incus: Incus, instance: string, command: Command) {
  const { exitCode, text } = await runText(incus, instance, command)
  return { exitCode, output: new Blob([text]) }
}
