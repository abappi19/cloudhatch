import type { Handlers } from '@cloudhatch/jobs'
import { createInstance } from './create-job.service'
import { evacuateNode } from './evacuate-job.service'
import { powerJobs } from './power-jobs.service'
import { resizeInstance } from './resize-job.service'

/** Every instance job, by kind, for the API's job worker. */
export const instanceJobs: Handlers = { 'instance.create': createInstance, ...powerJobs, 'instance.resize': resizeInstance, 'node.evacuate': evacuateNode }
