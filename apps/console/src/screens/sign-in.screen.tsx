import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useLocation, useSearchParams } from 'wouter'
import { Standalone } from '../components/shell/standalone.component'
import { Button } from '../components/ui/button.ui'
import { Field, Input } from '../components/ui/field.ui'
import { useSignIn } from '../hooks/use-session'
import { type SignInValues, signInSchema } from '../schemas/sign-in.schema'
import { ApiError } from '../services/api.service'

// Only a path on this site, so a crafted link can't send someone elsewhere after signing in.
const safeNext = (next: string | null) => (next?.startsWith('/') && !next.startsWith('//') ? next : '/')

/** Username and password, then the 6-digit code when the account has two-factor on. */
export function SignInScreen() {
  const [params] = useSearchParams()
  const [, navigate] = useLocation()
  const signIn = useSignIn()
  const [needsCode, setNeedsCode] = useState(false)
  const form = useForm<SignInValues>({ resolver: zodResolver(signInSchema), defaultValues: { username: '', password: '' } })
  const { register, handleSubmit, formState } = form
  const errors = formState.errors
  const codeAsked = (e: unknown) => e instanceof ApiError && (e.body as { value?: { totp?: boolean } } | undefined)?.value?.totp === true

  return (
    <Standalone title="Sign in to the console">
      <form
        className="grid gap-4"
        onSubmit={handleSubmit((v) =>
          signIn.mutate(v, {
            onSuccess: () => navigate(safeNext(params.get('next')), { replace: true }),
            onError: (e) => codeAsked(e) && setNeedsCode(true),
          }),
        )}
      >
        <Field label="Username" error={errors.username?.message}>
          {(a) => <Input {...a} {...register('username')} autoComplete="username" autoFocus />}
        </Field>
        <Field label="Password" error={errors.password?.message}>
          {(a) => <Input {...a} type="password" {...register('password')} autoComplete="current-password" />}
        </Field>
        {needsCode && (
          <Field label="Code from your authenticator app" error={errors.code?.message}>
            {(a) => (
              <Input
                {...a}
                {...register('code')}
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                autoFocus
                className="font-mono tracking-widest"
              />
            )}
          </Field>
        )}
        {signIn.error && !codeAsked(signIn.error) && <p className="text-danger">{signIn.error.message}</p>}
        <Button type="submit" variant="primary" disabled={signIn.isPending}>
          Sign in
        </Button>
      </form>
    </Standalone>
  )
}
