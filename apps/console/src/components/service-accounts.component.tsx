import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { ROLES, type Role } from '../consts/roles.const'
import { useProject, useProjects } from '../hooks/use-resources'
import {
  createAccountKey,
  createAccountToken,
  createServiceAccount,
  listAccountKeys,
  listServiceAccounts,
  revokeAccountKey,
} from '../services/service-account.service'
import { toast } from '../stores/toast.store'
import { awsConfig } from '../utils/aws-config.util'
import { Button } from './ui/button.ui'
import { CopyBlock } from './ui/copy-block.ui'
import { Field, Input, Select } from './ui/field.ui'
import { Panel } from './ui/panel.ui'

const fail = (e: Error) => toast(e.message, 'error')

/** A project's service accounts: make one, then give it an API token or access keys, each secret shown once. */
export function ServiceAccounts() {
  const project = useProject()
  const client = useQueryClient()
  const accounts = useQuery({ queryKey: ['service-accounts', project], queryFn: () => listServiceAccounts(project) })
  const reload = () => client.invalidateQueries({ queryKey: ['service-accounts', project] })
  const [name, setName] = useState('')
  const [role, setRole] = useState<Role>('editor')
  const create = useMutation({
    mutationFn: () => createServiceAccount(project, name, role),
    onSuccess: () => {
      setName('')
      reload()
    },
    onError: fail,
  })
  return (
    <Panel title="Service accounts">
      <div className="grid gap-4 p-4">
        {accounts.data?.map((a) => (
          <Account key={a.id} account={a} />
        ))}
        {accounts.data?.length === 0 && <p className="text-muted">None yet. A service account belongs to this project only, for scripts and CI.</p>}
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Service account name">{(f) => <Input {...f} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
          <Field label="Its role">
            {(f) => (
              <Select {...f} value={role} onChange={(e) => setRole(e.target.value as Role)}>
                {ROLES.map(([id]) => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Button variant="primary" disabled={!name || create.isPending} onClick={() => create.mutate()}>
            Create service account
          </Button>
        </div>
      </div>
    </Panel>
  )
}

function Account({ account }: { account: { id: string; username: string } }) {
  const project = useProject()
  const info = useProjects().data?.find((p) => p.id === project)
  const client = useQueryClient()
  const keys = useQuery({ queryKey: ['account-keys', account.id], queryFn: () => listAccountKeys(project, account.id) })
  const reload = () => client.invalidateQueries({ queryKey: ['account-keys', account.id] })
  const [secret, setSecret] = useState<{ token?: string; key?: { id: string; secret: string } }>({})
  const token = useMutation({
    mutationFn: () => createAccountToken(project, account.id, 'console'),
    onSuccess: (t) => setSecret({ token: t.token }),
    onError: fail,
  })
  const key = useMutation({
    mutationFn: () => createAccountKey(project, account.id),
    onSuccess: (k) => {
      setSecret({ key: k })
      reload()
    },
    onError: fail,
  })
  const revoke = useMutation({ mutationFn: (id: string) => revokeAccountKey(project, account.id, id), onSuccess: reload, onError: fail })
  return (
    <section className="grid gap-2 rounded border border-line p-3" aria-label={`Service account ${account.username}`}>
      <div className="flex flex-wrap items-center gap-3">
        <span className="font-medium">{account.username}</span>
        <Button size="sm" onClick={() => token.mutate()}>
          New API token
        </Button>
        <Button size="sm" onClick={() => key.mutate()}>
          New access key
        </Button>
      </div>
      {secret.token && <CopyBlock label="API token (shown once)" text={secret.token} />}
      {secret.key && info && (
        <>
          <CopyBlock label="Access key (shown once)" text={`${secret.key.id}\n${secret.key.secret}`} />
          <CopyBlock label="AWS CLI profile, for ~/.aws/config" text={awsConfig(secret.key, info, location.origin).profile} />
        </>
      )}
      <ul className="grid gap-1 text-sm">
        {keys.data?.map((k) => (
          <li key={k.id} className="flex items-center gap-3">
            <span className="font-mono">{k.id}</span>
            <Button size="sm" aria-label={`Revoke ${k.id}`} onClick={() => revoke.mutate(k.id)}>
              Revoke
            </Button>
          </li>
        ))}
      </ul>
    </section>
  )
}
