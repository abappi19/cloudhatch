import { useState } from 'react'
import { useBucketGrantChanges, useBucketGrants } from '../hooks/use-bucket'
import { toast } from '../stores/toast.store'
import { Button } from './ui/button.ui'
import { Field, Input, Select } from './ui/field.ui'
import { Panel } from './ui/panel.ui'

/** Which access keys reach the bucket through the S3 endpoint: give a key read or read-write access, or take it away. */
export function BucketAccess({ bucket }: { bucket: { id: string; name: string } }) {
  const grants = useBucketGrants(bucket.id)
  const { grant, revoke } = useBucketGrantChanges(bucket.id)
  const [key, setKey] = useState('')
  const [access, setAccess] = useState<'read' | 'read-write'>('read-write')
  const fail = (error: Error) => toast(error.message, 'error')
  return (
    <Panel title="Access keys">
      {grants.isPending ? (
        <p className="p-4 text-muted">Loading…</p>
      ) : grants.error ? (
        <p className="p-4 text-danger">{grants.error.message}</p>
      ) : !grants.data.length ? (
        <p className="p-4 text-muted">No access key can reach this bucket yet.</p>
      ) : (
        <ul className="divide-y divide-line">
          {grants.data.map((g) => (
            <li key={g.accessKeyId} className="flex items-center justify-between px-4 py-2">
              <span>
                <span className="font-mono">{g.accessKeyId}</span> <span className="text-muted">{g.access === 'read' ? 'read only' : 'read and write'}</span>
              </span>
              <Button size="sm" variant="danger" disabled={revoke.isPending} onClick={() => revoke.mutate(g.accessKeyId, { onError: fail })}>
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="flex flex-wrap items-end gap-3 border-t border-line p-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (key.trim())
            grant.mutate({ key: key.trim(), access }, { onSuccess: () => (toast(`${key.trim()} can reach ${bucket.name}.`), setKey('')), onError: fail })
        }}
      >
        <div className="min-w-60 flex-1">
          <Field label="Access key ID" hint="A user's or a service account's key, from Access keys.">
            {(a) => <Input {...a} className="font-mono" value={key} onChange={(e) => setKey(e.target.value)} placeholder="CHAK…" />}
          </Field>
        </div>
        <Field label="Access">
          {(a) => (
            <Select {...a} value={access} onChange={(e) => setAccess(e.target.value as 'read' | 'read-write')}>
              <option value="read-write">Read and write</option>
              <option value="read">Read only</option>
            </Select>
          )}
        </Field>
        <Button type="submit" variant="primary" className="mb-5" disabled={grant.isPending}>
          Give access
        </Button>
      </form>
      <p className="px-4 pb-4 text-xs text-muted">
        S3 clients use the endpoint with path-style addressing, for example{' '}
        <code className="font-mono">aws s3 ls s3://{bucket.name} --endpoint-url &lt;endpoint&gt;</code>.
      </p>
    </Panel>
  )
}
