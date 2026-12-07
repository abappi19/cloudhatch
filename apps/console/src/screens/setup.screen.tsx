import { zodResolver } from '@hookform/resolvers/zod'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { Redirect, useLocation } from 'wouter'
import { CreateWizard, type WizardStep } from '../components/resource/create-wizard.component'
import { Standalone } from '../components/shell/standalone.component'
import { Field, Input } from '../components/ui/field.ui'
import { KeyValues } from '../components/ui/panel.ui'
import { useRunSetup, useSetupState } from '../hooks/use-session'
import { ROLES, type SetupValues, setupSchema } from '../schemas/setup.schema'

const ROLE_TEXT: Record<(typeof ROLES)[number], string> = {
  control: 'Control plane: runs the API and this console, and keeps the cluster state',
  compute: 'Compute: runs instances',
  storage: 'Storage: holds volumes and buckets',
  edge: 'Edge: runs the load balancers and takes public web traffic',
}

/** The first-run setup, open until it's done once: verifying the machine with the setup token, the admin, the cluster's name, and this machine's roles. */
export function SetupScreen() {
  const state = useSetupState()
  const setup = useRunSetup()
  const [, navigate] = useLocation()
  const form = useForm<SetupValues>({
    resolver: zodResolver(setupSchema),
    defaultValues: { token: '', username: 'admin', password: '', confirm: '', clusterName: '', roles: [...ROLES] },
  })
  const { register, control, formState } = form
  const errors = formState.errors
  const values = useWatch({ control }) as SetupValues
  if (state.data && !state.data.needed) return <Redirect to="/" replace />

  const steps: WizardStep<SetupValues>[] = [
    {
      title: 'Verify this machine',
      fields: ['token'],
      content: (
        <Field
          label="Setup token"
          hint="Run `cloudhatch setup-token` on the machine where cloudhatch is installed (on a Mac, in the Mac terminal). It's only needed once."
          error={errors.token?.message}
        >
          {(a) => <Input {...a} {...register('token')} autoFocus autoComplete="off" className="font-mono" />}
        </Field>
      ),
    },
    {
      title: 'Admin account',
      fields: ['username', 'password', 'confirm'],
      content: (
        <>
          <Field label="Username" error={errors.username?.message}>
            {(a) => <Input {...a} {...register('username')} autoComplete="username" />}
          </Field>
          <Field label="Password" hint="At least 12 characters." error={errors.password?.message}>
            {(a) => <Input {...a} type="password" {...register('password')} autoComplete="new-password" />}
          </Field>
          <Field label="Password again" error={errors.confirm?.message}>
            {(a) => <Input {...a} type="password" {...register('confirm')} autoComplete="new-password" />}
          </Field>
        </>
      ),
    },
    {
      title: 'Cluster name',
      fields: ['clusterName'],
      content: (
        <Field label="Cluster name" hint="Shown in the console and used in internal DNS names." error={errors.clusterName?.message}>
          {(a) => <Input {...a} {...register('clusterName')} placeholder="home-lab" />}
        </Field>
      ),
    },
    {
      title: "This machine's roles",
      fields: ['roles'],
      content: (
        <Controller
          control={control}
          name="roles"
          render={({ field }) => (
            <fieldset className="grid gap-2">
              <legend className="mb-1 font-medium">What this machine does</legend>
              {ROLES.map((role) => (
                <label key={role} className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={field.value.includes(role)}
                    onChange={(e) => field.onChange(e.target.checked ? [...field.value, role] : field.value.filter((r) => r !== role))}
                  />
                  {ROLE_TEXT[role]}
                </label>
              ))}
              <p className="text-xs text-muted">Machines you add later get their own roles when they join.</p>
              {errors.roles && <p className="text-xs text-danger">{errors.roles.message}</p>}
            </fieldset>
          )}
        />
      ),
    },
  ]

  return (
    <Standalone title="Set up cloudhatch" wide>
      <CreateWizard
        form={form}
        steps={steps}
        submitLabel="Finish setup"
        busy={setup.isPending}
        error={setup.error?.message}
        onCancel={() => form.reset()}
        onSubmit={(v) => setup.mutate(v, { onSuccess: () => navigate('/', { replace: true }) })}
        review={
          <KeyValues
            items={[
              ['Admin', values.username],
              ['Cluster name', values.clusterName],
              ['Roles', values.roles.join(', ')],
            ]}
          />
        }
      />
    </Standalone>
  )
}
