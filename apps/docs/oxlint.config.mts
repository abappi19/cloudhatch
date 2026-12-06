import { defineConfig } from 'oxlint'
import base, { web } from 'linter'

export default defineConfig({ extends: [web, base], ignorePatterns: ['build', '.react-router', '.source'] })
