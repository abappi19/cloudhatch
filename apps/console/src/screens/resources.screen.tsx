import { useState } from 'react'
import { DeleteDialog } from '../components/resource/delete-dialog.component'
import { ResourceTable } from '../components/resource/resource-table.component'
import { Link } from 'wouter'
import { Button, buttonClass } from '../components/ui/button.ui'
import { Icon } from '../components/ui/icon.ui'
import { canDelete } from '../services/resource.service'
import { canCreate } from './create.screen'
import { EmptyState } from '../components/ui/empty-state.ui'
import { PreviewBadge } from '../components/ui/preview-badge.ui'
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
  const create = canCreate(kind) && (
    <Link href={`/${kind}/new`} className={buttonClass({ variant: 'primary' })}>
      <Icon name="plus" />
      Create {noun}
    </Link>
  )
  return (
    <>
      <ResourceTable
        title={service.name}
        badge={<PreviewBadge kind={kind} />}
        rows={data}
        columns={columnsFor(kind)}
        loading={isPending}
        error={error}
        onRefresh={refetch}
        actions={
          canDelete(kind)
            ? (rows, clear) => (
                <Button disabled={!rows.length} onClick={() => setDeleting({ rows, clear })}>
                  Delete
                </Button>
              )
            : undefined
        }
        create={create}
        empty={
          <EmptyState title={`No ${service.name.toLowerCase()} ${service.cluster ? 'yet' : 'in this project'}`} action={create}>
            {service.summary}.
          </EmptyState>
        }
      />
      <DeleteDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        noun={noun}
        names={deleting?.rows.map((r) => r.name) ?? []}
        busy={remove.isPending}
        onConfirm={() =>
          remove.mutate(deleting!.rows, {
            onSuccess: () => toast(`Deleted ${deleting!.rows.length === 1 ? deleting!.rows[0]!.name : `${deleting!.rows.length} ${noun}s`}.`),
            onError: (e) => toast(e.message, 'error'),
            onSettled: () => {
              deleting!.clear()
              setDeleting(null)
            },
          })
        }
      />
    </>
  )
}
