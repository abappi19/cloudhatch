/**
 * One security group rule: traffic it allows. `cidrBlock` is where ingress comes from, or where egress goes.
 * `ports` is one port (`443`) or a range (`8000-8100`), for tcp and udp only.
 */
export type SecurityGroupRule = { protocol: 'tcp' | 'udp' | 'icmp' | 'all'; ports?: string; cidrBlock: string; description?: string }
