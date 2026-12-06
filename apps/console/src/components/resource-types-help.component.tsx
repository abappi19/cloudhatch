import { useState } from 'react'
import { useResourceTypes } from '../hooks/use-resource-types'
import { Input } from './ui/field.ui'
import { Panel } from './ui/panel.ui'

type Schema = { properties?: Record<string, { description?: string; type?: string }>; required?: string[] }

/** The resource types a template can use, each with its properties, from the API. Filtered as you type. */
export function ResourceTypesHelp() {
  const { data, error } = useResourceTypes()
  const [filter, setFilter] = useState('')
  const shown = data?.filter((t) => t.type.includes(filter.trim().toLowerCase()))
  return (
    <Panel title="Resource types">
      <div className="grid gap-2 p-3">
        <Input aria-label="Filter resource types" placeholder="vpc, instance, bucket…" value={filter} onChange={(e) => setFilter(e.target.value)} />
        {error && <p className="text-danger">{error.message}</p>}
        <div className="max-h-[32rem] overflow-y-auto">
          {shown?.map((t) => {
            const schema = t.input as Schema
            return (
              <details key={t.type} className="border-b border-line py-1.5">
                <summary className="cursor-pointer font-mono text-xs">{t.type}</summary>
                <p className="mt-1 text-xs text-muted">{t.description}</p>
                <ul className="mt-1 grid gap-0.5 text-xs">
                  {Object.entries(schema.properties ?? {}).map(([name, p]) => (
                    <li key={name}>
                      <span className="font-mono">{name}</span>
                      {schema.required?.includes(name) ? '' : ' (optional)'}
                      {p.description && <span className="text-muted">: {p.description}</span>}
                    </li>
                  ))}
                </ul>
              </details>
            )
          })}
        </div>
      </div>
    </Panel>
  )
}
