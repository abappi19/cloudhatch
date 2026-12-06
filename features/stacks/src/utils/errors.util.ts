import { status } from 'elysia'
import { TemplateError } from './template.util'

/** Turns a bad template into a 400 that lists every problem. */
export async function orTemplateError<T>(run: () => Promise<T>) {
  try {
    return await run()
  } catch (error) {
    if (error instanceof TemplateError) return status(400, { message: 'The template has problems.', problems: error.problems })
    throw error
  }
}
