import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, useWatch } from 'react-hook-form'
import { CreateResource } from '../components/resource/create-resource.component'
import { Field, Input, Select } from '../components/ui/field.ui'
import { useResources } from '../hooks/use-resources'
import { METRICS } from '../queries/metric.query'
import { COMPARISONS, type CreateAlarmValues, createAlarmSchema } from '../schemas/create-alarm.schema'
import { createAlarm } from '../services/alarm.service'

const UNIT: Record<string, string> = { cpu: '%', memory: 'bytes', disk: 'bytes', network_in: 'bytes/s', network_out: 'bytes/s' }

export function CreateAlarmScreen() {
  const instances = useResources('instances')
  const form = useForm<CreateAlarmValues>({
    resolver: zodResolver(createAlarmSchema),
    defaultValues: { name: '', resourceId: '', metric: 'cpu', comparison: '>', threshold: 80, periodSeconds: 300, evaluationPeriods: 1, webhookUrl: '' },
  })
  const { register, control, formState } = form
  const errors = formState.errors
  const v = useWatch({ control }) as CreateAlarmValues
  const metricName = METRICS.find(([m]) => m === v.metric)?.[1] ?? v.metric
  return (
    <CreateResource
      kind="alarms"
      noun="alarm"
      form={form}
      create={createAlarm}
      steps={[
        {
          title: 'What to watch',
          fields: ['name', 'resourceId', 'metric'],
          content: (
            <>
              <Field label="Name" error={errors.name?.message}>
                {(a) => <Input {...a} {...register('name')} autoFocus placeholder="web cpu high" />}
              </Field>
              <Field label="Instance" error={errors.resourceId?.message}>
                {(a) => (
                  <Select {...a} {...register('resourceId')}>
                    <option value="">Pick an instance</option>
                    {instances.data?.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field label="Metric">
                {(a) => (
                  <Select {...a} {...register('metric')}>
                    {METRICS.map(([m, name]) => (
                      <option key={m} value={m}>
                        {name}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            </>
          ),
        },
        {
          title: 'When it fires',
          fields: ['comparison', 'threshold', 'periodSeconds', 'evaluationPeriods'],
          content: (
            <>
              <div className="grid gap-4 sm:grid-cols-[8rem_1fr]">
                <Field label="Is">
                  {(a) => (
                    <Select {...a} {...register('comparison')}>
                      {COMPARISONS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </Select>
                  )}
                </Field>
                <Field label={`Threshold (${UNIT[v.metric]})`} error={errors.threshold?.message}>
                  {(a) => <Input {...a} type="number" step="any" {...register('threshold', { valueAsNumber: true })} />}
                </Field>
              </div>
              <Field label="Period (seconds)" hint="The metric's average over each period is compared." error={errors.periodSeconds?.message}>
                {(a) => <Input {...a} type="number" className="max-w-40" {...register('periodSeconds', { valueAsNumber: true })} />}
              </Field>
              <Field label="Periods in a row" error={errors.evaluationPeriods?.message}>
                {(a) => <Input {...a} type="number" className="max-w-40" {...register('evaluationPeriods', { valueAsNumber: true })} />}
              </Field>
            </>
          ),
        },
        {
          title: 'Notification',
          fields: ['webhookUrl'],
          content: (
            <Field label="Webhook URL (optional)" hint="Gets a POST each time the alarm changes state." error={errors.webhookUrl?.message}>
              {(a) => <Input {...a} {...register('webhookUrl')} placeholder="https://hooks.example.org/alarm" />}
            </Field>
          ),
        },
      ]}
      review={[
        ['Name', v.name],
        ['Instance', instances.data?.find((i) => i.id === v.resourceId)?.name ?? '–'],
        ['Fires when', `${metricName} ${v.comparison} ${v.threshold} ${UNIT[v.metric]} for ${v.evaluationPeriods} × ${v.periodSeconds} s`],
        ['Webhook', v.webhookUrl || 'None'],
      ]}
    />
  )
}
