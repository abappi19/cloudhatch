import { expect, test } from 'vitest'
import { INCUS } from '../../consts/incus.const'
import { parseOsRelease } from '../../utils/os-release.util'
import { haproxySteps } from '../haproxy-install.service'
import { describePath, type HostFacts, hostPath, qemuSteps } from '../host-path.service'
import { incusInstallSteps } from '../incus-install.service'
import { qemuImgInstallSteps } from '../qemu-img-install.service'
import { wireguardInstallSteps } from '../wireguard-install.service'

const none = () => null
const systemd: HostFacts = { which: none, init: 'systemd', immutable: false }
const openrc: HostFacts = { which: none, init: 'openrc', immutable: false }

/** Every step command of the node's packages on `os`, as one list. */
const steps = (os: string, init: HostFacts['init'] = 'systemd') => {
  const release = parseOsRelease(os)
  return [
    ...incusInstallSteps(release, INCUS, none, init),
    ...wireguardInstallSteps(release, false, none),
    ...qemuImgInstallSteps(release, false, none),
    ...haproxySteps(release, none, init),
  ].map((step) => ('run' in step ? step.run.join(' ') : 'download' in step ? `download ${step.to}` : `write ${step.write}`))
}

const ARCH = 'NAME="Arch Linux"\nID=arch\nBUILD_ID=rolling\n'
const MANJARO = 'NAME="Manjaro Linux"\nID=manjaro\nID_LIKE=arch\n'
const TUMBLEWEED = 'NAME="openSUSE Tumbleweed"\nID="opensuse-tumbleweed"\nID_LIKE="opensuse suse"\nVERSION_ID="20261201"\n'
const ALPINE = 'NAME="Alpine Linux"\nID=alpine\nVERSION_ID=3.21.0\n'
const GENTOO = 'NAME=Gentoo\nID=gentoo\nVERSION_ID=2.17\n'
const VOID = 'NAME="Void"\nID="void"\n'
const ROCKY = 'NAME="Rocky Linux"\nID="rocky"\nID_LIKE="rhel centos fedora"\nVERSION_ID="9.5"\n'
const FEDORA = 'NAME="Fedora Linux"\nID=fedora\nVERSION_ID=41\n'
const DEBIAN = 'ID=debian\nVERSION_ID="13"\nVERSION_CODENAME=trixie\n'

test('Debian and Ubuntu: the pinned Incus repo and apt', () => {
  expect(hostPath(parseOsRelease(DEBIAN), systemd)).toEqual({ native: 'apt' })
  expect(steps(DEBIAN)).toContain('apt-get install -y incus')
})

test('Fedora: dnf, then Incus started; RHEL clones have no Incus package and go to the VM', () => {
  expect(hostPath(parseOsRelease(FEDORA), systemd)).toEqual({ native: 'dnf' })
  expect(steps(FEDORA)).toEqual([
    'dnf install -y incus',
    'systemctl enable --now incus',
    'dnf install -y wireguard-tools',
    'dnf install -y qemu-img',
    'dnf install -y haproxy',
    'write /etc/systemd/system/haproxy.service.d/cloudhatch.conf',
    'systemctl daemon-reload',
    'systemctl enable --now haproxy',
  ])
  expect(hostPath(parseOsRelease(ROCKY), systemd)).toEqual({ vm: 'rocky 9.5 has no package for Incus' })
})

test('Arch and its derivatives: pacman', () => {
  for (const os of [ARCH, MANJARO]) expect(hostPath(parseOsRelease(os), systemd)).toEqual({ native: 'pacman' })
  expect(steps(ARCH)).toEqual([
    'pacman -S --needed --noconfirm incus',
    'systemctl enable --now incus',
    'pacman -S --needed --noconfirm wireguard-tools',
    'pacman -S --needed --noconfirm qemu-img',
    'pacman -S --needed --noconfirm haproxy',
    'write /etc/systemd/system/haproxy.service.d/cloudhatch.conf',
    'systemctl daemon-reload',
    'systemctl enable --now haproxy',
  ])
})

test('openSUSE: zypper', () => {
  expect(hostPath(parseOsRelease(TUMBLEWEED), systemd)).toEqual({ native: 'zypper' })
  expect(steps(TUMBLEWEED)).toEqual([
    'zypper -n in incus',
    'systemctl enable --now incus',
    'zypper -n in wireguard-tools',
    'zypper -n in qemu-tools',
    'zypper -n in haproxy',
    'write /etc/systemd/system/haproxy.service.d/cloudhatch.conf',
    'systemctl daemon-reload',
    'systemctl enable --now haproxy',
  ])
})

