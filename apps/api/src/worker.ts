import { Elysia } from 'elysia'
import { env } from '@cloudhatch/core/consts/env'
import { alarmHandlers } from '@cloudhatch/feature-alarms'
import { scheduleHandlers } from '@cloudhatch/feature-schedules'
import { stackHandlers } from '@cloudhatch/feature-stacks'
import { autoscalingHandlers } from '@cloudhatch/feature-autoscaling'
import { bucketJobs, uploadBackup } from '@cloudhatch/feature-buckets'
import { dnsZoneJobs, powerdns } from '@cloudhatch/feature-dns-zones'
import { exposureJobs } from '@cloudhatch/feature-exposure'
import { imageJobs } from '@cloudhatch/feature-images'
import { instanceJobs, instancesApi, resolveAddress } from '@cloudhatch/feature-instances'
import { applyEdgeConfig, loadBalancerJobs, targetGroupsApi } from '@cloudhatch/feature-load-balancers'
import { managedJobs } from '@cloudhatch/feature-managed-services'
import { incusFor } from '@cloudhatch/feature-nodes'
import { operationsHandlers, scheduleBackups } from '@cloudhatch/feature-operations'
import { projectJobs } from '@cloudhatch/feature-projects'
import { instanceSnapshotJobs, snapshotJobs } from '@cloudhatch/feature-snapshots'
import { siteJobs } from '@cloudhatch/feature-sites'
import { volumeJobs } from '@cloudhatch/feature-volumes'
import { vpcJobs } from '@cloudhatch/feature-vpcs'
import { combineHandlers, runWorker } from '@cloudhatch/jobs'

/**
 * Every feature's job handlers, for the one worker. A feature whose jobs are ready adds its set here. Each
 * reaches Incus through `incusFor` (plan, Decisions): volumes and snapshots by project and node, networks and
 * L4 load balancers cluster-wide.
 */
export const handlers = combineHandlers(
  exposureJobs,
  instanceJobs,
  imageJobs,
  managedJobs,
  projectJobs,
  alarmHandlers(),
  scheduleHandlers(),
  stackHandlers,
  operationsHandlers({ upload: uploadBackup }),
  autoscalingHandlers({ instances: instancesApi, targetGroups: targetGroupsApi(resolveAddress) }),
  volumeJobs(incusFor),
  snapshotJobs(incusFor),
  instanceSnapshotJobs(incusFor),
  bucketJobs,
  vpcJobs(incusFor()),
  dnsZoneJobs(powerdns({ url: env.CLOUDHATCH_POWERDNS_URL, apiKey: env.CLOUDHATCH_POWERDNS_API_KEY }), env.CLOUDHATCH_DNS_NAMESERVERS),
  loadBalancerJobs({ incus: incusFor(), applyEdge: applyEdgeConfig }),
  siteJobs({ applyHaproxy: applyEdgeConfig }),
)

let stopping: AbortController | undefined

/** The job worker, started and stopped with the server. */
export const worker = new Elysia({ name: 'worker' })
  .onStart(() => {
    stopping = new AbortController()
    runWorker(handlers, { signal: stopping.signal })
    // The daily database backup: queued once, then it queues itself.
    scheduleBackups().catch((error) => console.error(`Scheduling the database backups failed: ${(error as Error).message}`))
  })
  .onStop(() => stopping?.abort())
