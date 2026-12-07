import { Elysia } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { record } from '@cloudhatch/feature-iam'
import { requestCertificate } from '../../services/jobs/certificate.job'

export const certificateRoute = new Elysia().use(guard).post(
  '/certificate',
  async ({ principal, status }) => {
    const job = await requestCertificate(principal!.id)
    if (!job) return status(409, { message: 'Set the domain first.' })
    await record(principal ?? null, { resourceType: 'certificate', resourceId: 'exposure', action: 'exposure.certificate.request', jobId: job.id })
    return status(202, { jobId: job.id })
  },
  { detail: { summary: 'Get a new certificate now', description: 'Queues an ACME order; certificates also renew by themselves 30 days before they end.' } },
)
