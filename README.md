# cloudhatch

cloudhatch is a self-hosted cloud, in early development. The goal is that you install it on a Linux machine, or on a Mac through a Lima VM, and that machine becomes a node in your own cluster. The cluster will run virtual machines, block disks, S3-compatible object storage, VPC networks, load balancers, auto-scaling groups and IAM, managed from a web console laid out like the big cloud consoles.

So far there is the control plane's API, its database and job engine, and an Incus client. Nothing creates a VM yet.

## Development

You need [Bun](https://bun.sh).

```sh
bun install
bun run typecheck
bun run lint
bun run test
```

Start the API with an admin token of your choice, at least 16 characters (or put the variables in a `.env` file at the root):

```sh
CLOUDHATCH_ADMIN_TOKEN=a-long-random-secret bun run --cwd apps/api dev
```

It listens on port 8080. `GET /health` and the OpenAPI spec at `/openapi/json` answer without a token; every other request needs `Authorization: Bearer <token>`. Set `CLOUDHATCH_PORT` to change the port. The database is a SQLite file, `data/cloudhatch.db` under the directory you start it from (set `CLOUDHATCH_DB` to move it).

How the code is laid out, and the naming rules, are in [CONVENTIONS.md](CONVENTIONS.md).
