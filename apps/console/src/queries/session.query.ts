import { api, ok } from '../services/api.service'
import type { Me } from '../types/resource.type'

/** Whether the first-run setup is done, and the cluster's name once it is. */
export const getSetup = () => ok(api.v1.setup.get())

/** The signed-in user, or null when nobody is. The admin token from the environment shows as `admin`. */
export async function getMe(): Promise<Me | null> {
  const { data, error, status } = await api.v1.iam.me.get()
  if (status === 401) return null
  if (error) throw error
  return data.user ?? { id: 'admin', username: 'admin', admin: true }
}