test('Alpine: apk, with the services started by OpenRC', () => {
  expect(hostPath(parseOsRelease(ALPINE), openrc)).toEqual({ native: 'apk' })
  expect(steps(ALPINE, 'openrc')).toEqual([
    'apk add incus incus-client',
    'rc-update add incusd default',
    'rc-service incusd start',
    'apk add wireguard-tools',
    'apk add qemu-img',
    'apk add haproxy',
    'rc-update add haproxy default',
    'rc-service haproxy start',
  ])
})

test('Gentoo: emerge', () => {
  expect(hostPath(parseOsRelease(GENTOO), openrc)).toEqual({ native: 'emerge' })
  expect(steps(GENTOO, 'openrc')).toEqual([
    'emerge --noreplace app-containers/incus',
    'rc-update add incus default',
    'rc-service incus start',
    'emerge --noreplace net-vpn/wireguard-tools',
    'emerge --noreplace app-emulation/qemu',
    'emerge --noreplace net-proxy/haproxy',
    'rc-update add haproxy default',
    'rc-service haproxy start',
  ])
})

test('Void: no qemu-img package cloudhatch knows, so the whole node goes to the VM', () => {
  expect(hostPath(parseOsRelease(VOID), { ...systemd, init: 'openrc' })).toEqual({ vm: 'void has no package for qemu-img' })
})

test('NixOS: says the configuration line and stops', () => {
  expect(() => hostPath(parseOsRelease('ID=nixos\nVERSION_ID="25.05"\n'), systemd)).toThrow('virtualisation.incus.enable = true;')
})

test('the VM when nothing native fits: an unknown distro, an image-based one, or no init system', () => {
  expect(hostPath(parseOsRelease('ID=plan9\n'), systemd)).toEqual({ vm: 'plan9 has no package for Incus, wireguard-tools, qemu-img, HAProxy' })
  expect(hostPath(parseOsRelease(FEDORA), { ...systemd, immutable: true })).toMatchObject({ vm: expect.stringContaining('image-based') })
  expect(hostPath(parseOsRelease(ARCH), { ...systemd, init: undefined })).toMatchObject({ vm: expect.stringContaining('neither systemd nor OpenRC') })
  // An unknown ID still gets its package manager from the PATH.
  expect(hostPath(parseOsRelease('ID=mystery\n'), { ...systemd, which: (bin) => (bin === 'pacman' ? '/usr/bin/pacman' : null) })).toEqual({ native: 'pacman' })
})

test('packages already installed need no package manager, and Incus already there is used', () => {
  expect(hostPath(parseOsRelease('ID=plan9\n'), { ...systemd, which: (bin) => `/usr/bin/${bin}` })).toEqual({ native: 'installed' })
  expect(describePath(parseOsRelease(ARCH), { native: 'pacman' })).toBe("Detected arch (pacman), installing Incus and the node's packages natively")
})

test('the VM path installs QEMU from the family where it has a package, and names what to install where not', () => {
  const run = (os: string, arch: 'x86_64' | 'aarch64' = 'x86_64') => qemuSteps(parseOsRelease(os), arch, none).map((s) => ('run' in s ? s.run.join(' ') : ''))
  expect(run(DEBIAN)).toEqual(['apt-get update', 'apt-get install -y qemu-system-x86 qemu-utils'])
  expect(run(DEBIAN, 'aarch64')).toEqual(['apt-get update', 'apt-get install -y qemu-system-arm qemu-utils'])
  expect(run(ROCKY)).toEqual(['dnf install -y qemu-kvm qemu-img'])
  expect(run(ARCH)).toEqual(['pacman -S --needed --noconfirm qemu-base'])
  expect(run(TUMBLEWEED)).toEqual(['zypper -n in qemu qemu-tools'])
  expect(run(ALPINE, 'aarch64')).toEqual(['apk add qemu-system-aarch64 qemu-img'])
  expect(() => run(VOID)).toThrow('Install QEMU (qemu-system-x86_64 and qemu-img) with your package manager')
  expect(qemuSteps(parseOsRelease(VOID), 'x86_64', (bin) => `/usr/bin/${bin}`)).toEqual([])
})
