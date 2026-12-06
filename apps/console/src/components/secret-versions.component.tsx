import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useAddSecretVersion, useSecret, useSecretValue } from '../hooks/use-secret'
import { type SecretValue, secretValueSchema } from '../schemas/secret.schema'
import { toast } from '../stores/toast.store'
import { Button } from './ui/button.ui'
import { Field, Input } from './ui/field.ui'
import { Panel } from './ui/panel.ui'
import { Time } from './ui/time.ui'

/**
 * A secret's value, hidden until an editor reveals it (the API logs each read and refuses viewers), its
 * versions, and a form to set a new value.
 */
export function SecretVersions({ id }: { id: string }) {
  const [revealed, setRevealed] = useState(false)
  const secret = useSecret(id)
  const value = useSecretValue(id, revealed)
  const add = useAddSecretVersion(id)
  const form = useForm<SecretValue>({ resolver: zodResolver(secretValueSchema), defaultValues: { value: '' } })
  return (
    <div className="grid gap-4">
      <Panel
        title="Current value"
        actions={
          <Button onClick={() => setRevealed(!revealed)} aria-pressed={revealed}>
            {revealed ? 'Hide' : 'Reveal'}
          </Button>
        }
      >
        <div className="p-4">
          {!revealed ? (
            <p className="font-mono tracking-widest text-muted" aria-label="Hidden value">
              ••••••••••••
            </p>
          ) : value.isPending ? (
            <p className="text-muted">Reading…</p>
          ) : value.error ? (
            <p className="text-danger">{value.error.message}</p>
          ) : (
            <pre className="overflow-x-auto font-mono text-xs break-all whitespace-pre-wrap">{JSON.stringify(value.data).replace(/^"|"$/g, '')}</pre>
          )}
          <p className="mt-2 text-xs text-muted">Only editors can reveal it, and each reveal shows in the activity.</p>
        </div>
      </Panel>
      <Panel title="Versions">
        <ul className="divide-y divide-line">
          {secret.data?.versions.map((v) => (
            <li key={v.version} className="flex justify-between px-4 py-2">
              <span>Version {v.version}</span>
              <Time iso={v.createdAt} />
            </li>
          ))}
        </ul>
        <form
          className="flex flex-wrap items-end gap-3 border-t border-line p-4"
          onSubmit={form.handleSubmit(({ value: next }) =>
            add.mutate(next, {
              onSuccess: () => {
                toast('Saved a new version.')
                form.reset()
                setRevealed(false)
              },
            }),
          )}
        >
          <div className="min-w-60 flex-1">
            <Field label="New value" error={form.formState.errors.value?.message ?? add.error?.message}>
              {(a) => <Input {...a} type="password" autoComplete="new-password" className="font-mono" {...form.register('value')} />}
            </Field>
          </div>
          <Button type="submit" variant="primary" className="mb-5" disabled={add.isPending}>
            Save new version
          </Button>
        </form>
      </Panel>
    </div>
  )
}
