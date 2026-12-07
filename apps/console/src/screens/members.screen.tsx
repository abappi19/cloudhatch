import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Quotas } from '../components/quotas.component'
import { ServiceAccounts } from '../components/service-accounts.component'
import { Button } from '../components/ui/button.ui'
import { Field, Select } from '../components/ui/field.ui'
import { Panel } from '../components/ui/panel.ui'
import { Time } from '../components/ui/time.ui'
import { ROLES, type Role } from '../consts/roles.const'
import { useMembers, useRemoveMember, useSetMember } from '../hooks/use-members'
import { useResources } from '../hooks/use-resources'
import { type AddMemberValues, addMemberSchema } from '../schemas/add-member.schema'
import { toast } from '../stores/toast.store'

const td = 'px-4 py-2 border-t border-line'

/** Who can use the project and with which role. The roles are fixed; their meaning is listed above the members. */
export function MembersScreen() {
  const members = useMembers()
  const users = useResources('users')
  const set = useSetMember()
  const remove = useRemoveMember()
  const form = useForm<AddMemberValues>({ resolver: zodResolver(addMemberSchema), defaultValues: { user: '', role: 'viewer' } })
  const fail = (e: Error) => toast(e.message, 'error')
  const outside = users.data?.filter((u) => !members.data?.some((m) => m.userId === u.id)) ?? []
  return (
    <div className="grid max-w-4xl gap-5">
      <h1 className="text-xl font-semibold">Project members</h1>
      <Panel title="Roles">
        <dl className="grid gap-3 p-4 sm:grid-cols-3">
          {ROLES.map(([id, name, text]) => (
            <div key={id}>
              <dt className="font-medium">{name}</dt>
              <dd className="text-muted">{text}</dd>
            </div>
          ))}
        </dl>
      </Panel>
      <Panel title="Members">
        {(members.error ?? users.error) && <p className="p-4 text-danger">{(members.error ?? users.error)!.message}</p>}
        <table className="w-full">
          <tbody>
            {members.data?.map((m) => (
              <tr key={m.userId}>
                <td className={`${td} font-medium`}>{m.username}</td>
                <td className={td}>
                  <Select
                    aria-label={`Role of ${m.username}`}
                    className="max-w-36"
                    value={m.role}
                    // Read the choice now: the select is controlled, so React puts the old role back until the list reloads.
                    onChange={(e) => {
                      const role = e.target.value as Role
                      set.mutate({ user: m.userId, role }, { onSuccess: () => toast(`${m.username} is now ${role}.`), onError: fail })
                    }}
                  >
                    {ROLES.map(([id, name]) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                  </Select>
                </td>
                <td className={`${td} text-muted`}>
                  Added <Time iso={m.createdAt} />
                </td>
                <td className={`${td} text-right`}>
                  <Button size="sm" onClick={() => remove.mutate(m.userId, { onSuccess: () => toast(`Removed ${m.username}.`), onError: fail })}>
                    Remove
                  </Button>
                </td>
              </tr>
            ))}
            {members.data?.length === 0 && (
              <tr>
                <td className={`${td} text-center text-muted`}>No members yet. Cluster admins can use every project.</td>
              </tr>
            )}
          </tbody>
        </table>
        {members.error && <p className="p-4 text-danger">{members.error.message}</p>}
        <form
          className="flex flex-wrap items-end gap-3 border-t border-line p-4"
          onSubmit={form.handleSubmit((v) =>
            set.mutate(v, {
              onSuccess: () => {
                toast('Added the member.')
                form.reset()
              },
              onError: fail,
            }),
          )}
        >
          <div className="min-w-48 flex-1">
            <Field label="User" error={form.formState.errors.user?.message}>
              {(a) => (
                <Select {...a} {...form.register('user')}>
                  <option value="">Pick a user</option>
                  {outside.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </div>
          <div className="w-36">
            <Field label="Role">
              {(a) => (
                <Select {...a} {...form.register('role')}>
                  {ROLES.map(([id, name]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </div>
          <Button type="submit" variant="primary" className="mb-5" disabled={set.isPending}>
            Add member
          </Button>
        </form>
      </Panel>
      <ServiceAccounts />
      <Quotas />
    </div>
  )
}
