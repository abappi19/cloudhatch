import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, useWatch } from 'react-hook-form'
import { useCreate, useResources, useWhenAvailable } from '../../hooks/use-resources'
import { type CreateSubnetValues, createSubnetSchema } from '../../schemas/create-subnet.schema'
import { createSubnet } from '../../services/network.service'
import { Dialog } from '../ui/dialog.ui'
import { Field, Input, Select } from '../ui/field.ui'
import { InlineForm } from './inline-form.component'

/** "Create subnet" from inside another form, in `vpcId` or, without it, in the VPC picked here. Hands back the new subnet's ID. */
export function SubnetDialog({ open, vpcId, onClose, onCreated }: { open: boolean; vpcId?: string; onClose: () => void; onCreated: (id: string) => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Create subnet">
      <SubnetForm vpcId={vpcId} onClose={onClose} onCreated={onCreated} />
    </Dialog>
  )
}

function SubnetForm({ vpcId, onClose, onCreated }: { vpcId?: string; onClose: () => void; onCreated: (id: string) => void }) {
  const vpcs = useResources('vpcs')
  const create = useCreate('subnets', createSubnet)
  const whenAvailable = useWhenAvailable('subnets')
  const form = useForm<CreateSubnetValues>({
    resolver: zodResolver(createSubnetSchema),
    defaultValues: { vpcId: vpcId ?? '', name: '', cidrBlock: '', nat: true },
  })
  const { register, formState, control } = form
  const vpcValue = useWatch({ control, name: 'vpcId' })
  const vpc = vpcs.data?.find((x) => x.id === vpcValue)
  return (
    <InlineForm
      submitLabel="Create subnet"
      busy={create.isPending}
      error={create.error?.message}
      onCancel={onClose}
      onSubmit={form.handleSubmit(async (v) => {
        const made = await create.mutateAsync(v)
        await whenAvailable(made.id)
        onCreated(made.id)
        onClose()
      })}
    >
      <Field label="VPC" error={formState.errors.vpcId?.message}>
        {(a) => (
          <Select {...a} {...register('vpcId')} disabled={!!vpcId}>
            <option value="">Pick a VPC</option>
            {vpcs.data?.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name} ({String(x.cidrBlock)})
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label="Subnet name" error={formState.errors.name?.message}>
        {(a) => <Input {...a} {...register('name')} autoFocus placeholder="main-a" />}
      </Field>
      <Field
        label="IPv4 subnet CIDR block"
        hint={vpc ? `Inside the VPC's ${String(vpc.cidrBlock)}, from /16 to /28.` : 'Inside the VPC’s range.'}
        error={formState.errors.cidrBlock?.message}
      >
        {(a) => <Input {...a} {...register('cidrBlock')} className="font-mono" placeholder="10.0.1.0/24" />}
      </Field>
      <label className="flex items-center gap-2">
        <input type="checkbox" {...register('nat')} />
        Instances can reach the internet
      </label>
    </InlineForm>
  )
}
