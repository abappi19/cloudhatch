import { defineConfig } from 'oxlint'
import base, { inPackages, node } from 'linter'

export default defineConfig({ extends: [node, base, inPackages], ignorePatterns: ['drizzle'] })
