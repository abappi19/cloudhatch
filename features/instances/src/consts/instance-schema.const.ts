import { t } from 'elysia'
import { instanceKinds, instanceStates } from '../db/instances.schema'

/** An instance as the API returns it, for the OpenAPI spec and the console's typed client. */
export const InstanceSchema = t.Object({
  id: t.String(),
  projectId: t.String(),
  name: t.String(),
  kind: t.UnionEnum(instanceKinds),
  instanceType: t.String(),
  imageId: t.String(),
  keyPairId: t.Nullable(t.String()),
  userData: t.Nullable(t.String()),
  subnetId: t.Nullable(t.String()),
  securityGroupIds: t.Array(t.String()),
  rootDiskGb: t.Nullable(t.Integer()),
  nodeId: t.Nullable(t.String()),
  clientToken: t.Nullable(t.String()),
  state: t.UnionEnum(instanceStates),
  createdAt: t.Date(),
  privateIp: t.Nullable(t.String()),
  publicIp: t.Nullable(t.String()),
})
