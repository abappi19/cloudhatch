import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { Link, useLocation } from 'wouter'
import { KeyPairDialog } from '../components/inline-create/key-pair-dialog.component'
import { SecurityGroupDialog } from '../components/inline-create/security-group-dialog.component'
import { SubnetDialog } from '../components/inline-create/subnet-dialog.component'
import { VpcDialog } from '../components/inline-create/vpc-dialog.component'
import { ChoiceList } from '../components/choice-list.component'
import { CreateWizard, type WizardStep } from '../components/resource/create-wizard.component'
import { Field, Input, Select, Textarea } from '../components/ui/field.ui'
import { LinkButton } from '../components/ui/link-button.ui'
import { KeyValues } from '../components/ui/panel.ui'
import { useClusterHealth } from '../hooks/use-cluster'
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
  const nodes = useClusterHealth().data?.nodes
  // Every launch here is a VM, which needs /dev/kvm on a node: say so before the 409.
  const noKvm = nodes?.length ? nodes.find((n) => !n.kvm)?.kvmReason || 'no node has /dev/kvm' : undefined
  const kvmMissing = !!nodes?.length && !nodes.some((n) => n.kvm)
  const [creating, setCreating] = useState<'key-pair' | 'vpc' | 'subnet' | 'security-group' | null>(null)
  const launch = useLaunchInstance()
  const form = useForm<LaunchValues>({
    resolver: zodResolver(launchSchema),
    defaultValues: { name: '', imageId: '', instanceType: 't-small', keyPairId: '', vpc: '', subnetId: '', securityGroupIds: [], userData: '' },
  })
  const { register, control, setValue, formState } = form
  const errors = formState.errors
  const values = useWatch({ control }) as LaunchValues
  const type = types.data?.find((t) => t.name === values.instanceType)
  const nameOf = (rows: { id: string; name: string }[] | undefined, id: string) => rows?.find((r) => r.id === id)?.name ?? id

  const steps: WizardStep<LaunchValues>[] = [
    {
      title: 'Name and image',
      fields: ['name', 'imageId'],
      content: (
        <>
          <Field label="Name" hint="Lowercase letters, digits and -. It becomes the machine's hostname." error={errors.name?.message}>
            {(a) => <Input {...a} {...register('name')} autoFocus placeholder="web-3" />}
          </Field>
          <Controller
            control={control}
            name="imageId"
            render={({ field }) => (
              <ChoiceList
                name="imageId"
                label="Image"
                value={field.value}
                onChange={field.onChange}
                error={errors.imageId?.message}
                options={(images.data ?? []).map((i) => ({ value: i.id, title: i.name, detail: i.public ? 'Public' : 'Yours' }))}
              />
            )}
          />
        </>
      ),
    },
    {
      title: 'Instance type',
      fields: ['instanceType'],
      content: (
        <>
          {kvmMissing && (
            <p role="note" className="text-xs text-danger">
              VMs can't start here: {noKvm}
            </p>
          )}
          <Controller
            control={control}
            name="instanceType"
            render={({ field }) => (
              <ChoiceList
                name="instanceType"
                label="Size"
                value={field.value}
                onChange={field.onChange}
                error={errors.instanceType?.message}
                options={(types.data ?? []).map((t) => ({
                  value: t.name,
                  title: t.name,
                  detail: `${t.cpus} vCPU, ${formatField('memoryMb', t.memoryMb)} memory, ${t.diskGb} GB disk`,
                }))}
              />
            )}
          />
        </>
      ),
    },
    {
      title: 'Key pair',
      fields: ['keyPairId'],
      content: (
        <Field
          label="Key pair"
          hint={
            <>
              The public key goes into the instance, so you can sign in with SSH.{' '}
              <LinkButton onClick={() => setCreating('key-pair')}>Create new key pair</LinkButton>
            </>
          }
        >
          {(a) => (
            <Select {...a} {...register('keyPairId')}>
              <option value="">None</option>
              {keyPairs.data?.map((k) => (
                <option key={k.id} value={k.id}>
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
      fields: ['vpc', 'subnetId', 'securityGroupIds'],
      content: (
        <>
          <Field
            label="VPC"
            hint={
              <>
                Leave it empty to use the project's default network. <LinkButton onClick={() => setCreating('vpc')}>Create new VPC</LinkButton>
              </>
            }
          >
            {(a) => (
              <Select
                {...a}
                {...register('vpc', {
                  onChange: () => {
                    setValue('subnetId', '')
                    setValue('securityGroupIds', [])
                  },
                })}
              >
                <option value="">Default network</option>
                {vpcs.data?.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} ({String(v.cidr)})
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field
            label="Subnet"
            hint={
              values.vpc ? <LinkButton onClick={() => setCreating('subnet')}>Create new subnet</LinkButton> : 'Pick a VPC first to choose or create a subnet.'
            }
          >
            {(a) => (
              <Controller
                control={control}
                name="subnetId"
                render={({ field }) => (
                  <Select {...a} {...field} disabled={!values.vpc}>
                    <option value="">Pick a subnet</option>
                    {subnets.data
                      ?.filter((s) => s.vpcId === values.vpc)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({String(s.cidr)})
                        </option>
                      ))}
                  </Select>
                )}
              />
            )}
          </Field>
          {values.vpc && (
            <fieldset className="space-y-1">
              <legend className="text-sm font-medium">Security groups</legend>
              {groups.data
                ?.filter((g) => g.vpcId === values.vpc)
                .map((g) => (
                  <label key={g.id} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" value={g.id} {...register('securityGroupIds')} />
                    {g.name}
                  </label>
                ))}
              <LinkButton className="text-sm" onClick={() => setCreating('security-group')}>
                Create security group
              </LinkButton>
            </fieldset>
          )}
        </>
      ),
    },
    {
      title: 'Storage',
      fields: [],
      content: (
        <p>
          The root disk is {type ? `${type.diskGb} GB, the size of the ${type.name} type` : 'the size of the instance type'}. Attach more disks from{' '}
          <Link href="/volumes" className="text-accent hover:underline">
            Volumes
          </Link>{' '}
          once the instance runs.
        </p>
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

  const close = () => setCreating(null)
  return (
    <div className="grid gap-4">
      <h1 className="text-xl font-semibold">Launch instance</h1>
      {/* Beside the wizard's form, not in it: a form inside a form would submit the wizard too. */}
      <KeyPairDialog open={creating === 'key-pair'} onClose={close} onCreated={(id) => setValue('keyPairId', id)} />
      <VpcDialog
        open={creating === 'vpc'}
        onClose={close}
        onCreated={(vpc, subnet) => {
          setValue('vpc', vpc)
          setValue('subnetId', subnet ?? '')
          setValue('securityGroupIds', [])
        }}
      />
      <SubnetDialog open={creating === 'subnet'} vpcId={values.vpc} onClose={close} onCreated={(id) => setValue('subnetId', id)} />
      <SecurityGroupDialog
        open={creating === 'security-group'}
        vpcId={values.vpc}
        onClose={close}
        onCreated={(id) => setValue('securityGroupIds', [...values.securityGroupIds, id])}
      />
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
              ['Image', nameOf(images.data, values.imageId)],
              ['Instance type', type ? `${type.name}: ${type.cpus} vCPU, ${formatField('memoryMb', type.memoryMb)}` : values.instanceType],
              ['Key pair', values.keyPairId ? nameOf(keyPairs.data, values.keyPairId) : 'None'],
              ['Network', values.subnetId ? `${nameOf(vpcs.data, values.vpc)}, ${nameOf(subnets.data, values.subnetId)}` : 'Default network'],
              ['Root disk', type ? `${type.diskGb} GB` : '–'],
              ['User data', values.userData ? `${values.userData.split('\n').length} lines` : 'None'],
            ]}
          />
        }
      />
    </div>
  )
}
