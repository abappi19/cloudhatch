import { useState } from 'react'
import { Button } from './button.ui'
import { Icon } from './icon.ui'

/** A block of text to paste somewhere, with one button that copies all of it. */
export function CopyBlock({ label, text }: { label: string; text: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <figure className="grid gap-1">
      <figcaption className="flex items-center justify-between gap-2">
        <span className="font-medium">{label}</span>
        <Button
          size="sm"
          onClick={() =>
            navigator.clipboard?.writeText(text).then(() => {
              setCopied(true)
              setTimeout(() => setCopied(false), 1500)
            })
          }
        >
          <Icon name={copied ? 'check' : 'copy'} className="size-3.5" />
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </figcaption>
      <pre className="overflow-x-auto rounded border border-line bg-subtle/60 p-3 font-mono text-xs">{text}</pre>
    </figure>
  )
}
