import { Elysia } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { can } from '@cloudhatch/feature-projects'
import { addressActions } from '../services/addresses.service'
import { catalogActions } from '../services/catalog.service'
import { instanceActions } from '../services/instances.service'
import { keyPairActions } from '../services/key-pairs.service'
import { securityGroupActions } from '../services/security-groups.service'
import { volumeActions } from '../services/volumes.service'
import type { Params } from '../utils/query.util'
import { Ec2Error, ec2ErrorResponse, ec2Response } from '../utils/xml.util'

const actions = { ...instanceActions, ...catalogActions, ...keyPairActions, ...securityGroupActions, ...volumeActions, ...addressActions }

/** The EC2 actions this API answers, for the docs' AWS coverage page. */
export const ec2Actions = Object.keys(actions).toSorted()

// The project is the region the request is signed for (`aws ec2 --region prj-… --endpoint-url …/ec2`).
const signedRegion = (authorization: string | undefined) => authorization?.match(/Credential=[^/]+\/\d{8}\/([^/]+)\//)?.[1]

/**
 * The EC2 query API: one POST of form-encoded `Action=…&Version=2016-11-15&…`, signed with an access key
 * (SigV4), answered in EC2's XML. Describe actions need `instance.read` on the project, the rest `instance.change`.
 */
export const ec2Route = new Elysia({ prefix: '/ec2' }).use(guard).post(
  '/',
  async ({ body, headers, principal }) => {
    const params = { ...(body as Params) }
    try {
      const action = actions[params.Action ?? '']
      if (!action) throw new Ec2Error('InvalidAction', `The action ${params.Action} is not valid for this web service`)
      const projectId = signedRegion(headers.authorization)
      if (!projectId) throw new Ec2Error('AuthFailure', 'Sign the request with an access key, for the project as its region', 401)
      if (!(await can(principal ?? null, projectId, params.Action!.startsWith('Describe') ? 'instance.read' : 'instance.change')))
        throw new Ec2Error('UnauthorizedOperation', `You are not allowed to ${params.Action} in ${projectId}`, 403)
      return ec2Response(params.Action!, await action({ projectId, actor: principal!.id }, params))
    } catch (error) {
      if (error instanceof Ec2Error) return ec2ErrorResponse(error)
      throw error
    }
  },
  { detail: { tags: ['Compute'], summary: 'The EC2 query API (form-encoded Action=…, answered in XML), for the AWS CLI and SDKs' } },
)
