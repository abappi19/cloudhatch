import { warn } from './tui.util'

/**
 * Starts a service the control plane can run without (DNS, the object store, the edge): a failure is a
 * warning that it is off, never the end of `serve`. Returns whether it started.
 */
export async function startOptional(what: string, prepare: () => Promise<unknown>, report: (text: string) => void = warn) {
  try {
    await prepare()
    return true
  } catch (error) {
    report(`${what} didn't start, so it is off until that is fixed (cloudhatch status shows it): ${(error as Error).message}`)
    return false
  }
}
