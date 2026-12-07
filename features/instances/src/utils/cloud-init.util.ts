/** The families of public image, by how they install and start an SSH server. Images of another kind have none. */
export type ImageFamily = 'debian' | 'alpine' | 'rhel'

// The public cloud images run cloud-init but ship no SSH server, so the vendor data installs and starts one.
// Installing a package that is already there changes nothing, and it needs the instance to reach the internet.
const SSH_SERVER: Record<ImageFamily, { packages: string[]; start: string[][] }> = {
  debian: { packages: ['openssh-server'], start: [['systemctl', 'enable', '--now', 'ssh']] },
  alpine: {
    packages: ['openssh'],
    start: [
      ['rc-update', 'add', 'sshd', 'default'],
      ['rc-service', 'sshd', 'start'],
    ],
  },
  rhel: { packages: ['openssh-server'], start: [['systemctl', 'enable', '--now', 'sshd']] },
}

/**
 * The cloud-init vendor data for an instance launched with a key pair: the public key as an authorized key,
 * and for a known image family an SSH server to sign in to. It is vendor data so it sits beside the user's own
 * user data. ponytail: cloud-init lets the user's `#cloud-config` replace a top-level key of the same name, so
 * a user who sets `packages` or `runcmd` themselves may drop the SSH server; they then install it too.
 */
export function vendorData(publicKey: string, family?: ImageFamily) {
  const ssh = family && SSH_SERVER[family]
  return [
    '#cloud-config',
    'ssh_authorized_keys:',
    `  - ${publicKey}`,
    ...(ssh ? ['packages:', ...ssh.packages.map((p) => `  - ${p}`), 'runcmd:', ...ssh.start.map((c) => `  - [${c.join(', ')}]`)] : []),
    '',
  ].join('\n')
}
