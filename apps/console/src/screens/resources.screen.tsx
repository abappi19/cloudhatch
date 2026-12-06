import { useState } from 'react'
import { DeleteDialog } from '../components/resource/delete-dialog.component'
import { ResourceTable } from '../components/resource/resource-table.component'
import { Button } from '../components/ui/button.ui'
import { EmptyState } from '../components/ui/empty-state.ui'
import { columnsFor } from '../consts/columns.const'
import { findService } from '../consts/services.const'
import { useDeleteResources, useResources } from '../hooks/use-resources'
import { toast } from '../stores/toast.store'
import type { Resource } from '../types/resource.type'
import { NotFoundScreen } from './not-found.screen'

/** The list for every service without a screen of its own: its rows, a filter, and deleting the chosen ones. */
export function ResourcesScreen({ kind }: { kind: string }) {
  const service = findService(kind)
  const { data, error, isPending, refetch } = useResources(kind)
  const remove = useDeleteResources(kind)
  const [deleting, setDeleting] = useState<{ rows: Resource[]; clear: () => void } | null>(null)
  if (!service) return <NotFoundScreen />
  const noun = service.name.toLowerCase().replace(/s$/, '')
  return (
    <>
      <ResourceTable
        title={service.name}
        rows={data}
        columns={columnsFor(kind, data)}
        loading={isPending}
        error={error}
        onRefresh={refetch}
        actions={(rows, clear) => (
          <Button disabled={!rows.length} onClick={() => setDeleting({ rows, clear })}>
            Delete
          </Button>
        )}
        empty={<EmptyState title={`No ${service.name.toLowerCase()} in this project`}>{service.summary}.</EmptyState>}
      />
      <DeleteDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        noun={noun}
        names={deleting?.rows.map((r) => r.name) ?? []}
        busy={remove.isPending}
        onConfirm={() =>
          remove.mutate(
            deleting!.rows.map((r) => r.id),
            {
              onSuccess: () => toast(`Deleted ${deleting!.rows.length === 1 ? deleting!.rows[0]!.name : `${deleting!.rows.length} ${noun}s`}.`),
              onError: (e) => toast(e.message, 'error'),
              onSettled: () => {
                deleting!.clear()
                setDeleting(null)
              },
            },
          )
        }
      />
    </>
  )
}
