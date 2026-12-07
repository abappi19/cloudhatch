import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'wouter'
import { useInvalidate, useProject, useResources } from '../hooks/use-resources'
import { type Rule, setSecurityGroupRules } from '../services/network.service'
import { toast } from '../stores/toast.store'
import type { Instance } from '../types/resource.type'
import { keyFile, sshCommand } from '../utils/ssh.util'
import { Button } from './ui/button.ui'
import { CopyBlock } from './ui/copy-block.ui'
import { KeyValues, Panel } from './ui/panel.ui'

const LOGIN_FALLBACK = '<the image’s default user>'
const SSH_RULE: Rule = { protocol: 'tcp', ports: '22', cidrBlock: '0.0.0.0/0', description: 'SSH' }

/** Whether a rule lets TCP port 22 in: an all-protocol rule, or a TCP rule with no ports or ports that include 22. */
function letsSshIn({ protocol, ports, cidrBlock }: Rule, subnetCidr: unknown) {
  if (cidrBlock === subnetCidr) return false // the default group's "everything in the subnet" doesn't let SSH in from outside
  if (protocol === 'all') return true
  if (protocol !== 'tcp') return false
  const [from, to = from] = (ports ?? '1-65535').split('-').map(Number)
  return from! <= 22 && to! >= 22
}

/**
 * "Connect to instance", after the AWS console's SSH client tab: the key it was launched with, the command to
 * run, and what the address can be reached from. Not running, there is nothing to connect to, and it says so.
 */
export function ConnectInstance({ instance: i }: { instance: Instance }) {
  const project = useProject()
  const invalidate = useInvalidate('security-groups')
  const groups = useResources('security-groups')
  const subnets = useResources('subnets')
  const keyPairs = useResources('key-pairs')
  const images = useResources('images')
  const keyPair = keyPairs.data?.find((k) => k.id === i.keyPairId)
  const user = (images.data?.find((x) => x.id === i.imageId)?.loginUser as string | undefined) ?? LOGIN_FALLBACK
  const host = i.publicIp ?? i.privateIp
  // The instance's groups, and whether any of them lets SSH in; with no group, nothing filters its traffic.
  const mine = groups.data?.filter((g) => i.securityGroupIds.includes(g.id)) ?? []
  const subnet = subnets.data?.find((s) => s.id === i.subnetId)
  const blocked = groups.isSuccess && mine.length > 0 && !mine.some((g) => ((g.ingress ?? []) as Rule[]).some((r) => letsSshIn(r, subnet?.cidrBlock)))
  const allow = useMutation({
    mutationFn: () =>
      setSecurityGroupRules(project, mine[0]!.id, { ingress: [...((mine[0]!.ingress ?? []) as Rule[]), SSH_RULE], egress: (mine[0]!.egress ?? []) as Rule[] }),
    onSuccess: () => toast(`SSH is allowed in by ${mine[0]!.name}.`),
    onError: (e: Error) => toast(e.message, 'error'),
    onSettled: invalidate,
  })
  // A new instance installs its SSH server on first boot, which takes a minute or two and needs the internet.
  const [now] = useState(() => Date.now())
  const isNew = now - new Date(i.createdAt).getTime() < 10 * 60_000
  const noNat = subnet?.nat === false
  const note = (text: string) => <p className="p-4 text-muted">{text}</p>
  return (
    <Panel title="Connect to instance">
      <KeyValues
        items={[
          ['Instance ID', i.id],
          ['Private IP', i.privateIp ?? '–'],
          ['Public IP', i.publicIp ?? '–'],
          ['Key pair', keyPair?.name ?? (i.keyPairId ? i.keyPairId : 'None')],
        ]}
      />
      {i.state !== 'running' ? (
        note(`The instance is ${i.state}. You can connect once it is running.`)
      ) : !i.keyPairId ? (
        note(
          'This instance was launched without a key pair, so there is no key to sign in with over SSH. One can’t be added to a running instance, so launch a new instance to get one.',
        )
      ) : !host ? (
        note('The instance is running but has no address yet. Check again in a moment.')
      ) : (
        <div className="grid gap-4 border-t border-line p-4">
          {blocked && (
            <div role="alert" className="flex flex-wrap items-center gap-3 rounded border border-warn/40 bg-warn/10 p-3">
              <p className="mr-auto">
                {mine.length === 1 ? `Its security group ${mine[0]!.name} doesn’t` : 'None of its security groups'} let SSH (TCP port 22) in, so the connection
                will be refused.
              </p>
              <Button variant="primary" disabled={allow.isPending} onClick={() => allow.mutate()}>
                Allow SSH
              </Button>
            </div>
          )}
          {(isNew || noNat) && (
            <p className="rounded border border-line bg-subtle/60 p-3 text-xs">
              {isNew &&
                'A new instance installs its SSH server on first boot, which can take a minute or two. If the connection is refused, wait a little and try again. '}
              {noNat &&
                'Its subnet has no internet access, so the SSH server can’t be downloaded: turn on NAT for the subnet, or use an image that already has one.'}
            </p>
          )}
          <h3 className="font-semibold">SSH client</h3>
          <ol className="grid list-decimal gap-4 pl-5">
            <li>Open an SSH client.</li>
            <li>
              Find the private key file. The key used to launch this instance is <code className="font-mono">{keyFile(keyPair?.name ?? i.keyPairId!)}</code>,
              which was downloaded when the key pair was made.
            </li>
            <li>
              <CopyBlock label="Make sure the key is not publicly viewable" text={`chmod 400 "${keyFile(keyPair?.name ?? i.keyPairId!)}"`} />
            </li>
            <li>
              <CopyBlock label={`Connect to the instance at ${host}`} text={sshCommand(keyPair?.name ?? i.keyPairId!, user, host)} />
              {user === LOGIN_FALLBACK && (
                <p className="mt-1 text-xs text-muted">cloudhatch doesn't know this image's default user, so put it in place of the text in angle brackets.</p>
              )}
            </li>
          </ol>
          <p className="text-xs text-muted">
            {i.publicIp
              ? 'The public IP is an elastic IP associated with this instance.'
              : 'The private IP is reachable from the node and from instances in the same VPC. To connect from another machine, associate an elastic IP with the instance.'}{' '}
            <Link href="/elastic-ips" className="text-accent hover:underline">
              Elastic IPs
            </Link>
          </p>
        </div>
      )}
    </Panel>
  )
}
