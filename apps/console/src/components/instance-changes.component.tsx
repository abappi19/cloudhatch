import { useState } from 'react'
import { useInstanceChanges, useInstanceTypes } from '../hooks/use-instances'
import { useResources } from '../hooks/use-resources'
import { toast } from '../stores/toast.store'
import type { Instance } from '../types/resource.type'
import { Button } from './ui/button.ui'
import { Field, Input, Select } from './ui/field.ui'

const failed = (error: Error) => toast(error.message, 'error')

/** Grows the root disk, and attaches an available volume from the instance's node. */
export function StorageChanges({ instance, rootDiskGb }: { instance: Instance; rootDiskGb: number }) {
  const { grow, attach } = useInstanceChanges(instance.id)
  const volumes = useResources('volumes').data?.filter((v) => v.status === 'available' && (!v.nodeId || v.nodeId === instance.nodeId)) ?? []
  const [gb, setGb] = useState(String(rootDiskGb + 10))
  const [volume, setVolume] = useState('')
  return (
    <div className="flex flex-wrap items-end gap-4 border-t border-line p-4">
      <Field label="Root disk (GB)">
        {(a) => <Input {...a} type="number" min={rootDiskGb + 1} value={gb} onChange={(e) => setGb(e.target.value)} className="w-28" />}
      </Field>
      <Button onClick={() => grow.mutate(Number(gb), { onError: failed })} disabled={grow.isPending || Number(gb) <= rootDiskGb}>
        Grow root disk
      </Button>
      <Field label="Volume">
        {(a) => (
          <Select {...a} value={volume} onChange={(e) => setVolume(e.target.value)}>
            <option value="">Pick a volume</option>
            {volumes.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name} ({String(v.sizeGib)} GiB)
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Button onClick={() => attach.mutate(volume, { onError: failed, onSuccess: () => setVolume('') })} disabled={!volume || attach.isPending}>
        Attach volume
      </Button>
    </div>
  )
}

/** Gives the instance an allocated elastic IP, once it has a private address in a subnet. */
export function AddressChanges({ instance }: { instance: Instance }) {
  const { associate } = useInstanceChanges(instance.id)
  const free = useResources('elastic-ips').data?.filter((e) => e.status === 'allocated') ?? []
  const [eip, setEip] = useState('')
  if (!instance.subnetId || !instance.privateIp) return null
  const target = { id: instance.id, subnetId: instance.subnetId, privateIp: instance.privateIp }
  return (
    <div className="flex flex-wrap items-end gap-4 border-t border-line p-4">
      <Field label="Elastic IP">
        {(a) => (
          <Select {...a} value={eip} onChange={(e) => setEip(e.target.value)}>
            <option value="">Pick an elastic IP</option>
            {free.map((e) => (
              <option key={e.id} value={e.id}>
                {String(e.address)}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Button
        onClick={() => associate.mutate({ eip, instance: target }, { onError: failed, onSuccess: () => setEip('') })}
        disabled={!eip || associate.isPending}
      >
        Associate
      </Button>
    </div>
  )
}

/** Another instance type, which Incus applies to a stopped instance only. */
export function TypeChanges({ instance }: { instance: Instance }) {
  const { changeType } = useInstanceChanges(instance.id)
  const types = useInstanceTypes().data ?? []
  const [type, setType] = useState(instance.instanceType)
  const stopped = instance.state === 'stopped'
  return (
    <div className="flex flex-wrap items-end gap-4 border-t border-line p-4">
      <Field label="Instance type" hint={stopped ? undefined : 'Stop the instance to change its type.'}>
        {(a) => (
          <Select {...a} value={type} disabled={!stopped} onChange={(e) => setType(e.target.value)}>
            {types.map((t) => (
              <option key={t.name} value={t.name}>
                {t.name}: {t.cpus} vCPU, {t.memoryMb / 1024} GB
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Button onClick={() => changeType.mutate(type, { onError: failed })} disabled={!stopped || type === instance.instanceType || changeType.isPending}>
        Change type
      </Button>
    </div>
  )
}
