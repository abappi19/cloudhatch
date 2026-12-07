import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, useWatch } from 'react-hook-form'
import { useCreate, useWhenAvailable } from '../../hooks/use-resources'
import { type CreateVpcWithSubnetValues, createVpcWithSubnetSchema } from '../../schemas/create-vpc.schema'
import { createSubnet, createVpc } from '../../services/network.service'
import { Dialog } from '../ui/dialog.ui'
import { Field, Input } from '../ui/field.ui'
import { InlineForm } from './inline-form.component'

/**
 * "Create VPC" from inside another form, as AWS offers it: the VPC only, or the VPC and its first subnet.
 * Hands back the VPC's ID and the subnet's, when there is one.
 */
export function VpcDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (vpcId: string, subnetId?: string) => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Create VPC">
      <VpcForm onClose={onClose} onCreated={onCreated} />
    </Dialog>
  )
}

function VpcForm({ onClose, onCreated }: { onClose: () => void; onCreated: (vpcId: string, subnetId?: string) => void }) {
  const whenAvailable = useWhenAvailable('subnets')
  const create = useCreate('vpcs', async (project: string, v: CreateVpcWithSubnetValues) => {
    const vpc = await createVpc(project, v)
    const subnet = v.subnet ? await createSubnet(project, { vpcId: vpc.id, name: `${v.name}-a`, cidrBlock: v.subnetCidr, nat: v.nat }) : undefined
    if (subnet) await whenAvailable(subnet.id)
    return { vpc, subnet }
  })
  const form = useForm<CreateVpcWithSubnetValues>({
    resolver: zodResolver(createVpcWithSubnetSchema),
    defaultValues: { name: '', cidrBlock: '10.0.0.0/16', subnet: true, subnetCidr: '10.0.1.0/24', nat: true },
  })
  const { register, formState, control } = form
  const subnet = useWatch({ control, name: 'subnet' })
  return (
    <InlineForm
      submitLabel="Create VPC"
      busy={create.isPending}
      error={create.error?.message}
      onCancel={onClose}
      onSubmit={form.handleSubmit(async (v) => {
        const made = await create.mutateAsync(v)
        onCreated(made.vpc.id, made.subnet?.id)
        onClose()
      })}
    >
      <Field label="Name" error={formState.errors.name?.message}>
        {(a) => <Input {...a} {...register('name')} autoFocus placeholder="main" />}
      </Field>
      <Field label="IPv4 CIDR block" hint="A private block from /16 to /28." error={formState.errors.cidrBlock?.message}>
        {(a) => <Input {...a} {...register('cidrBlock')} className="font-mono" />}
      </Field>
      <fieldset className="grid gap-2">
        <legend className="font-medium">Resources to create</legend>
        <label className="flex items-center gap-2">
          <input type="radio" checked={!subnet} onChange={() => form.setValue('subnet', false)} />
          VPC only
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" checked={subnet} onChange={() => form.setValue('subnet', true)} />
          VPC and subnet
        </label>
      </fieldset>
      {subnet && (
        <>
          <Field label="Subnet IPv4 CIDR block" hint="Inside the VPC's block. Named after the VPC, with -a." error={formState.errors.subnetCidr?.message}>
            {(a) => <Input {...a} {...register('subnetCidr')} className="font-mono" />}
          </Field>
          <label className="flex items-center gap-2">
            <input type="checkbox" {...register('nat')} />
            Instances can reach the internet
          </label>
        </>
      )}
    </InlineForm>
  )
}
