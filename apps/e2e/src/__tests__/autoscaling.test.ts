import { expect, test } from 'vitest'
import { runJobsNow, signedIn, startStack, until } from './stack'

const stack = await startStack()
const { inProject } = await signedIn(stack)

/** The group's instances running in Incus, making its jobs due until there are `count`. */
const reach = (count: number) =>
  until(() => {
    runJobsNow(stack)
    return [...stack.incus.instances.values()].filter((i) => i.status === 'Running').length === count
  }, `${count} running instances`)

test('a group scales out and in', async () => {
  // A long grace keeps its instances out of service, so no metric is read and the sizes alone drive it.
  const group = (
    await inProject('POST', '/autoscaling-groups', {
      name: 'web',
      launchTemplate: { instanceType: 't2.small', image: 'debian-12' },
      minSize: 1,
      maxSize: 3,
      targetValue: 50,
      healthCheckGraceSeconds: 3600,
    })
  ).body
  await reach(1)
  expect((await inProject('PATCH', `/autoscaling-groups/${group.id}`, { desiredCapacity: 3 })).status).toBe(200)
  await reach(3)
  await inProject('PATCH', `/autoscaling-groups/${group.id}`, { desiredCapacity: 1 })
  await reach(1)
})
