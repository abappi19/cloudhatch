import { createFromSource } from 'fumadocs-core/search/server'
import { source } from '../services/source.service'

const server = createFromSource(source, { language: 'english' })

export const loader = () => server.staticGET()
