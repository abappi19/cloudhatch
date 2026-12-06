# Conventions

## Layout

The repo is a Bun workspace run by Turborepo, with every workspace in one of three folders, plus `vendor/`:

- `apps/`: what gets run. `apps/api` is the control plane's API (`@cloudhatch/api`).
- `packages/`: shared libraries with no routes. `packages/linter` holds the oxlint rules every workspace extends, `packages/db` the database (the Drizzle client, the tables and their one migration history), `packages/jobs` the durable job engine, `packages/core` the environment and the API's guard, `packages/incus` the typed Incus REST client, `packages/fake-incus` a fake Incus server for tests, and `packages/testing` the tests' setup.
- `features/`: one package per feature of the API, named `@cloudhatch/feature-<name>`, which `apps/api` mounts. Each exports one named Elysia plugin from `src/index.ts`, with its own `prefix` when it has routes and lifecycle hooks such as `onStart` for its jobs, and takes Elysia as a peer dependency. Inside, it uses the layer folders and suffixes below, with its tables in `src/db/<feature>.schema.ts`.
- `vendor/`: the third-party components we install, one folder per component and version (`vendor/<libname>/<version>/`). See `vendor/README.md`.

Imports flow one way, from apps to features to packages. A package never imports a feature or an app, and a feature never imports an app. A feature uses another only by its package name, which is its `src/index.ts`, and never in a cycle. A package is imported by its name or an export its `package.json` declares, never by a path into its files. Packages and features export their TypeScript source, with no build step. The `no-restricted-imports` rule in `packages/linter` enforces this: a workspace in `packages/` puts `inPackages` after `base` in its `oxlint.config.mts`, and one in `features/` puts `inFeatures` there.

Run the checks from the root. Each one is a `turbo run` task over every workspace that has the script: `bun run typecheck`, `bun run lint` and `bun run test`. Formatting is oxfmt over the whole repo (`.oxfmtrc.json`): `bun run format` rewrites the files and `bun run format:check` checks them. The pre-commit hook (`.husky/pre-commit`) runs `bun run format` and `bun run lint`. For one workspace, use its own script: `bun run --cwd packages/jobs test`.

## Layers

Each workspace is laid out by layer. Each file sits in its layer's folder under the workspace's `src/`, with a kebab-case name and the layer's suffix. Add a new suffix only when none of these fits.

The API, the features and the packages:

| Folder | Suffix | What goes there | Example |
| --- | --- | --- | --- |
| `routes/` | `*.route.ts`, `index.ts` | Laid out like the URLs (below) | `health.route.ts` |
| `middlewares/` | `*.middleware.ts` | Named Elysia plugins with hooks | `guard.middleware.ts` |
| `services/` | `*.service.ts` | Logic with side effects: the database, Incus, jobs | `claim.service.ts` |
| `consts/` | `*.const.ts` | Config and fixed values | `env.const.ts` |
| `utils/` | `*.util.ts` | Pure helpers | `backoff.util.ts` |
| `types/` | `*.type.ts` | Types more than one file uses | `instance.type.ts` |
| `schema/`, `db/` | `*.schema.ts` | Drizzle tables | `jobs.schema.ts` |

The console and the desktop app's UI (from M3):

| Folder | Suffix | What goes there | Example |
| --- | --- | --- | --- |
| `screens/` | `*.screen.tsx` | One page each | `instances.screen.tsx` |
| `components/` | `*.component.tsx` | Parts of a page, one per file | `top-bar.component.tsx` |
| `components/ui/` | `*.ui.tsx` | The primitives the components build on | `button.ui.tsx` |
| `hooks/` | `use-*.ts` | TanStack Query hooks and other React hooks | `instances/use-instances.ts` |
| `queries/` | `*.query.ts` | Every read from the API, one file per area | `instance.query.ts` |
| `services/` | `*.service.ts` | The API client, and every change to the API's data, one file per area | `instance.service.ts` |
| `schemas/` | `*.schema.ts` | zod schemas for the forms | `launch-instance.schema.ts` |
| `stores/` | `*.store.ts` | Zustand stores, for UI state shared across screens only | `toast.store.ts` |
| `providers/` | `*.provider.tsx` | Context providers that wrap the app | `query.provider.tsx` |

