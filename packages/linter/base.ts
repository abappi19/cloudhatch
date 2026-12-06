import { defineConfig } from 'oxlint'

export { default as node } from 'oxlint-config-universe/node'
export { default as web } from 'oxlint-config-universe/web'

/**
 * Shared oxlint rules for the cloudhatch workspaces. Each workspace's `oxlint.config.mts` puts its universe
 * preset first and this after it, then `inPackages` for a workspace in packages/ or `inFeatures` for one in
 * features/:
 *
 * ```ts
 * import { defineConfig } from 'oxlint'
 * import base, { node } from 'linter'
 *
 * export default defineConfig({ extends: [node, base] })
 * ```
 *
 * oxlint doesn't pass `ignorePatterns` through `extends`, so this declares none; a workspace sets its own.
 */

// Imports flow downward only: apps → features → packages. A package is imported by its name or the
// exports its package.json declares, a feature by its name alone (its src/index.ts), never by their files.
const deep = {
  group: ['@cloudhatch/*/src/**', '@cloudhatch/feature-*/**', '**/packages/*/**', '**/features/*/**'],
  message: 'Import a package by its name or its declared exports, and a feature by its name, never by their files.',
}
const apps = {
  group: ['@cloudhatch/api', '@cloudhatch/api/**', '**/apps/**'],
  message: 'Features and packages never import an app: imports flow from apps to features to packages.',
}
const features = {
  group: ['@cloudhatch/feature-*', '@cloudhatch/feature-*/**'],
  message: 'A package never imports a feature: imports flow from apps to features to packages.',
}
// oxlint takes a rule's options from the last config that sets it, so each layer lists every pattern it needs.
type Pattern = { group: string[]; message: string }
const restrict = (...patterns: Pattern[]): ['error', { patterns: Pattern[] }] => ['error', { patterns }]

const base = defineConfig({
  rules: {
    // The code uses one-line guard clauses (`if (!x) return`) throughout; braces would change style, not behaviour.
    curly: 'off',
    'no-restricted-imports': restrict(deep),
  },
})

/** After `base`, for a workspace in packages/: it imports no feature and no app. */
export const inPackages = defineConfig({ rules: { 'no-restricted-imports': restrict(deep, features, apps) } })
/** After `base`, for a workspace in features/: it imports no app. */
export const inFeatures = defineConfig({ rules: { 'no-restricted-imports': restrict(deep, apps) } })

export default base
