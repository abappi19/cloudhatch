/** The Incus network every OVN network routes out through, made when OVN is set up on the cluster. */
export const OVN_UPLINK = 'UPLINK'

/** The suffix of a VPC's internal DNS names: `<instance>.<vpc>.internal`. */
export const DNS_SUFFIX = 'internal'

/** The Incus network of a subnet. Interface names stop at 15 characters, so it is `ch` and the ID's last 13. */
export const networkName = (subnetId: string) => `ch${subnetId.slice(-13)}`
