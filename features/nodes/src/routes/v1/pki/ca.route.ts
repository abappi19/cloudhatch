import { Elysia } from 'elysia'
import { caCertificate } from '@cloudhatch/feature-pki'

/** GET /v1/pki/ca, on the join listener: the internal CA, which a joining node checks against its token's fingerprint. */
export const caRoute = new Elysia().get('/pki/ca', () => caCertificate())
