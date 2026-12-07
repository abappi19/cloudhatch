import { defineConfig } from 'oxlint'
import base, { inFeatures, node } from 'linter'

export default defineConfig({ extends: [node, base, inFeatures] })
