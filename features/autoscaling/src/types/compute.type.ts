/** What each instance a group launches is made from. */
export type LaunchTemplate = { instanceType: string; image: string; keyPairId?: string; userData?: string; subnetId?: string }

/** What auto-scaling needs from features/instances. Every call must be safe to repeat. */
export type InstancesApi = {
  /** Launches an instance and returns its ID. The same `token` gives back the same instance, never a second one. */
  launch(input: { projectId: string; token: string; name: string; template: LaunchTemplate; actor: string }): Promise<string>
  /** Terminates the instance; one already gone is fine. */
  terminate(input: { projectId: string; instanceId: string; actor: string }): Promise<void>
  /** `running` when it is up; anything else (`pending`, `stopped`, undefined once gone) counts as not healthy. */
  status(projectId: string, instanceId: string): Promise<string | undefined>
}

/** What auto-scaling needs from features/load-balancers. Every call must be safe to repeat. */
export type TargetGroupsApi = {
  register(input: { projectId: string; targetGroupId: string; instanceId: string }): Promise<void>
  deregister(input: { projectId: string; targetGroupId: string; instanceId: string }): Promise<void>
}
