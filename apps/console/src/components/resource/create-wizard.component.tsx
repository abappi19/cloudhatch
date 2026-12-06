import { type ReactNode, useState } from 'react'
import type { FieldValues, Path, UseFormReturn } from 'react-hook-form'
import { cn } from '../../utils/cn.util'
import { Button } from '../ui/button.ui'

export type WizardStep<T extends FieldValues> = {
  title: string
  /** The fields this step owns; Next checks only them. */
  fields: Path<T>[]
  content: ReactNode
}

/**
 * A create flow in steps, with the step list on the left and a review step last. Next checks the
 * step's own fields; the review shows `review` and submits the form. Any step can be reopened from the list
 * once reached.
 */
export function CreateWizard<T extends FieldValues>({
  form,
  steps,
  review,
  submitLabel,
  busy,
  error,
  onSubmit,
  onCancel,
}: {
  form: UseFormReturn<T>
  steps: WizardStep<T>[]
  review: ReactNode
  submitLabel: string
  busy?: boolean
  error?: string
  onSubmit: (values: T) => void
  onCancel: () => void
}) {
  const all = [...steps, { title: 'Review', fields: [] as Path<T>[], content: review }]
  const [at, setAt] = useState(0)
  const [reached, setReached] = useState(0)
  const last = at === all.length - 1
  const next = async () => {
    if (!(await form.trigger(all[at]!.fields))) return
    setAt(at + 1)
    setReached(Math.max(reached, at + 1))
  }
  return (
    <form
      className="grid gap-6 md:grid-cols-[13rem_1fr]"
      onSubmit={
        last
          ? form.handleSubmit(onSubmit)
          : (e) => {
              e.preventDefault()
              return next()
            }
      }
    >
      <ol className="flex gap-1 overflow-x-auto md:grid md:content-start">
        {all.map((s, i) => (
          <li key={s.title}>
            <button
              type="button"
              disabled={i > reached}
              aria-current={i === at ? 'step' : undefined}
              onClick={() => setAt(i)}
              className={cn(
                'grid w-full cursor-pointer gap-0.5 rounded px-3 py-2 text-left whitespace-nowrap disabled:cursor-default disabled:opacity-50',
                i === at ? 'bg-surface font-semibold shadow-sm ring-1 ring-line' : 'hover:bg-subtle',
              )}
            >
              <span className="text-xs text-muted">Step {i + 1}</span>
              {s.title}
            </button>
          </li>
        ))}
      </ol>
      <section className="rounded-md border border-line bg-surface">
        <h2 className="border-b border-line px-5 py-3 text-base font-semibold">{all[at]!.title}</h2>
        <div className="grid gap-5 p-5">{all[at]!.content}</div>
        {error && <p className="px-5 pb-3 text-danger">{error}</p>}
        <footer className="flex justify-end gap-2 border-t border-line px-5 py-3">
          <Button onClick={onCancel}>Cancel</Button>
          {at > 0 && <Button onClick={() => setAt(at - 1)}>Previous</Button>}
          <Button type="submit" variant="primary" disabled={busy}>
            {last ? submitLabel : 'Next'}
          </Button>
        </footer>
      </section>
    </form>
  )
}
