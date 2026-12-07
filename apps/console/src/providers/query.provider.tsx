import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'

// No retries: a failed read shows its error and a way to try again at once.
const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 15_000 } } })

/** The one TanStack Query client, which holds every API read. */
export function QueryProvider({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}
