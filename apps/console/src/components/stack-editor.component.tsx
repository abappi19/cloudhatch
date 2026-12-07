import { zodResolver } from '@hookform/resolvers/zod'
import { Controller, useForm } from 'react-hook-form'
import { useLocation } from 'wouter'
import { useApplyStack, usePlanStack } from '../hooks/use-stack'
import { type StackValues, stackSchema } from '../schemas/stack.schema'
import { toast } from '../stores/toast.store'
import { cn } from '../utils/cn.util'
import { ResourceTypesHelp } from './resource-types-help.component'
import { Button } from './ui/button.ui'
import { CodeEditor } from './ui/code-editor.ui'
import { Field, Input } from './ui/field.ui'
import { Panel } from './ui/panel.ui'

const EXAMPLE = `# A VPC with one subnet. Each resource has a type and its properties;
# !Ref name points at another resource in the template.
resources:
  network:
    type: vpc
    properties:
      name: app
      cidrBlock: 10.20.0.0/16
  web-subnet:
    type: subnet
    properties:
      vpcId: !Ref network
      name: web
      cidrBlock: 10.20.1.0/24
`

const ACTION_TONE: Record<string, string> = { create: 'text-ok', update: 'text-warn', replace: 'text-danger', delete: 'text-danger', 'no-op': 'text-muted' }

/**
 * Write a stack's template, Plan it to see the change set, then Apply. Any edit after a plan clears it, so
 * Apply always matches the plan on screen. `name` is fixed when editing an existing stack.
 */
export function StackEditor({ name, template }: { name?: string; template?: string }) {
  const [, navigate] = useLocation()
  const plan = usePlanStack()
  const apply = useApplyStack()
  const form = useForm<StackValues>({ resolver: zodResolver(stackSchema), defaultValues: { name: name ?? '', template: template ?? EXAMPLE } })
  const errors = form.formState.errors
  const changes = plan.data?.changes
  const real = changes?.filter((c) => c.action !== 'no-op') ?? []
  return (
    <div className="grid gap-4">
      <div className="grid gap-4 xl:grid-cols-[1fr_20rem]">
        <Panel title="Template">
          <form className="grid gap-4 p-4" onSubmit={form.handleSubmit((v) => plan.mutate(v))} onChange={() => plan.reset()}>
            {!name && (
              <Field label="Stack name" error={errors.name?.message}>
                {(a) => <Input {...a} {...form.register('name')} autoFocus className="max-w-80" placeholder="app" />}
              </Field>
            )}
            <Controller
              control={form.control}
              name="template"
              render={({ field }) => (
                <div className="grid gap-1">
                  <span className="font-medium">YAML</span>
                  <CodeEditor aria-label="Template" value={field.value} onChange={(e) => field.onChange(e.target.value)} aria-invalid={!!errors.template} />
                  {errors.template && <p className="text-xs text-danger">{errors.template.message}</p>}
                </div>
              )}
            />
            {plan.error && <pre className="text-danger whitespace-pre-wrap">{plan.error.message}</pre>}
            <div>
              <Button type="submit" variant={changes ? 'secondary' : 'primary'} disabled={plan.isPending}>
                Plan
              </Button>
            </div>
          </form>
        </Panel>
        <ResourceTypesHelp />
      </div>
      {changes && (
        <Panel
          title={real.length ? `Change set: ${real.length} ${real.length === 1 ? 'change' : 'changes'}` : 'Change set: nothing to change'}
          actions={
            <Button
              variant="primary"
              disabled={!real.length || apply.isPending}
              onClick={() =>
                apply.mutate(form.getValues(), {
                  onSuccess: () => {
                    toast(`Applying stack ${form.getValues('name')}.`)
                    navigate('/stacks')
                  },
                })
              }
            >
              Apply
            </Button>
          }
        >
          <table className="w-full">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="px-4 py-2 font-medium">Action</th>
                <th className="px-4 py-2 font-medium">Resource</th>
                <th className="px-4 py-2 font-medium">Type</th>
                <th className="px-4 py-2 font-medium">Changed fields</th>
              </tr>
            </thead>
            <tbody>
              {changes.map((c) => (
                <tr key={c.name} className="border-t border-line">
                  <td className={cn('px-4 py-2 font-medium', ACTION_TONE[c.action])}>{c.action}</td>
                  <td className="px-4 py-2 font-mono text-xs">{c.name}</td>
                  <td className="px-4 py-2">{c.type}</td>
                  <td className="px-4 py-2 font-mono text-xs">{c.changed?.join(', ') ?? '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {apply.error && <p className="p-4 text-danger">{apply.error.message}</p>}
        </Panel>
      )}
    </div>
  )
}
