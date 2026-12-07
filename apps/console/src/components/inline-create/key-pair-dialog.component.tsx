import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { useCreate } from '../../hooks/use-resources'
import { type CreateKeyPairValues, createKeyPairSchema } from '../../schemas/create-key-pair.schema'
import { createKeyPair } from '../../services/key-pair.service'
import { toast } from '../../stores/toast.store'
import { Dialog } from '../ui/dialog.ui'
import { Field, Input, Select } from '../ui/field.ui'
import { InlineForm } from './inline-form.component'

/** Saves `text` as a file, as the browser does for a download link. */
function download(name: string, text: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/x-pem-file' }))
  a.download = name
  a.click()
  URL.revokeObjectURL(a.href)
}

/** "Create key pair" from inside another form: makes the pair, downloads its private key at once (it is shown only now) and hands back its ID. */
export function KeyPairDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Create key pair">
      <KeyPairForm onClose={onClose} onCreated={onCreated} />
    </Dialog>
  )
}

function KeyPairForm({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const create = useCreate('key-pairs', createKeyPair)
  const form = useForm<CreateKeyPairValues>({ resolver: zodResolver(createKeyPairSchema), defaultValues: { name: '', publicKey: '' } })
  return (
    <InlineForm
      submitLabel="Create key pair"
      busy={create.isPending}
      error={create.error?.message}
      onCancel={onClose}
      onSubmit={form.handleSubmit(async (v) => {
        const made = await create.mutateAsync(v)
        if ('privateKey' in made) download(`${made.name}.pem`, made.privateKey as string)
        toast('privateKey' in made ? `Key pair ${made.name} made; its private key was downloaded.` : `Key pair ${made.name} imported.`)
        onCreated(made.id)
        onClose()
      })}
    >
      <Field label="Key pair name" error={form.formState.errors.name?.message}>
        {(a) => <Input {...a} {...form.register('name')} autoFocus placeholder="laptop" />}
      </Field>
      <Field label="Key pair type" hint="The API makes Ed25519 keys. To use an RSA key, import it from Key pairs.">
        {(a) => (
          <Select {...a} defaultValue="ed25519" disabled>
            <option value="ed25519">ED25519</option>
          </Select>
        )}
      </Field>
      <Field label="Private key file format" hint="The private key downloads as a .pem file when you create the pair.">
        {(a) => (
          <Select {...a} defaultValue="pem" disabled>
            <option value="pem">.pem</option>
          </Select>
        )}
      </Field>
    </InlineForm>
  )
}
