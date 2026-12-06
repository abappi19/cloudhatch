# cloudhatch

cloudhatch is a self-hosted cloud, in early development. The goal is that you install it on a Linux machine, or on a Mac through a Lima VM, and that machine becomes a node in your own cluster. The cluster will run virtual machines, block disks, S3-compatible object storage, VPC networks, load balancers, auto-scaling groups and IAM, managed from a web console laid out like the big cloud consoles.

It is an early MVP: IAM, EC2-style instances in VPC networks, S3-compatible storage, caches and sites already work on a real Incus node. VMs inside a node and the macOS-native mode are not tested yet.

## Why cloudhatch

cloudhatch is for people who want a small cloud of their own that looks like AWS. How it differs from other self-hosted options:

- One install gives you the control plane, the node agent and an AWS-style web console. Behind it are IAM, an EC2-compatible API, S3-compatible object storage, VPC networks, caches and static sites.
- It runs instances on [Incus](https://linuxcontainers.org/incus/), so containers and VMs share one engine, and a single machine can be a whole cluster.
- It is Apache-2.0 licensed and has no paid tier.
- A Mac can host it through a Lima VM, as well as a Linux machine.

[OpenStack](https://www.openstack.org) and [CloudStack](https://cloudstack.apache.org) are broad, mature platforms for large deployments, with more services and more to operate than cloudhatch. [Proxmox VE](https://www.proxmox.com) is a virtualization platform with its own web interface for VMs and containers. [Ubicloud](https://www.ubicloud.com) is an open source cloud that also runs as a hosted service. cloudhatch covers a smaller set of services, aimed at one person or a small team.

## Development

You need [Bun](https://bun.sh).

```sh
bun install
bun run typecheck
bun run lint
bun run test
```

Start the API (put any variables in a `.env` file at the root):

```sh
bun run --cwd apps/api dev
```

It listens on port 8080 (set `CLOUDHATCH_PORT` to change it). Until the first-run setup is done, each start prints a one-time setup token; `POST /v1/setup` with that token makes the first admin and names the cluster. `GET /health`, `GET /v1/setup` and the OpenAPI spec at `/openapi/json` answer without signing in. For automation, set `CLOUDHATCH_ADMIN_TOKEN` (at least 16 characters): `Authorization: Bearer <token>` then signs in as a cluster admin. The database is a SQLite file, `data/cloudhatch.db` under the directory you start it from (set `CLOUDHATCH_DB` to move it).

How the code is laid out, and the naming rules, are in [CONVENTIONS.md](CONVENTIONS.md).
