import { zodResolver } from '@hookform/resolvers/zod'
import { Link } from 'wouter'
import { useForm, useWatch } from 'react-hook-form'
import { CreateResource } from '../components/resource/create-resource.component'
import { SiteSettingsFields } from '../components/site-settings-fields.component'
import { Field, Input, Select } from '../components/ui/field.ui'
import { useResources } from '../hooks/use-resources'
import { type CreateSiteValues, createSiteSchema } from '../schemas/site.schema'
import { createSite } from '../services/site.service'

export function CreateSiteScreen() {
  const buckets = useResources('buckets')
  const open = buckets.data?.filter((b) => b.public === true) ?? []
  const form = useForm<CreateSiteValues>({
    resolver: zodResolver(createSiteSchema),
    defaultValues: { hostname: '', bucketId: '', prefix: '', indexDocument: 'index.html', errorDocument: '', spa: false, cacheMb: 64, cacheTtlSeconds: 300 },
  })
  const { register, control, formState } = form
  const errors = formState.errors
  const v = useWatch({ control }) as CreateSiteValues
  return (
    <CreateResource
      kind="sites"
      noun="static website"
      form={form}
      create={createSite}
      steps={[
        {
          title: 'Hostname and bucket',
          fields: ['hostname', 'bucketId'],
          content: (
            <>
              <Field label="Hostname" hint="The site's address. You prove it's yours with a DNS record after this." error={errors.hostname?.message}>
                {(a) => <Input {...a} {...register('hostname')} autoFocus placeholder="www.example.org" />}
              </Field>
              <Field
                label="Bucket"
                hint={
                  <>
                    Only public buckets can serve a site. Make one under{' '}
                    <Link href="/buckets/new" className="text-accent hover:underline">
                      Buckets
                    </Link>
                    .
                  </>
                }
                error={errors.bucketId?.message}
              >
                {(a) => (
                  <Select {...a} {...register('bucketId')}>
                    <option value="">Pick a bucket</option>
                    {open.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            </>
          ),
        },
        {
          title: 'Content',
          fields: ['prefix', 'indexDocument', 'errorDocument', 'spa'],
          content: <SiteSettingsFields register={register} errors={errors} part="content" />,
        },
        { title: 'Cache', fields: ['cacheMb', 'cacheTtlSeconds'], content: <SiteSettingsFields register={register} errors={errors} part="cache" /> },
      ]}
      review={[
        ['Hostname', v.hostname],
        ['Bucket', open.find((b) => b.id === v.bucketId)?.name ?? '–'],
        ['Serves', `${v.prefix || '/'} with ${v.indexDocument}${v.spa ? ', as a single-page app' : ''}`],
        ['Cache', `${v.cacheMb} MB, ${v.cacheTtlSeconds} s`],
      ]}
    />
  )
}
