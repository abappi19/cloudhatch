import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Link } from 'wouter'
import { Button, buttonClass } from '../components/ui/button.ui'
import { CopyBlock } from '../components/ui/copy-block.ui'
import { Field, Input, Textarea } from '../components/ui/field.ui'
import { Panel } from '../components/ui/panel.ui'
import { useCreate } from '../hooks/use-resources'
import { type CreateKeyPairValues, createKeyPairSchema } from '../schemas/create-key-pair.schema'
import { createKeyPair } from '../services/key-pair.service'

/** Imports a public key, or makes a new pair and shows its private key once, with a download. */
export function CreateKeyPairScreen() {
  const create = useCreate('key-pairs', createKeyPair)
  const form = useForm<CreateKeyPairValues>({ resolver: zodResolver(createKeyPairSchema), defaultValues: { name: '', publicKey: '' } })
  const made = create.data
  const privateKey = made && 'privateKey' in made ? (made.privateKey as string) : null
  return (
    <div className="grid max-w-3xl gap-4">
      <h1 className="text-xl font-semibold">Create key pair</h1>
      {!made ? (
        <Panel>
          <form className="grid gap-4 p-4" onSubmit={form.handleSubmit((v) => create.mutate(v))}>
            <Field label="Name" error={form.formState.errors.name?.message}>
              {(a) => <Input {...a} {...form.register('name')} autoFocus placeholder="laptop" />}
            </Field>
            <Field
              label="Public key to import (optional)"
              hint="An OpenSSH line, such as the contents of ~/.ssh/id_ed25519.pub. Leave it empty to make a new pair."
            >
              {(a) => <Textarea {...a} rows={3} {...form.register('publicKey')} placeholder="ssh-ed25519 AAAA… you@laptop" />}
            </Field>
            {create.error && <p className="text-danger">{create.error.message}</p>}
            <div className="flex gap-2">
              <Button type="submit" variant="primary" disabled={create.isPending}>
                Create key pair
              </Button>
              <Link href="/key-pairs" className={buttonClass()}>
                Cancel
              </Link>
            </div>
          </form>
        </Panel>
      ) : (
        <Panel title={`Key pair ${made.name}`}>
          <div className="grid gap-4 p-4">
            {privateKey ? (
              <>
                <p className="rounded border border-warn/40 bg-warn/10 p-3">Save the private key now. It isn't stored and isn't shown again.</p>
                <div>
                  <a
                    className={buttonClass({ variant: 'primary' })}
                    download={`${made.name}.pem`}
                    href={URL.createObjectURL(new Blob([privateKey], { type: 'application/x-pem-file' }))}
                  >
                    Download {made.name}.pem
                  </a>
                </div>
                <CopyBlock label="Then sign in with" text={`chmod 600 ${made.name}.pem\nssh -i ${made.name}.pem debian@<instance address>`} />
              </>
            ) : (
              <p>Imported. Pick it when you launch an instance.</p>
            )}
            <div>
              <Link href="/key-pairs" className={buttonClass()}>
                Done
              </Link>
            </div>
          </div>
        </Panel>
      )}
    </div>
  )
}
