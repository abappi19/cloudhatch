import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { type TotpCodeValues, totpCodeSchema } from '../schemas/totp-code.schema'
import { Button } from './ui/button.ui'
import { Field, Input } from './ui/field.ui'

/** A 6-digit code and the button that sends it. */
export function TotpCodeForm({
  label,
  submit,
  busy,
  error,
  onCode,
}: {
  label: string
  submit: string
  busy: boolean
  error?: string
  onCode: (code: string) => void
}) {
  const { register, handleSubmit, formState } = useForm<TotpCodeValues>({ resolver: zodResolver(totpCodeSchema), defaultValues: { code: '' } })
  return (
    <form className="grid max-w-xs gap-3" onSubmit={handleSubmit(({ code }) => onCode(code))}>
      <Field label={label} error={formState.errors.code?.message ?? error}>
        {(a) => <Input {...a} {...register('code')} inputMode="numeric" autoComplete="one-time-code" maxLength={6} className="font-mono tracking-widest" />}
      </Field>
      <Button type="submit" variant="primary" disabled={busy}>
        {submit}
      </Button>
    </form>
  )
}
