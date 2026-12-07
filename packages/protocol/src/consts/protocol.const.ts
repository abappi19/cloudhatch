/** The agent protocol this build speaks. Bump it when a frame changes in a way an older side can't read. */
export const PROTOCOL = 1

/**
 * Whether the control plane talks to an agent on protocol `n`: this one and the one before, so nodes can be
 * upgraded one at a time after the control plane.
 */
export const accepts = (n: number) => n === PROTOCOL || (n === PROTOCOL - 1 && n >= 1)
