// The fake's networks, network ACLs, and each network's forwards and load balancers, which Incus answers
// synchronously. Each is a map by its key: the name, or the listen address for forwards and load balancers.

type Item = Record<string, unknown>
type Answer = (code: number, body?: unknown) => Response

export function fakeNetworks() {
  const networks = new Map<string, Item>()
  const acls = new Map<string, Item>()
  const children = new Map<string, Map<string, Item>>() // `<network>/forwards` and `<network>/load-balancers`

  function crud(items: Map<string, Item>, keyField: string, key: string | undefined, method: string, body: Item | undefined, answer: Answer, extra: Item = {}) {
    if (!key) {
      if (method === 'GET') return answer(200, [...items.values()])
      if (method !== 'POST') return answer(405)
      const id = String(body?.[keyField] ?? '')
      if (items.has(id)) return answer(409, `${id} already exists`)
      items.set(id, { ...extra, ...body })
      return answer(200, null)
    }
    const item = items.get(key)
    if (!item) return answer(404, 'Not found')
    if (method === 'GET') return answer(200, item)
    if (method === 'PUT') items.set(key, { ...item, ...body, [keyField]: key })
    else if (method === 'DELETE') items.delete(key)
    else return answer(405)
    return answer(200, null)
  }

  /** Answers /1.0/networks… and /1.0/network-acls…, or returns undefined for any other path. */
  function handle(method: string, parts: string[], body: Item | undefined, answer: Answer) {
    const [area, key, sub, subKey] = parts
    if (area === 'network-acls') return crud(acls, 'name', key, method, body, answer)
    if (area !== 'networks') return undefined
    if (!sub) {
      // Incus refuses to delete a network that something still uses; here, a forward or a load balancer.
      if (method === 'DELETE' && key && [...children].some(([path, items]) => path.startsWith(`${key}/`) && items.size))
        return answer(400, 'The network is currently in use')
      return crud(networks, 'name', key, method, body, answer, { managed: true, status: 'Created', used_by: [] })
    }
    if (!key || !networks.has(key) || (sub !== 'forwards' && sub !== 'load-balancers')) return answer(404, 'Not found')
    const path = `${key}/${sub}`
    if (!children.has(path)) children.set(path, new Map())
    return crud(children.get(path)!, 'listen_address', subKey, method, body, answer)
  }

  return { networks, acls, children, handle }
}
