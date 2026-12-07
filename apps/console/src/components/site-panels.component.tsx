import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { usePurgeSite, useUpdateSite, useVerifySite } from '../hooks/use-site'
import { type SiteSettingsValues, siteSettingsSchema } from '../schemas/site.schema'
import { toast } from '../stores/toast.store'
import type { Resource } from '../types/resource.type'
import { SiteSettingsFields } from './site-settings-fields.component'
import { Button } from './ui/button.ui'
import { CopyId } from './ui/copy-id.ui'
import { KeyValues, Panel } from './ui/panel.ui'
import { StatusBadge } from './ui/status-badge.ui'
import { Time } from './ui/time.ui'

type Site = Resource & { verification?: { name: string; value: string }; verifiedAt?: string | Date | null; certificateExpiresAt?: string | Date | null }

/** The hostname: the TXT record that proves it's yours, Verify, and the certificate once it's issued. */
export function SiteHostname({ site }: { site: Site }) {
  const verify = useVerifySite(site.id)
  return (
    <div className="grid gap-4">
      {!site.verifiedAt && site.verification && (
        <Panel
          title="Prove the hostname is yours"
          actions={
            <Button
              variant="primary"
              disabled={verify.isPending}
              onClick={() => verify.mutate(undefined, { onSuccess: () => toast('Verified. The certificate comes next.') })}
            >
              Verify
            </Button>
          }
        >
          <div className="grid gap-3 p-4">
            <p>Add this TXT record where the domain's DNS is hosted, then select Verify. A zone in this project needs nothing.</p>
            <KeyValues
              items={[
                ['Type', 'TXT'],
                ['Name', <CopyId key="n" value={site.verification.name} />],
                ['Value', <CopyId key="v" value={site.verification.value} />],
              ]}
            />
            {verify.error && <p className="text-danger">{verify.error.message}</p>}
          </div>
        </Panel>
      )}
      <Panel title="Certificate">
        <KeyValues
          items={[
            ['Status', <StatusBadge key="s" status={String(site.status)} />],
            ['Hostname verified', site.verifiedAt ? <Time key="v" iso={site.verifiedAt} /> : 'Not yet'],
            ['Certificate expires', site.certificateExpiresAt ? <Time key="c" iso={site.certificateExpiresAt} /> : 'Not issued yet'],
          ]}
        />
      </Panel>
    </div>
  )
}

/** What the site serves and how it caches, saved together, and Purge. */
export function SiteCache({ site }: { site: Site }) {
  const update = useUpdateSite(site.id)
  const purge = usePurgeSite(site.id)
  const form = useForm<SiteSettingsValues>({
    resolver: zodResolver(siteSettingsSchema),
    defaultValues: {
      prefix: String(site.prefix ?? ''),
      indexDocument: String(site.indexDocument ?? 'index.html'),
      errorDocument: String(site.errorDocument ?? ''),
      spa: site.spa === true,
      cacheMb: Number(site.cacheMb ?? 64),
      cacheTtlSeconds: Number(site.cacheTtlSeconds ?? 300),
    },
  })
  return (
    <div className="grid gap-4">
      <Panel
        title="Cache"
        actions={
          <Button
            disabled={purge.isPending}
            onClick={() =>
              purge.mutate(undefined, { onSuccess: () => toast('Emptying the cache on every edge node.'), onError: (e) => toast(e.message, 'error') })
            }
          >
            Purge cache
          </Button>
        }
      >
        <form
          className="grid gap-4 p-4"
          onSubmit={form.handleSubmit((v) => update.mutate(v, { onSuccess: () => toast('Saved. The edge nodes pick it up in a few seconds.') }))}
        >
          <SiteSettingsFields register={form.register} errors={form.formState.errors} part="content" />
          <SiteSettingsFields register={form.register} errors={form.formState.errors} part="cache" />
          {update.error && <p className="text-danger">{update.error.message}</p>}
          <div>
            <Button type="submit" variant="primary" disabled={update.isPending}>
              Save settings
            </Button>
          </div>
        </form>
      </Panel>
    </div>
  )
}
