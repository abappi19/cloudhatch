import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, useWatch } from 'react-hook-form'
import { CreateResource } from '../components/resource/create-resource.component'
import { Field, Input, Select, Textarea } from '../components/ui/field.ui'
import { useResources } from '../hooks/use-resources'
import { useSchedulePreview } from '../hooks/use-schedule'
import { type CreateScheduleValues, createScheduleSchema } from '../schemas/create-schedule.schema'
import { createSchedule } from '../services/schedule.service'

// The browser's own list of IANA time zones.
const ZONES = Intl.supportedValuesOf('timeZone')

const EXAMPLES: [string, string][] = [
  ['0 3 * * *', 'Every day at 03:00'],
  ['*/15 * * * *', 'Every 15 minutes'],
  ['0 9 * * 1-5', 'Weekdays at 09:00'],
  ['0 0 1 * *', 'The first of each month at midnight'],
]

const TARGET_TEXT = { https: 'Call a URL', instance: 'Run a command on an instance', queue: 'Send a message to a queue' }

export function CreateScheduleScreen() {
  const instances = useResources('instances')
  const queues = useResources('queues')
  const form = useForm<CreateScheduleValues>({
    resolver: zodResolver(createScheduleSchema),
    defaultValues: {
      name: '',
      expression: '0 3 * * *',
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      target: 'https',
      url: '',
      method: 'POST',
      body: '',
      instanceId: '',
      command: '',
      serviceId: '',
      queue: '',
    },
  })
  const { register, control, setValue, formState } = form
  const errors = formState.errors
  const v = useWatch({ control }) as CreateScheduleValues
  const where =
    v.target === 'https'
      ? `${v.method} ${v.url}`
      : v.target === 'instance'
        ? `${v.command} on ${instances.data?.find((i) => i.id === v.instanceId)?.name ?? '–'}`
        : `${v.queue} on ${queues.data?.find((q) => q.id === v.serviceId)?.name ?? '–'}`
  return (
    <CreateResource
      kind="schedules"
      noun="schedule"
      form={form}
      create={createSchedule}
      steps={[
        {
          title: 'Name and timing',
          fields: ['name', 'expression', 'timeZone'],
          content: (
            <>
              <Field label="Name" error={errors.name?.message}>
                {(a) => <Input {...a} {...register('name')} autoFocus placeholder="nightly-report" />}
              </Field>
              <Field
                label="When (cron expression)"
                hint="Minute, hour, day of month, month, day of week. The API checks it and shows the next run once it's saved."
                error={errors.expression?.message}
              >
                {(a) => <Input {...a} {...register('expression')} className="max-w-60 font-mono" />}
              </Field>
              <div className="flex flex-wrap gap-2">
                {EXAMPLES.map(([cron, text]) => (
                  <button
                    key={cron}
                    type="button"
                    className="cursor-pointer rounded border border-line px-2 py-1 text-xs hover:bg-subtle"
                    onClick={() => setValue('expression', cron, { shouldValidate: true })}
                  >
                    {text}
                  </button>
                ))}
              </div>
              <NextRuns cron={v.expression} timeZone={v.timeZone} />
              <Field label="Time zone">
                {(a) => (
                  <Select {...a} {...register('timeZone')} className="max-w-80">
                    {ZONES.map((z) => (
                      <option key={z}>{z}</option>
                    ))}
                  </Select>
                )}
              </Field>
            </>
          ),
        },
        {
          title: 'What it does',
          fields: ['target', 'url', 'method', 'body', 'instanceId', 'command', 'serviceId', 'queue'],
          content: (
            <>
              <fieldset className="grid gap-1.5">
                <legend className="mb-1 font-medium">Target</legend>
                {(Object.keys(TARGET_TEXT) as (keyof typeof TARGET_TEXT)[]).map((t) => (
                  <label key={t} className="flex items-center gap-2">
                    <input type="radio" value={t} {...register('target')} />
                    {TARGET_TEXT[t]}
                  </label>
                ))}
              </fieldset>
              {v.target === 'https' && (
                <>
                  <div className="grid gap-4 sm:grid-cols-[7rem_1fr]">
                    <Field label="Method">
                      {(a) => (
                        <Select {...a} {...register('method')}>
                          <option>POST</option>
                          <option>GET</option>
                        </Select>
                      )}
                    </Field>
                    <Field label="URL" error={errors.url?.message}>
                      {(a) => <Input {...a} {...register('url')} placeholder="https://example.org/cron/report" />}
                    </Field>
                  </div>
                  {v.method === 'POST' && <Field label="Body (optional)">{(a) => <Textarea {...a} rows={3} {...register('body')} />}</Field>}
                </>
              )}
              {v.target === 'instance' && (
                <>
                  <Field label="Instance" error={errors.instanceId?.message}>
                    {(a) => (
                      <Select {...a} {...register('instanceId')}>
                        <option value="">Pick an instance</option>
                        {instances.data?.map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.name}
                          </option>
                        ))}
                      </Select>
                    )}
                  </Field>
                  <Field label="Command" hint="Run as root, without a shell." error={errors.command?.message}>
                    {(a) => <Input {...a} {...register('command')} className="font-mono" placeholder="/usr/local/bin/backup --all" />}
                  </Field>
                </>
              )}
              {v.target === 'queue' && (
                <>
                  <Field label="Queue server" error={errors.serviceId?.message}>
                    {(a) => (
                      <Select {...a} {...register('serviceId')}>
                        <option value="">Pick one</option>
                        {queues.data?.map((q) => (
                          <option key={q.id} value={q.id}>
                            {q.name}
                          </option>
                        ))}
                      </Select>
                    )}
                  </Field>
                  <Field label="Queue" error={errors.queue?.message}>
                    {(a) => <Input {...a} {...register('queue')} placeholder="emails" />}
                  </Field>
                  <Field label="Message">{(a) => <Textarea {...a} rows={3} {...register('body')} />}</Field>
                </>
              )}
            </>
          ),
        },
      ]}
      review={[
        ['Name', v.name],
        ['When', `${v.expression} (${v.timeZone})`],
        ['Does', `${TARGET_TEXT[v.target]}: ${where}`],
      ]}
    />
  )
}

/** The next 5 runs of the expression as typed, in its time zone, or why the API refuses it. */
function NextRuns({ cron, timeZone }: { cron: string; timeZone: string }) {
  const { data, error, isFetching } = useSchedulePreview(cron, timeZone)
  const at = new Intl.DateTimeFormat(undefined, { timeZone, dateStyle: 'medium', timeStyle: 'short' })
  return (
    <div aria-live="polite" className="rounded border border-line p-3">
      <p className="mb-1 text-xs text-muted">
        Next runs, in {timeZone}
        {isFetching ? '…' : ''}
      </p>
      {error ? (
        <p className="text-danger">{error.message}</p>
      ) : (
        <ol className="grid gap-0.5">
          {data?.runs.map((r) => (
            <li key={String(r)}>{at.format(new Date(r))}</li>
          ))}
        </ol>
      )}
    </div>
  )
}
