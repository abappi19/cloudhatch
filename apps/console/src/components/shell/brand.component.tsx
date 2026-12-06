import { Link } from 'wouter'

/** The mark (a hatched square) and the name, linking home. */
export function Brand() {
  return (
    <Link href="/" className="flex items-center gap-2 rounded px-1 font-semibold tracking-tight text-bar-fg">
      <span className="grid size-6 place-items-center rounded bg-[#232b36]">
        <span className="hatch size-3.5 rounded-[2px]" />
      </span>
      cloudhatch
    </Link>
  )
}
