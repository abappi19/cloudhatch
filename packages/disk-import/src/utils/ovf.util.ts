// An OVF descriptor (the .ovf in an OVA), read for what an import needs: the VM's CPUs and memory, and its
// disks in order. Element names are matched without their namespace prefix, as exporters differ.

const tag = (name: string) => `(?:[\\w-]+:)?${name}`
const text = (xml: string, name: string) => xml.match(new RegExp(`<${tag(name)}>([^<]*)</${tag(name)}>`))?.[1]?.trim()
const attr = (element: string, name: string) => element.match(new RegExp(`${tag(name)}="([^"]*)"`))?.[1]

/** `byte` (the default for disks), `byte * 2^20` (the default for memory), `byte * 2^30`, `MegaBytes`, `GigaBytes` as a factor to MiB. */
function toMb(units: string | undefined) {
  if (/^\s*byte\s*$/i.test(units ?? '')) return 1 / 2 ** 20
  const power = units?.match(/2\s*\^\s*(\d+)/)?.[1]
  if (power) return 2 ** Number(power) / 2 ** 20
  return /giga/i.test(units ?? '') ? 1024 : 1
}

export type Ovf = { cpus?: number; memoryMb?: number; disks: { file: string; capacityGb?: number }[] }

export function parseOvf(xml: string): Ovf {
  const items = xml.match(new RegExp(`<${tag('Item')}\\b[\\s\\S]*?</${tag('Item')}>`, 'g')) ?? []
  const quantity = (type: string) => {
    const item = items.find((i) => text(i, 'ResourceType') === type)
    return item ? { value: Number(text(item, 'VirtualQuantity')), units: text(item, 'AllocationUnits') } : undefined
  }
  const cpu = quantity('3')
  const memory = quantity('4')
  const files = new Map((xml.match(new RegExp(`<${tag('File')}\\b[^>]*>`, 'g')) ?? []).map((f) => [attr(f, 'id'), attr(f, 'href')]))
  const disks = (xml.match(new RegExp(`<${tag('Disk')}\\b[^>]*>`, 'g')) ?? []).flatMap((d) => {
    const file = files.get(attr(d, 'fileRef'))
    const capacity = Number(attr(d, 'capacity'))
    return file ? [{ file, capacityGb: capacity ? Math.ceil((capacity * toMb(attr(d, 'capacityAllocationUnits') ?? 'byte')) / 1024) : undefined }] : []
  })
  return {
    cpus: cpu?.value || undefined,
    memoryMb: memory ? Math.round(memory.value * toMb(memory.units)) : undefined,
    disks,
  }
}
