import { Elysia } from 'elysia'
import { alarmHandlers } from '@cloudhatch/feature-alarms'
import { imageJobs } from '@cloudhatch/feature-images'
import { instanceJobs } from '@cloudhatch/feature-instances'
import { managedJobs } from '@cloudhatch/feature-managed-services'
import { projectJobs } from '@cloudhatch/feature-projects'
import { combineHandlers, runWorker } from '@cloudhatch/jobs'

/**
 * Every feature's job handlers, for the one worker. A feature whose jobs are ready adds its set here. Not yet
 * here: auto-scaling (needs an instances adapter and the target groups' address lookup), volumes, snapshots,
 * VPCs and load balancers (need the Incus to run on).
 */
export const handlers = combineHandlers(instanceJobs, imageJobs, managedJobs, projectJobs, alarmHandlers())

let stopping: AbortController | undefined

/** The job worker, started and stopped with the server. */
export const worker = new Elysia({ name: 'worker' })
  .onStart(() => {
    stopping = new AbortController()
    runWorker(handlers, { signal: stopping.signal })
  })
  .onStop(() => stopping?.abort())
