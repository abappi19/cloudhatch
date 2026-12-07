import { Link } from 'wouter'
import logo from '../../../../../assets/logo.svg'

/** The mark and the name, linking home. */
export function Brand() {
  return (
    <Link href="/" className="flex items-center gap-2 rounded px-1 font-semibold tracking-tight text-bar-fg">
      <img src={logo} alt="" className="h-5" />
      cloudhatch
    </Link>
  )
}
