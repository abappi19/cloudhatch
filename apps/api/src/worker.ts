import { Elysia } from 'elysia'
import { alarmHandlers } from '@cloudhatch/feature-alarms'
import { imageJobs } from '@cloudhatch/feature-images'
import { instanceJobs } from '@cloudhatch/feature-instances'
import { loadBalancerJobs } from '@cloudhatch/feature-load-balancers'
import { managedJobs } from '@cloudhatch/feature-managed-services'
import { incusFor } from '@cloudhatch/feature-nodes'
import { projectJobs } from '@cloudhatch/feature-projects'
import { snapshotJobs } from '@cloudhatch/feature-snapshots'
import { volumeJobs } from '@cloudhatch/feature-volumes'
import { vpcJobs } from '@cloudhatch/feature-vpcs'
import { combineHandlers, runWorker } from '@cloudhatch/jobs'

// ponytail: L7 load balancers wait for the per-node HAProxy (agent9); until then their jobs fail with this.
const noHaproxy = () => Promise.reject(new Error('L7 load balancers are not available yet.'))

/**
 * Every feature's job handlers, for the one worker. A feature whose jobs are ready adds its set here. Each
 * reaches Incus through `incusFor` (plan, Decisions): volumes and snapshots by project and node, networks and
 * L4 load balancers cluster-wide. Not yet here: auto-scaling (waits for the target groups' address lookup).
 */
export const handlers = combineHandlers(
  instanceJobs,
  imageJobs,
  managedJobs,
  projectJobs,
  alarmHandlers(),
  volumeJobs(incusFor),
  snapshotJobs(incusFor),
  vpcJobs(incusFor()),
  loadBalancerJobs({ incus: incusFor(), haproxy: noHaproxy }),
)

let stopping: AbortController | undefined

/** The job worker, started and stopped with the server. */
export const worker = new Elysia({ name: 'worker' })
  .onStart(() => {
    stopping = new AbortController()
    runWorker(handlers, { signal: stopping.signal })
  })
  .onStop(() => stopping?.abort())
