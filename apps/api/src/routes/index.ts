import { Elysia } from 'elysia'
import { activityFeature } from '@cloudhatch/feature-activity'
import { alarmsFeature } from '@cloudhatch/feature-alarms'
import { autoscalingFeature } from '@cloudhatch/feature-autoscaling'
import { imagesFeature } from '@cloudhatch/feature-images'
import { instanceTypesFeature } from '@cloudhatch/feature-instance-types'
import { keyPairsFeature } from '@cloudhatch/feature-keypairs'
import { ec2Feature } from '@cloudhatch/feature-ec2-api'
import { instancesFeature } from '@cloudhatch/feature-instances'
import { loadBalancersFeature } from '@cloudhatch/feature-load-balancers'
import { managedServicesFeature } from '@cloudhatch/feature-managed-services'
import { logsFeature } from '@cloudhatch/feature-logs'
import { metricsFeature } from '@cloudhatch/feature-metrics'
import { operationsFeature } from '@cloudhatch/feature-operations'
import { nodesFeature } from '@cloudhatch/feature-nodes'
import { iam } from '@cloudhatch/feature-iam'
import { projects } from '@cloudhatch/feature-projects'
import { setup } from '@cloudhatch/feature-setup'
import { vpcsFeature } from '@cloudhatch/feature-vpcs'
import { healthRoute } from './health.route'

// Every route, laid out like the URLs: a path with one endpoint is a `<segment>.route.ts`, and a prefix
// with several is a folder whose index.ts joins its route files and subfolders. The features' plugins
// join here too.
export const routes = new Elysia()
  .use(healthRoute)
  .use(instanceTypesFeature)
  .use(keyPairsFeature)
  .use(imagesFeature)
  .use(instancesFeature)
  .use(ec2Feature)
  .use(nodesFeature)
  .use(iam)
  .use(projects)
  .use(setup)
  .use(activityFeature)
  .use(metricsFeature)
  .use(logsFeature)
  .use(alarmsFeature)
  .use(autoscalingFeature)
  .use(operationsFeature)
  .use(vpcsFeature)
  .use(loadBalancersFeature)
  .use(managedServicesFeature)
