import { HEARTBEAT_MS } from '@cloudhatch/protocol'

/** How long a join token works. */
export const JOIN_TOKEN_TTL_MS = 60 * 60_000
/** A ready node that sent nothing for this long is marked offline. */
export const OFFLINE_AFTER_MS = 3 * HEARTBEAT_MS
/** How long the control plane waits for an agent to answer a call. */
export const CALL_TIMEOUT_MS = 60_000
/** The one-line install, until the install script has a domain of its own (plan M9, a Decide: for the user). */
export const INSTALL_SCRIPT = 'https://raw.githubusercontent.com/abappi19/cloudhatch/main/packaging/install.sh'
