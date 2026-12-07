import { api, ok } from './api.service'

/** Starts two-factor setup: a new secret and its otpauth:// URI for the authenticator app. It's off until confirmed. */
export const startTotp = () => ok(api.v1.iam.totp.post())

/** Turns two-factor on with a code from the app, which proves the app has the secret. */
export const confirmTotp = (code: string) => ok(api.v1.iam.totp.confirm.post({ code }))

export const disableTotp = (code: string) => ok(api.v1.iam.totp.delete({ code }))
