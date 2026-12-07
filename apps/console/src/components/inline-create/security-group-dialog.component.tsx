import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, useWatch } from 'react-hook-form'
import { useCreate } from '../../hooks/use-resources'
import { type InlineSecurityGroupValues, inlineSecurityGroupSchema } from '../../schemas/inline-security-group.schema'
import { createSecurityGroup } from '../../services/network.service'
import { Dialog } from '../ui/dialog.ui'
import { Field, Input } from '../ui/field.ui'
import { InlineForm } from './inline-form.component'

/** "Create security group" in `vpcId` from inside another form: a name and SSH, HTTP and HTTPS inbound rules as checkboxes. Hands back the group's ID. */
export function SecurityGroupDialog({
  open,
  vpcId,
  onClose,
  onCreated,
}: {
  open: boolean
  vpcId: string
  onClose: () => void
  onCreated: (id: string) => void
}) {
  return (
    <Dialog open={open} onClose={onClose} title="Create security group">
      <SecurityGroupForm vpcId={vpcId} onClose={onClose} onCreated={onCreated} />
    </Dialog>
  )
}

function SecurityGroupForm({ vpcId, onClose, onCreated }: { vpcId: string; onClose: () => void; onCreated: (id: string) => void }) {
  const create = useCreate('security-groups', createSecurityGroup)
  const form = useForm<InlineSecurityGroupValues>({
    resolver: zodResolver(inlineSecurityGroupSchema),
    defaultValues: { name: '', description: '', ssh: true, sshSource: '0.0.0.0/0', http: false, https: false },
  })
  const { register, formState, control } = form
  const ssh = useWatch({ control, name: 'ssh' })
  return (
    <InlineForm
      submitLabel="Create security group"
      busy={create.isPending}
      error={create.error?.message}
      onCancel={onClose}
      onSubmit={form.handleSubmit(async (v) => {
        const everywhere = '0.0.0.0/0'
        const ingress = [
          ...(v.ssh ? [{ protocol: 'tcp' as const, ports: '22', cidrBlock: v.sshSource, description: 'SSH' }] : []),
          ...(v.http ? [{ protocol: 'tcp' as const, ports: '80', cidrBlock: everywhere, description: 'HTTP' }] : []),
          ...(v.https ? [{ protocol: 'tcp' as const, ports: '443', cidrBlock: everywhere, description: 'HTTPS' }] : []),
        ]
        const made = await create.mutateAsync({ vpcId, name: v.name, description: v.description, ingress })
        onCreated(made.id)
        onClose()
      })}
    >
      <Field label="Security group name" error={formState.errors.name?.message}>
        {(a) => <Input {...a} {...register('name')} autoFocus placeholder="web" />}
      </Field>
      <Field label="Description" hint="Optional.">
        {(a) => <Input {...a} {...register('description')} />}
      </Field>
      <fieldset className="grid gap-2">
        <legend className="font-medium">Inbound rules</legend>
        <label className="flex items-center gap-2">
          <input type="checkbox" {...register('ssh')} />
          Allow SSH traffic (TCP 22)
        </label>
        {ssh && (
          <Field label="SSH from" hint="Anywhere is 0.0.0.0/0. Use a narrower block to limit who can connect." error={formState.errors.sshSource?.message}>
            {(a) => <Input {...a} {...register('sshSource')} className="font-mono" />}
          </Field>
        )}
        <label className="flex items-center gap-2">
          <input type="checkbox" {...register('https')} />
          Allow HTTPS traffic from the internet (TCP 443)
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" {...register('http')} />
          Allow HTTP traffic from the internet (TCP 80)
        </label>
      </fieldset>
    </InlineForm>
  )
}
