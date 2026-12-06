import { VICTORIALOGS_URL } from '../consts/logs.const'

/** One log line of a resource: an instance's console, a node agent, a managed service. */
export type LogLine = { projectId: string; resourceId: string; stream: string; message: string; time?: Date }

/** Sends log lines to VictoriaLogs, one stream per project, resource and stream name. */
export async function shipLogs(lines: LogLine[]) {
  if (!VICTORIALOGS_URL || !lines.length) return
  const params = new URLSearchParams({ _stream_fields: 'project,resource,stream', _msg_field: 'message', _time_field: 'time' })
  const body = lines
    .map(({ projectId, resourceId, stream, message, time = new Date() }) =>
      JSON.stringify({ project: projectId, resource: resourceId, stream, message, time: time.toISOString() }),
    )
    .join('\n')
  const res = await fetch(`${VICTORIALOGS_URL}/insert/jsonline?${params}`, { method: 'POST', body })
  if (!res.ok) throw new Error(`VictoriaLogs refused the lines: ${res.status} ${await res.text()}`)
}
