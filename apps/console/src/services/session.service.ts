import type { SetupValues } from '../schemas/setup.schema'
import type { SignInValues } from '../schemas/sign-in.schema'
import { api, ok } from './api.service'

/**
 * The first-run setup: the token the install printed, the admin, the cluster's name and this machine's
 * roles. Setup makes the admin but no session, so it then signs in with the password just set.
 */
export async function runSetup({ token, username, password, clusterName, roles }: SetupValues) {
  await ok(api.v1.setup.post({ token, admin: { username, password }, clusterName, roles }))
  return signIn({ username, password })
}

/** Signs in; the API sets the session cookie. A 401 with `totp: true` asks for the code from the authenticator app. */
export const signIn = (values: SignInValues) => ok(api.v1.iam.sessions.post(values))

export const signOut = () => ok(api.v1.iam.sessions.delete())
