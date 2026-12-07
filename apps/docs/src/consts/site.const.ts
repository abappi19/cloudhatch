import type { BaseLayoutProps } from 'fumadocs-ui/layouts/shared'
import { createElement } from 'react'
import logo from '../../../../assets/logo.svg?url'

export const siteName = 'cloudhatch'
export const docsRoute = '/docs'

/** The top bar every layout shares. */
export const baseOptions = (): BaseLayoutProps => ({
  nav: { title: createElement('span', { className: 'flex items-center gap-2' }, createElement('img', { src: logo, alt: '', className: 'h-5' }), siteName) },
  githubUrl: 'https://github.com/abappi19/cloudhatch',
})
