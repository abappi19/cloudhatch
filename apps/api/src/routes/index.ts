import { Elysia } from 'elysia'
import { instanceTypesFeature } from '@cloudhatch/feature-instance-types'
import { keyPairsFeature } from '@cloudhatch/feature-keypairs'
import { nodesFeature } from '@cloudhatch/feature-nodes'
import { iam } from '@cloudhatch/feature-iam'
import { projects } from '@cloudhatch/feature-projects'
import { setup } from '@cloudhatch/feature-setup'
import { healthRoute } from './health.route'

// Every route, laid out like the URLs: a path with one endpoint is a `<segment>.route.ts`, and a prefix
// with several is a folder whose index.ts joins its route files and subfolders. The features' plugins
// join here too.
export const routes = new Elysia().use(healthRoute).use(instanceTypesFeature).use(keyPairsFeature).use(nodesFeature).use(iam).use(projects).use(setup)
