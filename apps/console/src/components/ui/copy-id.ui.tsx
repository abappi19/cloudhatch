import { useState } from 'react'
import { Icon } from './icon.ui'

/** An ID in monospace with a button that copies it. */
export function CopyId({ value }: { value: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <span className="inline-flex items-center gap-1 font-mono text-xs">
      {value}
      <button
        type="button"
        className="cursor-pointer rounded p-0.5 text-muted hover:bg-subtle hover:text-fg"
        aria-label={copied ? 'Copied' : `Copy ${value}`}
        onClick={(e) => {
          e.stopPropagation()
          navigator.clipboard?.writeText(value).then(() => {
            setCopied(true)
            setTimeout(() => setCopied(false), 1500)
          })
        }}
      >
        <Icon name={copied ? 'check' : 'copy'} className="size-3.5" />
      </button>
    </span>
  )
}
