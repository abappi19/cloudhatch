import { loader } from 'fumadocs-core/source'
import { defineDocs } from 'fumadocs-mdx/macro'
import { docsRoute } from '../consts/site.const'

export const docs = defineDocs({ dir: 'content/docs', docs: { async: true } })

export const source = loader({ source: docs.toFumadocsSource(), baseUrl: docsRoute })
