import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, useWatch } from 'react-hook-form'
import { CreateResource } from '../components/resource/create-resource.component'
import { Field, Input } from '../components/ui/field.ui'
import { type CreateBucketValues, createBucketSchema } from '../schemas/create-bucket.schema'
import { createBucket } from '../services/storage.service'

export function CreateBucketScreen() {
  const form = useForm<CreateBucketValues>({ resolver: zodResolver(createBucketSchema), defaultValues: { name: '', public: false, expireDays: 0 } })
  const { register, control, formState } = form
  const v = useWatch({ control }) as CreateBucketValues
  return (
    <CreateResource
      kind="buckets"
      noun="bucket"
      form={form}
      create={createBucket}
      steps={[
        {
          title: 'Name',
          fields: ['name'],
          content: (
            <Field label="Bucket name" hint="Unique across the cluster. S3 clients use it in the bucket's address." error={formState.errors.name?.message}>
              {(a) => <Input {...a} {...register('name')} autoFocus placeholder="assets" />}
            </Field>
          ),
        },
        {
          title: 'Access and expiry',
          fields: ['public', 'expireDays'],
          content: (
            <>
              <label className="flex items-start gap-2">
                <input type="checkbox" className="mt-1" {...register('public')} />
                <span>
                  Anyone can read objects without a key
                  <span className="block text-xs text-muted">Leave it off unless the bucket serves public files, such as a website's images.</span>
                </span>
              </label>
              <Field label="Delete objects after (days)" hint="0 keeps them until you delete them." error={formState.errors.expireDays?.message}>
                {(a) => <Input {...a} type="number" className="max-w-40" {...register('expireDays', { valueAsNumber: true })} />}
              </Field>
            </>
          ),
        },
      ]}
      review={[
        ['Name', v.name],
        ['Public read', v.public ? 'Yes' : 'No'],
        ['Objects expire', v.expireDays ? `After ${v.expireDays} days` : 'Never'],
      ]}
    />
  )
}
