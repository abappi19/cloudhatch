import { http } from '../services/api.service'
import type { Me } from '../types/resource.type'

/** Whether the first-run setup still has to happen. */
export const getSetup = () => http<{ needed: boolean }>('GET', '/v1/setup')

/** The signed-in user, or null when nobody is. */
export const getMe = () => http<Me>('GET', '/v1/me').catch((error) => (error.status === 401 ? null : Promise.reject(error)))
