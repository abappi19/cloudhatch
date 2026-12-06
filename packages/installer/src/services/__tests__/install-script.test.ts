import { chmodSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { expect, test } from 'vitest'

// packaging/install.sh, run with --dry-run against stand-in machines in a throwaway folder.
const script = resolve(import.meta.dirname, '../../../../../packaging/install.sh')
const dir = mkdtempSync(join(tmpdir(), 'cloudhatch-install-'))
writeFileSync(join(dir, 'brew'), '#!/bin/sh\nexit 1\n')
chmodSync(join(dir, 'brew'), 0o755)

const install = (machine: { os: string; arch?: string; osRelease?: string; brew?: boolean }, ...args: string[]) => {
  const osRelease = join(dir, `${machine.os}-os-release`)
  writeFileSync(osRelease, machine.osRelease ?? '')
  const proc = Bun.spawnSync(['sh', script, '--dry-run', ...args], {
    env: {
      PATH: machine.brew ? `${dir}:/usr/bin:/bin` : '/usr/bin:/bin',
      CLOUDHATCH_TEST_OS: machine.os,
      CLOUDHATCH_TEST_ARCH: machine.arch ?? 'x86_64',
      CLOUDHATCH_TEST_OS_RELEASE: osRelease,
    },
  })
  return { code: proc.exitCode, out: proc.stdout.toString() + proc.stderr.toString() }
}
const root = process.getuid?.() === 0 ? '' : 'sudo '

test('Debian and Ubuntu get the .deb, which starts the service', () => {
  const { code, out } = install({ os: 'Linux', osRelease: 'ID=debian\nVERSION_ID="13"\n' })
  expect(code).toBe(0)
  expect(out).toContain('Downloading cloudhatch-linux-x64.deb')
  expect(out).toMatch(new RegExp(`\\+ ${root}apt-get install -y /.*/cloudhatch-linux-x64.deb`))
  expect(install({ os: 'Linux', arch: 'aarch64', osRelease: 'ID=pop\nID_LIKE="ubuntu debian"\n' }).out).toContain('cloudhatch-linux-arm64.deb')
})

test('Fedora gets the .rpm, other Linux the plain binary', () => {
  expect(install({ os: 'Linux', osRelease: 'ID=fedora\nVERSION_ID=43\n' }).out).toMatch(/dnf install -y \/.*cloudhatch-linux-x64.rpm/)
  const other = install({ os: 'Linux', osRelease: 'ID=alpine\n' }).out
  expect(other).toMatch(/install -m 755 \/.*cloudhatch-linux-x64 \/usr\/local\/bin\/cloudhatch/)
})

test('a Mac installs with brew and starts it with brew services, or takes the binary without brew', () => {
  const brew = install({ os: 'Darwin', arch: 'arm64', brew: true }).out
  expect(brew).toContain('+ brew install abappi19/tap/cloudhatch')
  expect(brew).toContain('+ brew services restart cloudhatch')
  expect(install({ os: 'Darwin', arch: 'arm64' }).out).toContain('Downloading cloudhatch-darwin-arm64')
})

test('--join joins after installing; unknown systems and options are refused', () => {
  const join = install({ os: 'Linux', osRelease: 'ID=ubuntu\n' }, '--join', 'tok')
  expect(join.out).toContain(`+ ${root}cloudhatch join tok`)
  expect(join.out).toContain(`+ ${root}systemctl restart cloudhatch`)
  expect(install({ os: 'Darwin', arch: 'arm64', brew: true }, '--join', 'tok').out).toContain('+ cloudhatch join tok')
  expect(install({ os: 'FreeBSD' })).toMatchObject({ code: 1, out: expect.stringContaining('not FreeBSD') })
  expect(install({ os: 'Linux', arch: 'riscv64' }).code).toBe(1)
  expect(install({ os: 'Linux' }, '--yes').code).toBe(1)
})

test.skipIf(!Bun.which('shellcheck'))('install.sh passes shellcheck', () => {
  expect(Bun.spawnSync(['shellcheck', '-s', 'sh', script]).exitCode).toBe(0)
})
