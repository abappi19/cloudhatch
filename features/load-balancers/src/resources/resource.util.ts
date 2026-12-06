/** Runs a service call, turning the HTTP status it throws into an Error with the same message. */
export async function plain<T>(call: Promise<T>): Promise<T> {
  try {
    return await call
  } catch (error) {
    if (error instanceof Error) throw error
    throw new Error(String((error as { response?: unknown }).response ?? error))
  }
}

/** What a service's getter returns, or undefined where it answers 404. */
export async function found<T>(call: Promise<T>): Promise<T | undefined> {
  try {
    return await call
  } catch (error) {
    if ((error as { code?: unknown }).code === 404) return undefined
    return plain(Promise.reject(error))
  }
}
