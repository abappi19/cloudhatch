import { Link } from 'wouter'
import { EmptyState } from '../components/ui/empty-state.ui'
import { buttonClass } from '../components/ui/button.ui'

export function NotFoundScreen() {
  return (
    <EmptyState
      title="There's no page here"
      action={
        <Link href="/" className={buttonClass()}>
          Go to the console home
        </Link>
      }
    >
      The link may be old, or the resource was deleted.
    </EmptyState>
  )
}
