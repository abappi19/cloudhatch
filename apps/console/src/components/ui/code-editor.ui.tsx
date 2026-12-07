import { type ComponentProps, useRef } from 'react'
import { cn } from '../../utils/cn.util'

/** A plain textarea for code, in monospace with line numbers beside it that scroll with it. Tab inserts two spaces. */
export function CodeEditor({ value = '', className, ...props }: ComponentProps<'textarea'> & { value?: string }) {
  const gutter = useRef<HTMLDivElement>(null)
  const lines = String(value).split('\n').length
  return (
    <div className={cn('flex h-96 overflow-hidden rounded border border-line-strong/60 bg-surface font-mono text-xs leading-5', className)}>
      <div ref={gutter} aria-hidden className="overflow-hidden border-r border-line bg-subtle/60 px-2 py-2 text-right text-muted select-none">
        {Array.from({ length: lines }, (_, i) => (
          <div key={i}>{i + 1}</div>
        ))}
      </div>
      <textarea
        spellCheck={false}
        wrap="off"
        value={value}
        className="flex-1 resize-none bg-transparent p-2 outline-none"
        onScroll={(e) => {
          if (gutter.current) gutter.current.scrollTop = e.currentTarget.scrollTop
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Tab' || e.shiftKey) return
          e.preventDefault()
          // The browser's own insert keeps undo working.
          document.execCommand('insertText', false, '  ')
        }}
        {...props}
      />
    </div>
  )
}
