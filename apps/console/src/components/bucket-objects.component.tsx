import { useState } from 'react'
import { useBucketObjectChanges, useBucketObjects } from '../hooks/use-bucket'
import { useProject } from '../hooks/use-resources'
import { presignObject } from '../services/bucket.service'
import { toast } from '../stores/toast.store'
import { bytes } from '../utils/format.util'
import { Button } from './ui/button.ui'
import { EmptyState } from './ui/empty-state.ui'
import { Panel } from './ui/panel.ui'
import { Time } from './ui/time.ui'

/**
 * A bucket's objects, a folder at a time: upload files into the folder, download an object through a
 * short-lived presigned link, copy that link, or delete the object. The bytes go between the browser and
 * the object store directly.
 */
export function BucketObjects({ bucket }: { bucket: { id: string; status?: string } }) {
  const project = useProject()
  const [prefix, setPrefix] = useState('')
  const list = useBucketObjects(bucket.id, prefix)
  const { upload, remove } = useBucketObjectChanges(bucket.id, prefix)
  const parts = prefix.split('/').filter(Boolean)
  const link = async (key: string) => (await presignObject(project, bucket.id, key, 'GET')).url
  const fail = (error: Error) => toast(error.message, 'error')

  if (bucket.status !== 'available') return <p className="text-muted">The bucket is {bucket.status}.</p>
  return (
    <Panel
      title={
        <nav aria-label="Folder" className="flex flex-wrap gap-1">
          <button type="button" className="text-accent hover:underline" onClick={() => setPrefix('')}>
            Objects
          </button>
          {parts.map((part, i) => (
            <span key={i}>
              {' / '}
              <button type="button" className="text-accent hover:underline" onClick={() => setPrefix(`${parts.slice(0, i + 1).join('/')}/`)}>
                {part}
              </button>
            </span>
          ))}
        </nav>
      }
      actions={
        <label className="cursor-pointer">
          <span className="sr-only">Upload files</span>
          <input
            type="file"
            multiple
            className="sr-only"
            onChange={(e) => {
              const files = [...(e.target.files ?? [])]
              e.target.value = ''
              if (files.length)
                upload.mutate(files, { onSuccess: () => toast(`Uploaded ${files.length} file${files.length === 1 ? '' : 's'}.`), onError: fail })
            }}
          />
          <span aria-hidden className="inline-flex h-8 items-center rounded border border-line px-3 text-sm">
            {upload.isPending ? 'Uploading…' : 'Upload'}
          </span>
        </label>
      }
    >
      {list.isPending ? (
        <p className="p-4 text-muted">Loading…</p>
      ) : list.error ? (
        <p className="p-4 text-danger">{list.error.message}</p>
      ) : !list.data.objects.length && !list.data.folders.length ? (
        <EmptyState title="No objects here">Upload files, or put them with any S3 client and an access key granted on this bucket.</EmptyState>
      ) : (
        <table className="w-full text-sm">
          <thead className="text-left text-muted">
            <tr>
              <th className="px-4 py-2 font-normal">Name</th>
              <th className="px-4 py-2 font-normal">Size</th>
              <th className="px-4 py-2 font-normal">Modified</th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {list.data.folders.map((folder) => (
              <tr key={folder}>
                <td className="px-4 py-2" colSpan={4}>
                  <button type="button" className="text-accent hover:underline" onClick={() => setPrefix(folder)}>
                    {folder.slice(prefix.length)}
                  </button>
                </td>
              </tr>
            ))}
            {list.data.objects.map((object) => (
              <tr key={object.key}>
                <td className="px-4 py-2 font-mono break-all">{object.key.slice(prefix.length)}</td>
                <td className="px-4 py-2">{bytes(object.size)}</td>
                <td className="px-4 py-2">
                  <Time iso={object.lastModified} />
                </td>
                <td className="px-4 py-2 text-right whitespace-nowrap">
                  <Button size="sm" onClick={() => link(object.key).then((url) => window.open(url, '_blank', 'noopener'), fail)}>
                    Download
                  </Button>{' '}
                  <Button
                    size="sm"
                    onClick={() =>
                      link(object.key)
                        .then((url) => navigator.clipboard.writeText(url))
                        .then(() => toast('Copied a link that works for 5 minutes.'), fail)
                    }
                  >
                    Copy link
                  </Button>{' '}
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={remove.isPending}
                    onClick={() => {
                      if (confirm(`Delete ${object.key}?`)) remove.mutate(object.key, { onSuccess: () => toast(`Deleted ${object.key}.`), onError: fail })
                    }}
                  >
                    Delete
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Panel>
  )
}
