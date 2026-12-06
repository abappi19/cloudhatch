import type { SetupValues } from '../schemas/setup.schema'
import type { SignInValues } from '../schemas/sign-in.schema'
import type { Me } from '../types/resource.type'
import { http } from './api.service'

/** The first-run setup: the token the install printed, the admin, the cluster's name and this machine's roles. */
export const runSetup = ({ confirm: _, ...values }: SetupValues) => http<{ ok: true }>('POST', '/v1/setup', values)

/** Signs in; the API sets the session cookie. A 401 with `totpRequired` asks for the code from the authenticator app. */
export const signIn = (values: SignInValues) => http<Me>('POST', '/v1/auth/sign-in', values)

export const signOut = () => http<{ ok: true }>('POST', '/v1/auth/sign-out')
