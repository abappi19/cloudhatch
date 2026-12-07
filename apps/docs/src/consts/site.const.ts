import type { BaseLayoutProps } from 'fumadocs-ui/layouts/shared'

export const siteName = 'cloudhatch'
export const docsRoute = '/docs'

/** The top bar every layout shares. */
export const baseOptions = (): BaseLayoutProps => ({ nav: { title: siteName }, githubUrl: 'https://github.com/abappi19/cloudhatch' })
