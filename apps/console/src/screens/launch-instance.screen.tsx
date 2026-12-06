import { zodResolver } from '@hookform/resolvers/zod'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { Link, useLocation } from 'wouter'
import { ChoiceList } from '../components/choice-list.component'
import { CreateWizard, type WizardStep } from '../components/resource/create-wizard.component'
import { Field, Input, Select, Textarea } from '../components/ui/field.ui'
import { KeyValues } from '../components/ui/panel.ui'
import { useInstanceTypes, useLaunchInstance } from '../hooks/use-instances'
import { useResources } from '../hooks/use-resources'
import { type LaunchValues, launchSchema } from '../schemas/launch-instance.schema'
import { toast } from '../stores/toast.store'
import { formatField } from '../utils/format.util'

/** "Launch instance": name and image, type, key pair, network, storage, user data, then a review. */
export function LaunchInstanceScreen() {
  const [, navigate] = useLocation()
  const images = useResources('images')
  const keyPairs = useResources('key-pairs')
  const vpcs = useResources('vpcs')
  const subnets = useResources('subnets')
  const groups = useResources('security-groups')
  const types = useInstanceTypes()
  const launch = useLaunchInstance()
  const form = useForm<LaunchValues>({
    resolver: zodResolver(launchSchema),
    defaultValues: { name: '', image: '', type: 't-small', keyPair: null, vpc: '', subnet: '', securityGroups: ['default'], diskGb: 20, userData: '' },
  })
  const { register, control, setValue, formState } = form
  const errors = formState.errors
  const values = useWatch({ control }) as LaunchValues
  const type = types.data?.find((t) => t.name === values.type)

  const steps: WizardStep<LaunchValues>[] = [
    {
      title: 'Name and image',
      fields: ['name', 'image'],
      content: (
        <>
          <Field label="Name" hint="Lowercase letters, digits and -. It becomes the machine's hostname." error={errors.name?.message}>
            {(a) => <Input {...a} {...register('name')} autoFocus placeholder="web-3" />}
          </Field>
          <Controller
            control={control}
            name="image"
            render={({ field }) => (
              <ChoiceList
                name="image"
                label="Image"
                value={field.value}
                onChange={field.onChange}
                error={errors.image?.message}
                options={(images.data ?? []).map((i) => ({
                  value: i.name,
                  title: i.name,
                  detail: `${i.os ?? ''} ${i.visibility === 'private' ? '(yours)' : ''}`,
                }))}
              />
            )}
          />
        </>
      ),
    },
    {
      title: 'Instance type',
      fields: ['type'],
      content: (
        <Controller
          control={control}
          name="type"
          render={({ field }) => (
            <ChoiceList
              name="type"
              label="Size"
              value={field.value}
              onChange={(name) => {
                field.onChange(name)
                const disk = types.data?.find((t) => t.name === name)?.diskGb
                if (disk) setValue('diskGb', disk)
              }}
              error={errors.type?.message}
              options={(types.data ?? []).map((t) => ({
                value: t.name,
                title: t.name,
                detail: `${t.cpus} vCPU, ${formatField('memoryMb', t.memoryMb)} memory, ${t.diskGb} GB disk`,
              }))}
            />
          )}
        />
      ),
    },
    {
      title: 'Key pair',
      fields: ['keyPair'],
      content: (
        <Field
          label="Key pair"
          hint={
            <>
              The public key goes into the instance, so you can sign in with SSH. Add one under{' '}
              <Link href="/key-pairs" className="text-accent hover:underline">
                Key pairs
              </Link>
              .
            </>
          }
        >
          {(a) => (
            <Select {...a} {...register('keyPair', { setValueAs: (v) => v || null })}>
              <option value="">None (sign in through the browser console)</option>
              {keyPairs.data?.map((k) => (
                <option key={k.id} value={k.name}>
                  {k.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
      ),
    },
    {
      title: 'Network',
      fields: ['vpc', 'subnet', 'securityGroups'],
      content: (
        <>
          <Field label="VPC" error={errors.vpc?.message}>
            {(a) => (
              <Select {...a} {...register('vpc', { onChange: () => setValue('subnet', '') })}>
                <option value="">Pick a VPC</option>
                {vpcs.data?.map((v) => (
                  <option key={v.id} value={v.name}>
                    {v.name} ({String(v.cidr)})
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Subnet" error={errors.subnet?.message}>
            {(a) => (
              <Select {...a} {...register('subnet')} disabled={!values.vpc}>
                <option value="">Pick a subnet</option>
                {subnets.data
                  ?.filter((s) => s.vpc === values.vpc)
                  .map((s) => (
                    <option key={s.id} value={s.name}>
                      {s.name} ({String(s.cidr)})
                    </option>
                  ))}
              </Select>
            )}
          </Field>
          <fieldset className="grid gap-1.5">
            <legend className="mb-1 font-medium">Security groups</legend>
            {groups.data?.map((g) => (
              <label key={g.id} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={values.securityGroups.includes(g.name)}
                  onChange={(e) =>
                    setValue('securityGroups', e.target.checked ? [...values.securityGroups, g.name] : values.securityGroups.filter((n) => n !== g.name), {
                      shouldValidate: formState.isSubmitted,
                    })
                  }
                />
                <span className="font-medium">{g.name}</span>
                <span className="text-muted">{String(g.description ?? '')}</span>
              </label>
            ))}
            {errors.securityGroups && <p className="text-xs text-danger">{errors.securityGroups.message}</p>}
          </fieldset>
        </>
      ),
    },
    {
      title: 'Storage',
      fields: ['diskGb'],
      content: (
        <Field label="Root disk size (GB)" hint={type && `The ${type.name} type comes with ${type.diskGb} GB.`} error={errors.diskGb?.message}>
          {(a) => <Input {...a} type="number" min={1} className="max-w-40" {...register('diskGb', { valueAsNumber: true })} />}
        </Field>
      ),
    },
    {
      title: 'User data',
      fields: ['userData'],
      content: (
        <Field label="User data (optional)" hint="A cloud-init config or a shell script, run once on first boot." error={errors.userData?.message}>
          {(a) => <Textarea {...a} rows={8} placeholder={'#cloud-config\npackages:\n  - nginx'} {...register('userData')} />}
        </Field>
      ),
    },
  ]

  return (
    <div className="grid gap-4">
      <h1 className="text-xl font-semibold">Launch instance</h1>
      <CreateWizard
        form={form}
        steps={steps}
        submitLabel="Launch instance"
        busy={launch.isPending}
        error={launch.error?.message}
        onCancel={() => navigate('/instances')}
        onSubmit={(v) =>
          launch.mutate(v, {
            onSuccess: (instance) => {
              toast(`Launching ${instance.name}.`)
              navigate(`/instances/${instance.id}`)
            },
          })
        }
        review={
          <KeyValues
            items={[
              ['Name', values.name],
              ['Image', values.image],
              ['Instance type', type ? `${type.name}: ${type.cpus} vCPU, ${formatField('memoryMb', type.memoryMb)}` : values.type],
              ['Key pair', values.keyPair ?? 'None'],
              ['VPC', values.vpc],
              ['Subnet', values.subnet],
              ['Security groups', values.securityGroups.join(', ')],
              ['Root disk', `${values.diskGb} GB`],
              ['User data', values.userData ? `${values.userData.split('\n').length} lines` : 'None'],
            ]}
          />
        }
      />
    </div>
  )
}
