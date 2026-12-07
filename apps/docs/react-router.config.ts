import type { Config } from '@react-router/dev/config'
import { glob } from 'node:fs/promises'
import { createGetUrl, getSlugs } from 'fumadocs-core/source'

const docsUrl = createGetUrl('/docs')

// A static site: every docs page is rendered to its own index.html at build time.
export default {
  appDirectory: 'src',
  ssr: false,
  async prerender({ getStaticPaths }) {
    const paths = [...getStaticPaths()]
    for await (const entry of glob('**/*.{md,mdx}', { cwd: 'content/docs' })) paths.push(docsUrl(getSlugs(entry)))
    return paths
  },
} satisfies Config
