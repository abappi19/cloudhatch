import type { FieldErrors, UseFormRegister } from 'react-hook-form'
import type { SiteSettingsValues } from '../schemas/site.schema'
import { Field, Input } from './ui/field.ui'

/** What a site serves and how it caches: the create wizard and the site's Cache tab show the same fields. */
export function SiteSettingsFields<T extends SiteSettingsValues>({
  register,
  errors,
  part,
}: {
  register: UseFormRegister<T>
  errors: FieldErrors<SiteSettingsValues>
  part: 'content' | 'cache'
}) {
  const r = register as unknown as UseFormRegister<SiteSettingsValues>
  return part === 'content' ? (
    <>
      <Field label="Folder in the bucket (optional)" hint="Serve only the files under it, such as site/." error={errors.prefix?.message}>
        {(a) => <Input {...a} {...r('prefix')} className="max-w-60 font-mono" />}
      </Field>
      <Field label="Index document" error={errors.indexDocument?.message}>
        {(a) => <Input {...a} {...r('indexDocument')} className="max-w-60 font-mono" />}
      </Field>
      <Field label="Error document (optional)" hint="Shown for a missing page, such as 404.html." error={errors.errorDocument?.message}>
        {(a) => <Input {...a} {...r('errorDocument')} className="max-w-60 font-mono" />}
      </Field>
      <label className="flex items-start gap-2">
        <input type="checkbox" className="mt-1" {...r('spa')} />
        <span>
          Single-page app
          <span className="block text-xs text-muted">Paths without a file extension get the index document, so the app's own router handles them.</span>
        </span>
      </label>
    </>
  ) : (
    <>
      <Field label="Cache size on each edge node (MB)" error={errors.cacheMb?.message}>
        {(a) => <Input {...a} type="number" className="max-w-40" {...r('cacheMb', { valueAsNumber: true })} />}
      </Field>
      <Field label="Keep responses for (seconds)" hint="Unless a file's Cache-Control says less. 0 turns caching off." error={errors.cacheTtlSeconds?.message}>
        {(a) => <Input {...a} type="number" className="max-w-40" {...r('cacheTtlSeconds', { valueAsNumber: true })} />}
      </Field>
    </>
  )
}