Server data goes through TanStack Query, every form through React Hook Form with zod, and Zustand holds only UI state shared across screens, never server data.

### One use case per file

Split files by use case, not by how many things they hold. A file may hold several functions or types when they serve one use case (starting and stopping an instance), and is split when it mixes use cases or passes about 200 lines. Components stay one per file and routes one per URL. A new feature goes in its own file, never in one that serves another use case. When an area gets several files, group them in a folder inside the layer (`services/instances/`). Generated files (`packages/db/drizzle/`, `dist/`) are exempt.

## The API

`apps/api/src/main.ts` is the entry: it migrates the database, then listens. `src/app.ts` puts the middlewares and the routes together in order and exports `App`, the type the console's client uses. `@cloudhatch/core/consts/env` reads and checks the whole environment once, when it first loads; use its `env`, never `process.env`.

`routes/` is laid out like the URLs, the way a file-based router is. A path with its own endpoints and nothing under it is one `<segment>.route.ts` (`apps/api/src/routes/health.route.ts` is `/health`). A path with more under it is a folder: its `index.ts` holds the path's own endpoints and joins its files and subfolders, with the segment as its prefix. A path parameter is a `[name]` folder or file. Every method on one path lives in the same file.

The guard (`@cloudhatch/core/middlewares/guard`) runs before every route, so a route is private unless `isOpen` lists it. The OpenAPI spec is served at `/openapi/json`, built from the TypeBox schemas the routes validate with; tools outside this repo (the Terraform provider, the CLI) are generated from it.

### Database

SQLite through `bun:sqlite` and Drizzle, in `packages/db` (`@cloudhatch/db`): `import { db } from '@cloudhatch/db'`, and each table from `@cloudhatch/db/schema/<name>.schema`, one file per table or small group. A feature keeps its own tables in `src/db/<feature>.schema.ts`, and `packages/db/drizzle.config.ts` reads those too, so there is one migration history. Use Drizzle's query builder; raw `sql` only where the builder has no method, so a later move to Postgres stays a schema rewrite. Migrations in `packages/db/drizzle/` come only from `bun run --cwd packages/db db:generate`, never by hand, and go in the same commit as the schema change. Every change is expand then contract: add first, remove a release later, so the previous release still runs on the new schema.

IDs are a type prefix and 17 hex characters (`id('i')` in `columns.schema.ts` gives `i-0f3a…`).

### Jobs

Every change to a resource is a job (`@cloudhatch/jobs`): a row in the `jobs` table that a handler for its `kind` runs one `step` at a time, returning the next step and its state. The engine saves both before going on, so a crash reruns only the step that was running. Steps must be safe to run twice. One job per resource runs at a time.

## Tests

Vitest, run under Bun (`bunx --bun vitest run`), since the code uses Bun's own APIs (`bun:sqlite`, `Bun.serve`). Tests go in a `__tests__/` folder next to the code they test, one file per area (`jobs.test.ts`), with shared fixtures in a file of their own. Each workspace's `vitest.config.ts` runs `@cloudhatch/testing/setup` before each test file, which gives the file its own in-memory database, migrated. Import `test`, `expect` and the rest from `vitest`. Mock the clock with `vi.setSystemTime` and undo it with `vi.useRealTimers()`. Code that talks to Incus is tested against `@cloudhatch/fake-incus`, never a real Incus.

## Vendor

Third-party components (Incus, OVN, the object store, the IdP, HAProxy) are pinned manifests under `vendor/<libname>/<version>/`, never binaries or source trees. Permissive code (Apache-2.0, MIT, BSD, ISC) may be copied there with its licence file and a note of the source and commit. AGPL, GPL, LGPL, SSPL, BSL and Elastic-licensed code is never copied; those components only run unmodified as separate processes.
