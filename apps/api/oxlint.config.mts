import { defineConfig } from 'oxlint'
import base, { node } from 'linter'

export default defineConfig({ extends: [node, base], ignorePatterns: ['dist'] })
