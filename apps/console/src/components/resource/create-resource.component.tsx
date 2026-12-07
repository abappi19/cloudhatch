import type { ReactNode } from 'react'
import type { FieldValues, UseFormReturn } from 'react-hook-form'
import { useLocation } from 'wouter'
import { useCreate } from '../../hooks/use-resources'
import { toast } from '../../stores/toast.store'
import { KeyValues } from '../ui/panel.ui'
import { CreateWizard, type WizardStep } from './create-wizard.component'

/**
 * A service's create page: the wizard, then the create call, a toast and back to the list. `review` is
 * what the review step lists.
 */
export function CreateResource<T extends FieldValues>({
  kind,
  noun,
  form,
  steps,
  review,
  create,
  aside,
}: {
  kind: string
  noun: string
  form: UseFormReturn<T>
  steps: WizardStep<T>[]
  review: [string, ReactNode][]
  create: (project: string, values: T) => Promise<unknown>
  /** Dialogs and the like, rendered beside the wizard's form, not in it: a form inside a form would submit the wizard too. */
  aside?: ReactNode
}) {
  const [, navigate] = useLocation()
  const mutation = useCreate(kind, create)
  return (
    <div className="grid gap-4">
      <h1 className="text-xl font-semibold">Create {noun}</h1>
      <CreateWizard
        form={form}
        steps={steps}
        review={<KeyValues items={review} />}
        submitLabel={`Create ${noun}`}
        busy={mutation.isPending}
        error={mutation.error?.message}
        onCancel={() => navigate(`/${kind}`)}
        onSubmit={(values) =>
          mutation.mutate(values, {
            onSuccess: () => {
              toast(`Creating ${noun} ${String(values.name ?? values.address ?? '')}.`.replace(' .', '.'))
              navigate(`/${kind}`)
            },
          })
        }
      />
      {aside}
    </div>
  )
}
