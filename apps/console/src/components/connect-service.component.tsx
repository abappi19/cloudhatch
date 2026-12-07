import { useState } from 'react'
import { Link } from 'wouter'
import { useManagedCredentials } from '../hooks/use-managed-credentials'
import { useResources } from '../hooks/use-resources'
import type { Resource } from '../types/resource.type'
import { Button } from './ui/button.ui'
import { CopyBlock } from './ui/copy-block.ui'
import { KeyValues, Panel } from './ui/panel.ui'

/** The client command of each console kind: the variable its password goes in and the command that reads it. A kind with no entry shows its URL only. */
const CLIENTS: Record<string, { name: string; env: string; command: (host: string, port: number, user: string) => string }> = {
  valkey: { name: 'valkey-cli', env: 'REDISCLI_AUTH', command: (h, p) => `valkey-cli -h ${h} -p ${p} --user default` },
  postgres: { name: 'psql', env: 'PGPASSWORD', command: (h, p, u) => `psql -h ${h} -p ${p} -U ${u} postgres` },
}

/**
 * "Connect" for a managed service, after the AWS console's connectivity tab: its address, the command to run
 * and what can reach it. The password is never on the page until an admin reveals it (the API logs each read).
 */
export function ConnectService({ service: s, kind }: { service: Resource; kind: string }) {
  const [revealed, setRevealed] = useState(false)
  const credentials = useManagedCredentials(s.id, revealed)
  const subnet = useResources('subnets').data?.find((x) => x.id === s.subnetId)
  const host = s.endpoint as string | null
  const port = Number(s.port)
  const client = CLIENTS[kind]
  return (
    <div className="grid gap-4">
      <Panel title="Endpoint">
        <KeyValues
          items={[
            ['Host', host ?? '–'],
            ['Port', port],
            ['User name', String(s.username)],
            ['Subnet', subnet ? `${subnet.name} (${String(subnet.cidrBlock)})` : String(s.subnetId)],
            ['VPC', subnet ? String(subnet.vpcId) : '–'],
          ]}
        />
        <p className="border-t border-line p-4 text-xs text-muted">
          It listens on a private address, so it can be reached only from inside the VPC: from an instance in the same VPC, or from your machine through an SSH
          tunnel or an{' '}
          <Link href="/elastic-ips" className="text-accent hover:underline">
            elastic IP
          </Link>{' '}
          on such an instance. A managed service has no security group of its own. Traffic is plain TCP inside the private subnet; there is no TLS.
        </p>
      </Panel>
      <Panel
        title="Password"
        actions={
          <Button onClick={() => setRevealed(!revealed)} aria-pressed={revealed}>
            {revealed ? 'Hide' : 'Reveal'}
          </Button>
        }
      >
        <div className="grid gap-3 p-4">
          {!revealed ? (
            <p className="font-mono tracking-widest text-muted" aria-label="Hidden password">
              ••••••••••••
            </p>
          ) : credentials.isPending ? (
            <p className="text-muted">Reading…</p>
          ) : credentials.error ? (
            <p className="text-danger">{credentials.error.message}</p>
          ) : (
            <>
              <CopyBlock label="Password" text={credentials.data.password} />
              {credentials.data.url && <CopyBlock label="Connection URL" text={credentials.data.url} />}
            </>
          )}
          <p className="text-xs text-muted">Only project admins can reveal it, and each reveal shows in the activity. It is never kept after you hide it.</p>
        </div>
      </Panel>
      {!host ? (
        <p className="text-muted">The service has no address yet. Check again once it is available.</p>
      ) : (
        client && (
          <Panel title={`Connect with ${client.name}`}>
            <div className="grid gap-3 p-4">
              <CopyBlock label="Type the password without putting it on the command line" text={`read -rs ${client.env} && export ${client.env}`} />
              <CopyBlock label="Connect" text={client.command(host, port, String(s.username))} />
              <p className="text-xs text-muted">The variable keeps the password out of the command line, your shell history and the process list.</p>
            </div>
          </Panel>
        )
      )}
    </div>
  )
}
