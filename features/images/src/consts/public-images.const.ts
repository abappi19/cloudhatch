/** The image server Incus downloads public images from. Its `/cloud` images run cloud-init, which key pairs and user data need. */
export const IMAGE_SERVER = { server: 'https://images.linuxcontainers.org', protocol: 'simplestreams' } as const

/**
 * The public images every project can launch, as VMs or containers, on any arch the server builds. `noSecureboot`
 * marks those whose VMs Incus refuses to start without `security.secureboot=false` (their `requirements.secureboot` is false).
 * `family` says how the image installs an SSH server (the instances feature's cloud-init vendor data). `loginUser` is the user cloud-init makes, which the console shows in its SSH command; images without it have no known user.
 */
export const publicImages = [
  { id: 'ubuntu-24.04', name: 'Ubuntu 24.04 LTS', os: 'ubuntu', family: 'debian', loginUser: 'ubuntu', alias: 'ubuntu/24.04/cloud' },
  { id: 'ubuntu-22.04', name: 'Ubuntu 22.04 LTS', os: 'ubuntu', family: 'debian', loginUser: 'ubuntu', alias: 'ubuntu/22.04/cloud' },
  { id: 'debian-13', name: 'Debian 13', os: 'debian', family: 'debian', loginUser: 'debian', alias: 'debian/13/cloud' },
  { id: 'debian-12', name: 'Debian 12', os: 'debian', family: 'debian', loginUser: 'debian', alias: 'debian/12/cloud' },
  { id: 'rockylinux-9', name: 'Rocky Linux 9', os: 'rockylinux', family: 'rhel', alias: 'rockylinux/9/cloud' },
  { id: 'almalinux-9', name: 'AlmaLinux 9', os: 'almalinux', family: 'rhel', alias: 'almalinux/9/cloud' },
  { id: 'fedora-42', name: 'Fedora 42', os: 'fedora', family: 'rhel', alias: 'fedora/42/cloud' },
  { id: 'alpine-3.22', name: 'Alpine 3.22', os: 'alpine', family: 'alpine', loginUser: 'alpine', alias: 'alpine/3.22/cloud', noSecureboot: true },
] as const
