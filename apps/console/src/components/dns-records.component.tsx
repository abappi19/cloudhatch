import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { useCreateRecord, useDeleteRecord, useRecords } from '../hooks/use-dns'
import { type DnsRecordValues, dnsRecordSchema, RECORD_TYPES } from '../schemas/dns-record.schema'
import { toast } from '../stores/toast.store'
import { Button } from './ui/button.ui'
import { Field, Input, Select, Textarea } from './ui/field.ui'
import { Panel } from './ui/panel.ui'

const th = 'px-4 py-2 text-left text-xs font-medium text-muted'
const td = 'px-4 py-2 border-t border-line align-top'

/** A zone's record sets, a form to add one, and delete on each. */
export function DnsRecords({ zone, domain }: { zone: string; domain: string }) {
  const records = useRecords(zone)
  const create = useCreateRecord(zone)
  const remove = useDeleteRecord(zone)
  const form = useForm<DnsRecordValues>({ resolver: zodResolver(dnsRecordSchema), defaultValues: { name: '@', type: 'A', ttl: 300, values: '' } })
  const errors = form.formState.errors
  const full = (name: string) => (name === '@' ? domain : `${name}.${domain}`)
  return (
    <div className="grid gap-4">
      <Panel title="Record sets">
        <table className="w-full">
          <thead>
            <tr>
              <th className={th}>Name</th>
              <th className={th}>Type</th>
              <th className={th}>TTL</th>
              <th className={th}>Values</th>
              <th className={th} />
            </tr>
          </thead>
          <tbody>
            {records.data?.map((r) => (
              <tr key={r.id}>
                <td className={`${td} font-mono text-xs`}>{full(r.name)}</td>
                <td className={td}>{r.type}</td>
                <td className={td}>{r.ttl} s</td>
                <td className={`${td} font-mono text-xs break-all`}>
                  {r.values.map((v) => (
                    <div key={v}>{v}</div>
                  ))}
                </td>
                <td className={`${td} text-right`}>
                  <Button
                    size="sm"
                    onClick={() =>
                      remove.mutate(r.id, {
                        onSuccess: () => toast(`Deleted the ${r.type} record for ${full(r.name)}.`),
                        onError: (e) => toast(e.message, 'error'),
                      })
                    }
                  >
                    Delete
                  </Button>
                </td>
              </tr>
            ))}
            {records.data?.length === 0 && (
              <tr>
                <td colSpan={5} className={`${td} text-center text-muted`}>
                  No records yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {records.error && <p className="p-4 text-danger">{records.error.message}</p>}
      </Panel>
      <Panel title="Add a record set">
        <form
          className="grid gap-4 p-4 sm:grid-cols-[1fr_8rem_8rem]"
          onSubmit={form.handleSubmit((v) =>
            create.mutate(v, {
              onSuccess: () => {
                toast(`Added the ${v.type} record for ${full(v.name)}.`)
                form.reset()
              },
            }),
          )}
        >
          <Field label="Name" hint={`@ is ${domain} itself; www is www.${domain}.`} error={errors.name?.message}>
            {(a) => <Input {...a} {...form.register('name')} className="font-mono" />}
          </Field>
          <Field label="Type">
            {(a) => (
              <Select {...a} {...form.register('type')}>
                {RECORD_TYPES.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="TTL (seconds)" error={errors.ttl?.message}>
            {(a) => <Input {...a} type="number" {...form.register('ttl', { valueAsNumber: true })} />}
          </Field>
          <div className="sm:col-span-3">
            <Field label="Values, one per line" error={errors.values?.message ?? create.error?.message}>
              {(a) => <Textarea {...a} rows={3} {...form.register('values')} placeholder="203.0.113.10" />}
            </Field>
          </div>
          <div>
            <Button type="submit" variant="primary" disabled={create.isPending}>
              Add record set
            </Button>
          </div>
        </form>
      </Panel>
    </div>
  )
}
