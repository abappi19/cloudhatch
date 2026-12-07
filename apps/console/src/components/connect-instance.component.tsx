import { Link } from 'wouter'
import { useResources } from '../hooks/use-resources'
import type { Instance } from '../types/resource.type'
import { keyFile, sshCommand } from '../utils/ssh.util'
import { CopyBlock } from './ui/copy-block.ui'
import { KeyValues, Panel } from './ui/panel.ui'

const LOGIN_FALLBACK = '<the image’s default user>'

/**
 * "Connect to instance", after the AWS console's SSH client tab: the key it was launched with, the command to
 * run, and what the address can be reached from. Not running, there is nothing to connect to, and it says so.
 */
export function ConnectInstance({ instance: i }: { instance: Instance }) {
  const keyPairs = useResources('key-pairs')
  const images = useResources('images')
  const keyPair = keyPairs.data?.find((k) => k.id === i.keyPairId)
  const user = (images.data?.find((x) => x.id === i.imageId)?.loginUser as string | undefined) ?? LOGIN_FALLBACK
  const host = i.publicIp ?? i.privateIp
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
          'This instance was launched without a key pair, so there is no key to sign in with over SSH. A key pair can only be chosen when you launch an instance.',
        )
      ) : !host ? (
        note('The instance is running but has no address yet. Check again in a moment.')
      ) : (
        <div className="grid gap-4 border-t border-line p-4">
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
