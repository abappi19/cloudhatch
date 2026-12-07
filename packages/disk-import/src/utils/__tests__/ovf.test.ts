import { expect, test } from 'vitest'
import { parseOvf } from '../ovf.util'

// Trimmed from an OVA as VMware exports one.
const OVF = `<?xml version="1.0" encoding="UTF-8"?>
<Envelope xmlns="http://schemas.dmtf.org/ovf/envelope/1" xmlns:ovf="http://schemas.dmtf.org/ovf/envelope/1"
  xmlns:rasd="http://schemas.dmtf.org/wbem/wscim/1/cim-schema/2/CIM_ResourceAllocationSettingData">
  <References>
    <File ovf:href="web-disk1.vmdk" ovf:id="file1" ovf:size="1073741824"/>
    <File ovf:href="web-disk2.vmdk" ovf:id="file2" ovf:size="1024"/>
  </References>
  <DiskSection>
    <Disk ovf:capacity="20" ovf:capacityAllocationUnits="byte * 2^30" ovf:diskId="vmdisk1" ovf:fileRef="file1" ovf:format="http://www.vmware.com/interfaces/specifications/vmdk.html#streamOptimized"/>
    <Disk ovf:capacity="10737418240" ovf:diskId="vmdisk2" ovf:fileRef="file2"/>
  </DiskSection>
  <VirtualSystem ovf:id="web">
    <VirtualHardwareSection>
      <Item><rasd:AllocationUnits>hertz * 10^6</rasd:AllocationUnits><rasd:ResourceType>3</rasd:ResourceType><rasd:VirtualQuantity>4</rasd:VirtualQuantity></Item>
      <Item><rasd:AllocationUnits>byte * 2^20</rasd:AllocationUnits><rasd:ResourceType>4</rasd:ResourceType><rasd:VirtualQuantity>8192</rasd:VirtualQuantity></Item>
    </VirtualHardwareSection>
  </VirtualSystem>
</Envelope>`

test('reads the CPUs, the memory and the disks in order', () => {
  expect(parseOvf(OVF)).toEqual({
    cpus: 4,
    memoryMb: 8192,
    disks: [
      { file: 'web-disk1.vmdk', capacityGb: 20 },
      { file: 'web-disk2.vmdk', capacityGb: 10 },
    ],
  })
})

test('takes memory in GB and leaves out what is missing', () => {
  const ovf = OVF.replace('byte * 2^20', 'byte * 2^30')
    .replace('>8192<', '>2<')
    .replace(/<Item>[^\n]*ResourceType>3<[^\n]*\n/, '')
  expect(parseOvf(ovf)).toMatchObject({ cpus: undefined, memoryMb: 2048 })
  expect(parseOvf('<Envelope/>')).toEqual({ cpus: undefined, memoryMb: undefined, disks: [] })
})
