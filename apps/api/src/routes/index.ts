import { Elysia } from 'elysia'
import { activityFeature } from '@cloudhatch/feature-activity'
import { alarmsFeature } from '@cloudhatch/feature-alarms'
import { schedulesFeature } from '@cloudhatch/feature-schedules'
import { stacksFeature } from '@cloudhatch/feature-stacks'
import { autoscalingFeature } from '@cloudhatch/feature-autoscaling'
import { bucketsFeature, configureBuckets, revokeAccessKeys } from '@cloudhatch/feature-buckets'
import { imagesFeature } from '@cloudhatch/feature-images'
import { instanceTypesFeature } from '@cloudhatch/feature-instance-types'
import { keyPairsFeature } from '@cloudhatch/feature-keypairs'
import { ec2Feature } from '@cloudhatch/feature-ec2-api'
import { instancesFeature } from '@cloudhatch/feature-instances'
import { applyEdgeConfig, loadBalancersFeature } from '@cloudhatch/feature-load-balancers'
import { secretsFeature } from '@cloudhatch/feature-secrets'
import { configureManaged, managedServicesFeature } from '@cloudhatch/feature-managed-services'
import { logsFeature } from '@cloudhatch/feature-logs'
import { metricsFeature } from '@cloudhatch/feature-metrics'
import { operationsFeature } from '@cloudhatch/feature-operations'
import { nodesFeature } from '@cloudhatch/feature-nodes'
import { overlayFeature } from '@cloudhatch/feature-overlay'
import { accessKeySecret, accessKeysDeleted, iam } from '@cloudhatch/feature-iam'
import { projects } from '@cloudhatch/feature-projects'
import { setup } from '@cloudhatch/feature-setup'
import { snapshotsFeature } from '@cloudhatch/feature-snapshots'
import { volumesFeature } from '@cloudhatch/feature-volumes'
import { vpcsFeature } from '@cloudhatch/feature-vpcs'
import { dnsZonesFeature, ownsZone } from '@cloudhatch/feature-dns-zones'
import { exposureFeature, issueCertificate } from '@cloudhatch/feature-exposure'
import { configureSites, sitesFeature } from '@cloudhatch/feature-sites'
import { healthRoute } from './health.route'

// Every route, laid out like the URLs: a path with one endpoint is a `<segment>.route.ts`, and a prefix
// with several is a folder whose index.ts joins its route files and subfolders. The features' plugins
// join here too.
// Bucket grants become identities on the object store, with each access key's secret from IAM.
configureBuckets({ accessKeySecret })
// A deleted access key's bucket access comes off the object store with it.
accessKeysDeleted.push(revokeAccessKeys)
// Sites get their certificates from the ACME issuer, and count a hostname in the project's own DNS zone as verified.
configureSites({ issueCertificate: (hostname) => issueCertificate(hostname), ownsZone })
// Registries are published on the edge, in the one HAProxy config features/load-balancers writes.
configureManaged({ applyEdge: applyEdgeConfig })

export const routes = new Elysia()
  .use(exposureFeature)
  .use(healthRoute)
  .use(instanceTypesFeature)
  .use(keyPairsFeature)
  .use(imagesFeature)
  .use(instancesFeature)
  .use(ec2Feature)
  .use(nodesFeature)
  .use(overlayFeature)
  .use(iam)
  .use(projects)
  .use(setup)
  .use(activityFeature)
  .use(metricsFeature)
  .use(logsFeature)
  .use(alarmsFeature)
  .use(schedulesFeature)
  .use(stacksFeature)
  .use(autoscalingFeature)
  .use(operationsFeature)
  .use(vpcsFeature)
  .use(dnsZonesFeature)
  .use(volumesFeature)
  .use(snapshotsFeature)
  .use(bucketsFeature)
  .use(sitesFeature)
  .use(loadBalancersFeature)
  .use(managedServicesFeature)
  .use(secretsFeature)
