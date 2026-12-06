import { defineConfig } from 'oxlint'
import base, { web } from 'linter'

export default defineConfig({
  extends: [web, base],
  ignorePatterns: ['dist'],
  rules: {
    // ESLint's 'never' leaves a JSX element passed as a prop (`action={<CopyButton />}`) alone, and oxlint's flags it.
    'react/jsx-curly-brace-presence': ['warn', { props: 'never', children: 'never', propElementValues: 'ignore' }],
  },
})
