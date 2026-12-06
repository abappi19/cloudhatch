import { Elysia, t } from 'elysia'
import { guard, type Principal } from '@cloudhatch/core/middlewares/guard'
import { principalFromAccessKey } from '@cloudhatch/feature-iam'
import { can } from '@cloudhatch/feature-projects'
import { engines, type EngineName } from '@cloudhatch/managed'
import { detail } from '../../consts/shapes.const'
import { signToken, type Access } from '../../services/registry/token.service'
import { loadService } from '../../services/services.service'

// Who an API token (or the admin token) signs in as, by the guard's own checks.
const whoami = new Elysia().use(guard).get('/whoami', ({ principal }) => principal)
async function principalOf(token: string) {
  const res = await whoami.handle(new Request('http://localhost/whoami', { headers: { authorization: `Bearer ${token}` } }))
  return res.ok ? ((await res.json()) as Principal) : undefined
}

const TTL = 300

// /v1/registry/token: the token service registries send clients to (`docker login` and every push or pull).
// The client signs in with HTTP Basic: an access key's ID and secret, or any user name and an API token. It gets pull where
// its role reads the project's managed services, and push and delete where it changes them.
export const registryTokenRoute = new Elysia().get(
  '/v1/registry/token',
  async ({ query, headers, request, status, set }) => {
    const basic = headers.authorization?.match(/^Basic (.+)$/)?.[1]
    const [user = '', ...rest] = basic ? Buffer.from(basic, 'base64').toString().split(':') : []
    const password = rest.join(':')
    // An access key's ID and secret, or any user name and an API token.
    const principal = password ? ((await principalFromAccessKey(user, password)) ?? (await principalOf(password))) : undefined
    if (!principal) {
      set.headers['www-authenticate'] = 'Basic realm="cloudhatch"'
      return status(401, 'Sign in with an access key (ID and secret) or an API token as the password')
    }
    const service = await loadService(query.service).catch(() => undefined)
    if (!service || service.status === 'deleted' || !engines[service.engine as EngineName].tokenAuth) return status(404, 'No such registry')
    if (!(await can(principal, service.projectId, 'managed.read'))) return status(403, "Your role on this project doesn't allow pulling from it")
    const mayChange = await can(principal, service.projectId, 'managed.change')
    // Read raw: a scope repeats, and its actions hold commas, which array query parsing would split.
    const access: Access[] = new URL(request.url).searchParams.getAll('scope').flatMap((scope) => {
      const [type, name, actions] = [
        scope.slice(0, scope.indexOf(':')),
        scope.slice(scope.indexOf(':') + 1, scope.lastIndexOf(':')),
        scope.slice(scope.lastIndexOf(':') + 1),
      ]
      const granted = actions.split(',').filter((action) => action === 'pull' || mayChange)
      return type === 'repository' && name && granted.length ? [{ type, name, actions: granted }] : []
    })
    const signed = await signToken(service, principal.id, access, TTL)
    return { token: signed, access_token: signed, expires_in: TTL, issued_at: new Date().toISOString() }
  },
  {
    query: t.Object({
      service: t.String({ description: "The registry's managed service ID" }),
      scope: t.Optional(t.String({ description: 'Such as `repository:web/api:pull,push`; may repeat' })),
      account: t.Optional(t.String()),
    }),
    detail: detail('Managed services', 'Issue a registry sign-in token (the registry token protocol)'),
  },
)
