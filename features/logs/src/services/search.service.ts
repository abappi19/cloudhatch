import { VICTORIALOGS_URL } from '../consts/logs.const'

export type LogSearch = { projectId: string; resourceId?: string; text?: string; start: Date; end: Date; limit: number }

type Row = { _time: string; _msg: string; resource: string; stream: string }

/**
 * A project's log lines from `start` to `end`, newest first. `text` is matched as a phrase, quoted, so it
 * can't widen the search past the project.
 */
export async function searchLogs({ projectId, resourceId, text, start, end, limit }: LogSearch) {
  if (!VICTORIALOGS_URL) return []
  const filters = [`project:=${JSON.stringify(projectId)}`, resourceId && `resource:=${JSON.stringify(resourceId)}`, text && JSON.stringify(text)]
  const params = new URLSearchParams({
    query: `${filters.filter(Boolean).join(' ')} | sort by (_time desc)`,
    start: start.toISOString(),
    end: end.toISOString(),
    limit: String(limit),
  })
  const res = await fetch(`${VICTORIALOGS_URL}/select/logsql/query?${params}`)
  if (!res.ok) throw new Error(`VictoriaLogs refused the search: ${res.status} ${await res.text()}`)
  return (await res.text())
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Row)
    .map((row) => ({ time: new Date(row._time), resourceId: row.resource, stream: row.stream, message: row._msg }))
}
