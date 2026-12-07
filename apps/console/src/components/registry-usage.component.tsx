import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { useCreateApiToken } from '../hooks/use-api-token'
import { useMe } from '../hooks/use-session'
import { type ApiTokenValues, apiTokenSchema } from '../schemas/api-token.schema'
import type { Resource } from '../types/resource.type'
import { Button } from './ui/button.ui'
import { CopyBlock } from './ui/copy-block.ui'
import { Field, Input } from './ui/field.ui'
import { Panel } from './ui/panel.ui'

/**
 * How to sign in to a registry with Docker and push or pull, and a form for the API token Docker uses as
 * its password. Any user name works; the token decides what may be pushed or pulled.
 */
export function RegistryUsage({ registry }: { registry: Resource }) {
  const { data: me } = useMe()
  const token = useCreateApiToken()
  const form = useForm<ApiTokenValues>({ resolver: zodResolver(apiTokenSchema), defaultValues: { name: `docker-${registry.name}`, expiresInDays: 90 } })
  const host = typeof registry.hostname === 'string' ? registry.hostname : null
  if (!host) return <p className="text-muted">The registry gets its address once its certificate is issued. This page shows how to use it then.</p>
  const user = me?.username ?? 'me'
  return (
    <div className="grid gap-4">
      <Panel title="Sign in with Docker">
        <div className="grid gap-4 p-4">
          <CopyBlock label="Sign in, then paste an API token as the password" text={`docker login ${host} -u ${user}`} />
          <CopyBlock label="Push an image" text={[`docker tag my-app:latest ${host}/my-app:latest`, `docker push ${host}/my-app:latest`].join('\n')} />
          <CopyBlock label="Pull it" text={`docker pull ${host}/my-app:latest`} />
          <p className="text-xs text-muted">Viewers can pull; editors can push and delete.</p>
        </div>
      </Panel>
      <Panel title="API token for Docker">
        {token.data ? (
          <div className="grid gap-3 p-4">
            <p className="rounded border border-warn/40 bg-warn/10 p-3">Copy the token now. It isn't shown again.</p>
            <CopyBlock label="Sign in with this token" text={`echo '${token.data.token}' | docker login ${host} -u ${user} --password-stdin`} />
          </div>
        ) : (
          <form className="flex flex-wrap items-end gap-3 p-4" onSubmit={form.handleSubmit((v) => token.mutate(v))}>
            <div className="min-w-48 flex-1">
              <Field label="Name" error={form.formState.errors.name?.message}>
                {(a) => <Input {...a} {...form.register('name')} />}
              </Field>
            </div>
            <div className="w-32">
              <Field label="Expires in (days)" error={form.formState.errors.expiresInDays?.message}>
                {(a) => <Input {...a} type="number" {...form.register('expiresInDays', { valueAsNumber: true })} />}
              </Field>
            </div>
            <Button type="submit" variant="primary" className="mb-5" disabled={token.isPending}>
              Create API token
            </Button>
            {token.error && <p className="w-full text-danger">{token.error.message}</p>}
          </form>
        )}
      </Panel>
    </div>
  )
}
