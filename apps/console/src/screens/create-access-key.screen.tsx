import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Link } from 'wouter'
import { Button, buttonClass } from '../components/ui/button.ui'
import { CopyBlock } from '../components/ui/copy-block.ui'
import { Field, Input } from '../components/ui/field.ui'
import { Panel } from '../components/ui/panel.ui'
import { useCreate, useProject, useProjects } from '../hooks/use-resources'
import { type CreateAccessKeyValues, createAccessKeySchema } from '../schemas/create-access-key.schema'
import { createAccessKey } from '../services/access-key.service'
import { awsConfig } from '../utils/aws-config.util'

/**
 * Makes an access key, then shows its secret once, with a ready AWS CLI profile and environment variables
 * for the current project.
 */
export function CreateAccessKeyScreen() {
  const create = useCreate('access-keys', createAccessKey)
  const projectId = useProject()
  const project = useProjects().data?.find((p) => p.id === projectId)
  const form = useForm<CreateAccessKeyValues>({ resolver: zodResolver(createAccessKeySchema), defaultValues: { name: '' } })
  const key = create.data
  return (
    <div className="grid max-w-3xl gap-4">
      <h1 className="text-xl font-semibold">Create access key</h1>
      {!key ? (
        <Panel>
          <form className="grid gap-4 p-4" onSubmit={form.handleSubmit((v) => create.mutate(v))}>
            <Field label="Name (optional)" hint="Say where you'll use it, such as ci or laptop." error={form.formState.errors.name?.message}>
              {(a) => <Input {...a} {...form.register('name')} autoFocus />}
            </Field>
            {create.error && <p className="text-danger">{create.error.message}</p>}
            <div className="flex gap-2">
              <Button type="submit" variant="primary" disabled={create.isPending}>
                Create access key
              </Button>
              <Link href="/access-keys" className={buttonClass()}>
                Cancel
              </Link>
            </div>
          </form>
        </Panel>
      ) : (
        <Panel title={`Access key ${key.name ?? key.id}`}>
          <div className="grid gap-4 p-4">
            <p className="rounded border border-warn/40 bg-warn/10 p-3">Copy the secret now. It isn't shown again; if you lose it, make a new key.</p>
            {project && (
              <>
                <CopyBlock label="AWS CLI profile, for ~/.aws/config" text={awsConfig(key, project, location.origin).profile} />
                <CopyBlock label="Environment variables" text={awsConfig(key, project, location.origin).env} />
              </>
            )}
            <div>
              <Link href="/access-keys" className={buttonClass({ variant: 'primary' })}>
                Done
              </Link>
            </div>
          </div>
        </Panel>
      )}
    </div>
  )
}
