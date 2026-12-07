import { z } from 'zod'

const port = z.coerce.number().int().min(1).max(65535)
const size = z.coerce.number().int().min(1)
// YAML gives a boolean, a flag or variable a string: "true", "false", "1", "0", "yes", "no".
const bool = z.preprocess((v) => (typeof v === 'boolean' ? String(v) : v), z.stringbool())

/**
 * How `cloudhatch` installs and runs this machine's node: the one list of settings. Each comes from a flag
 * (`--cpus 8`, `--ports-console 9090`), else its `env` variable, else the config file, else the default.
 * Only settings something reads are here.
 */
export const InstallConfig = z.object({
  path: z
    .enum(['auto', 'native', 'vm'])
    .default('auto')
    .meta({ env: 'CLOUDHATCH_INSTALL_PATH', description: "native: this machine's packages; vm: a Lima VM; auto: native when every package exists" }),
  cpus: size.optional().meta({ env: 'CLOUDHATCH_VM_CPUS', description: "The VM's CPUs (macOS and the Linux VM path), set when it is created; default all" }),
  memory: size.optional().meta({ env: 'CLOUDHATCH_VM_MEMORY', description: "The VM's memory in GiB; default all but the host's headroom" }),
  disk: size.optional().meta({ env: 'CLOUDHATCH_VM_DISK', description: "The VM's disk in GiB; default 80% of the free space, at least 100" }),
  public: bool.default(false).meta({ env: 'CLOUDHATCH_VM_PUBLIC', description: "Open the VM's ports 80 and 443 to the network (macOS and the Linux VM path)" }),
  ports: z.object({
    console: port.default(8080).meta({ env: 'CLOUDHATCH_PORT', description: 'The console and API over plain HTTP' }),
    https: port.default(443).meta({ env: 'CLOUDHATCH_HTTPS_PORT', description: 'The console and API over HTTPS, once there is a certificate' }),
    http: port.default(80).meta({ env: 'CLOUDHATCH_HTTP_PORT', description: 'ACME challenges and the redirect to HTTPS' }),
  }),
  joinToken: z.string().min(1).optional().meta({ env: 'CLOUDHATCH_JOIN_TOKEN', secret: true, description: 'The token `join` joins a cluster with' }),
  ovnPublicRange: z
    .string()
    .regex(/^\d+\.\d+\.\d+\.\d+\/\d+$/, 'must be a CIDR block, such as 203.0.113.0/28')
    .optional()
    .meta({ env: 'CLOUDHATCH_OVN_PUBLIC_RANGE', description: 'Public addresses routed to the cluster, for elastic IPs and load balancers' }),
})

export type InstallConfig = z.infer<typeof InstallConfig>
