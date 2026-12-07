import { defineConfig } from 'oxlint'
import base, { node } from 'linter'

// The pre-commit hook's lint over the staged files: the shared rules, from the root, whichever workspace a
// file is in. Each workspace's own config (with its layer's import rules) runs in `bun run lint`.
export default defineConfig({ extends: [node, base] })
