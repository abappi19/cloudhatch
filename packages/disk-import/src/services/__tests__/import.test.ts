import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, expect, test } from 'vitest'
import { startFakeIncus } from '@cloudhatch/fake-incus'
import { importDisk, type Run } from '../import.service'

const socket = join(tmpdir(), `cloudhatch-disk-import-${process.pid}.sock`)
const incus = startFakeIncus(socket)
afterAll(() => incus.stop())

const OVF = `<Envelope><References><File ovf:href="../../etc/web.vmdk" ovf:id="file1"/></References>
<DiskSection><Disk ovf:capacity="20" ovf:capacityAllocationUnits="byte * 2^30" ovf:fileRef="file1"/></DiskSection>
<Item><rasd:ResourceType>3</rasd:ResourceType><rasd:VirtualQuantity>2</rasd:VirtualQuantity></Item>
<Item><rasd:ResourceType>4</rasd:ResourceType><rasd:VirtualQuantity>4096</rasd:VirtualQuantity></Item></Envelope>`

// Stands in for tar and qemu-img: records each command and writes the files the real ones would.
function fakeTools() {
  const calls: string[][] = []
  const exec: Run = async (cmd) => {
    calls.push(cmd)
    if (cmd[0] === 'tar' && cmd[1] === '-xf') {
      writeFileSync(join(cmd[4]!, 'web.ovf'), OVF)
      writeFileSync(join(cmd[4]!, 'web.vmdk'), 'vmdk')
    }
    if (cmd[1] === 'convert') writeFileSync(cmd.at(-1)!, 'qcow2')
    if (cmd[1] === 'info') return JSON.stringify({ 'virtual-size': 20 * 2 ** 30 })
    if (cmd[0] === 'tar' && cmd[1] === '-cf') writeFileSync(cmd[2]!, `image of ${readFileSync(join(cmd[4]!, 'metadata.yaml'), 'utf8')}`)
    return ''
  }
  return { calls, exec }
}
const workDir = join(tmpdir(), `cloudhatch-disk-import-work-${process.pid}`)
mkdirSync(workDir, { recursive: true })
const fetchTo = async (_: string, to: string) => void (await Bun.write(to, 'disk'))

test('unpacks an OVA, converts its disk and uploads the image to Incus', async () => {
  const { calls, exec } = fakeTools()
  const made = await importDisk({ url: 'https://example.com/web.ova', format: 'ova', name: 'web', socket, project: 'prj-a' }, { exec, fetchTo, workDir })
  expect(made).toMatchObject({ diskGb: 20, cpus: 2, memoryMb: 4096 })
  expect(incus.images.has(made.fingerprint)).toBe(true)
  const convert = calls.find((c) => c[1] === 'convert')!
  expect(convert.slice(0, 6)).toEqual(['qemu-img', 'convert', '-f', 'vmdk', '-O', 'qcow2'])
  expect(convert[6]).toMatch(/cloudhatch-import-[^/]+\/web\.vmdk$/) // the OVF's ../../ path stays in the import's folder
})

test('converts a raw disk as it is, and cleans up after a failure', async () => {
  const { calls, exec } = fakeTools()
  await importDisk({ url: 'https://example.com/disk.img', format: 'raw', name: 'disk', socket, project: 'prj-a' }, { exec, fetchTo, workDir })
  expect(calls.find((c) => c[1] === 'convert')!.slice(2, 4)).toEqual(['-f', 'raw'])
  const failing: Run = async () => {
    throw new Error('qemu-img failed: unknown format')
  }
  await expect(importDisk({ url: 'x', format: 'qcow2', name: 'bad', socket, project: 'prj-a' }, { exec: failing, fetchTo, workDir })).rejects.toThrow(
    'unknown format',
  )
  expect(await Array.fromAsync(new Bun.Glob('cloudhatch-import-*').scan({ cwd: workDir, onlyFiles: false }))).toEqual([])
})
