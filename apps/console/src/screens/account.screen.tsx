import { TotpCodeForm } from '../components/totp-code-form.component'
import { Button } from '../components/ui/button.ui'
import { CopyId } from '../components/ui/copy-id.ui'
import { Panel } from '../components/ui/panel.ui'
import { QrCode } from '../components/ui/qr-code.ui'
import { useMe } from '../hooks/use-session'
import { useConfirmTotp, useDisableTotp, useStartTotp } from '../hooks/use-totp'
import { toast } from '../stores/toast.store'

/** The signed-in user's own settings: two-factor sign-in with an authenticator app. */
export function AccountScreen() {
  const { data: me } = useMe()
  const start = useStartTotp()
  const confirm = useConfirmTotp()
  const disable = useDisableTotp()
  if (!me) return null
  return (
    <div className="grid max-w-3xl gap-5">
      <h1 className="text-xl font-semibold">Your account</h1>
      <Panel title="Two-factor sign-in">
        <div className="grid gap-4 p-4">
          {me.totpEnabled ? (
            <>
              <p>On. Signing in asks for a code from your authenticator app.</p>
              <TotpCodeForm
                label="Code, to turn it off"
                submit="Turn off two-factor sign-in"
                busy={disable.isPending}
                error={disable.error?.message}
                onCode={(code) => disable.mutate(code, { onSuccess: () => toast('Two-factor sign-in is off.') })}
              />
            </>
          ) : start.data ? (
            <>
              <p>Scan the code with an authenticator app, then enter the 6-digit code it shows.</p>
              <div className="flex flex-wrap items-start gap-6">
                <QrCode value={start.data.uri} label="QR code for your authenticator app" />
                <div className="grid gap-4">
                  <p className="grid gap-1">
                    <span className="text-xs text-muted">Can't scan it? Enter this key in the app:</span>
                    <CopyId value={start.data.secret} />
                  </p>
                  <TotpCodeForm
                    label="Code from the app"
                    submit="Turn on two-factor sign-in"
                    busy={confirm.isPending}
                    error={confirm.error?.message}
                    onCode={(code) => confirm.mutate(code, { onSuccess: () => toast('Two-factor sign-in is on.') })}
                  />
                </div>
              </div>
            </>
          ) : (
            <>
              <p>Off. Turn it on so that signing in needs a code from an app on your phone as well as your password.</p>
              {start.error && <p className="text-danger">{start.error.message}</p>}
              <div>
                <Button variant="primary" disabled={start.isPending} onClick={() => start.mutate()}>
                  Set up two-factor sign-in
                </Button>
              </div>
            </>
          )}
        </div>
      </Panel>
    </div>
  )
}
