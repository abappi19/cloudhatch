import { migrate } from '@cloudhatch/db/migrate'
import { nodeRoles } from '@cloudhatch/db/schema/nodes.schema'
import { Password, Username } from '@cloudhatch/feature-iam'
import { getCluster, issueSetupToken, setUp, type SetupInput } from '@cloudhatch/feature-setup'

/** Checks the flags of `init --non-interactive` and turns them into the setup's input. Throws with what's wrong. */
export function initInput(
  flags: { 'admin-username'?: string; 'cluster-name'?: string; roles?: string },
  password = process.env.CLOUDHATCH_ADMIN_PASSWORD,
): SetupInput {
  const username = flags['admin-username'] ?? ''
  const roles = (flags.roles ?? 'control,compute').split(',').filter(Boolean)
  const problems = [
    !new RegExp(Username.pattern!).test(username) && `--admin-username: ${Username.description}.`,
    (password ?? '').length < Password.minLength! && `CLOUDHATCH_ADMIN_PASSWORD: the admin's password, at least ${Password.minLength} characters.`,
    !flags['cluster-name'] && '--cluster-name: the name the console shows for this cluster.',
    (!roles.length || roles.some((r) => !(nodeRoles as readonly string[]).includes(r))) && `--roles: a comma-separated list of ${nodeRoles.join(', ')}.`,
  ].filter(Boolean)
  if (problems.length) throw new Error(`init --non-interactive needs:\n  ${problems.join('\n  ')}`)
  return { admin: { username, password: password! }, clusterName: flags['cluster-name']!, roles: roles as SetupInput['roles'] }
}

/**
 * The first-run setup without the console, for automation: the same as the console's setup wizard. Run
 * where the control plane's database is (the same CLOUDHATCH_DB as the service).
 */
export async function initCluster(input: SetupInput) {
  migrate()
  if ((await getCluster())?.setupAt) throw new Error('This cluster is already set up.')
  const done = await setUp(input)
  if (!done) throw new Error(`The username ${input.admin.username} is taken.`)
  return done
}

/**
 * A new one-time setup token for the console, or undefined when setup is done. It's kept in the database as a hash,
 * which the running service reads, so this works against it without a terminal; the newest token is the one that works.
 */
export async function setupToken() {
  migrate()
  return issueSetupToken()
}
