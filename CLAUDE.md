# CLAUDE.md

cloudhatch is a self-hosted cloud: one install turns a Linux machine (or a Mac, through a Lima VM) into a node that offers VMs, block disks, S3-compatible storage, VPC networking, load balancers, auto-scaling and IAM, managed from an AWS/GCP-style console.

Read `CONVENTIONS.md` before adding files: the layout (`apps/`, `packages/`, `features/`, `vendor/`), the layer folders and file suffixes, routes laid out like URLs, one use case per file, the database and job rules, and the tests.

- Everything is TypeScript on Bun. Third-party services (Incus, OVN, the object store, the identity provider) are driven over their APIs and pinned as manifests in `vendor/<libname>/<version>/`, never reimplemented.
- Check from the root: `bun run typecheck`, `bun run lint`, `bun run test`, `bun run format`. Tests are Vitest under Bun (`bunx --bun vitest run`), never `bun test`.
- Migrations come only from `bun run --cwd packages/db db:generate`, committed with the schema change.
- Code that talks to Incus is tested against `@cloudhatch/fake-incus`. Don't install Incus or anything system-wide to run the tests.
- Never copy AGPL, GPL, LGPL, SSPL, BSL or Elastic-licensed code. Permissive code goes only in `vendor/`, with its licence and source.
