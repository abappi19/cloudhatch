# cloudhatch

cloudhatch is a self-hosted cloud, in early development. The goal is that you install it on a Linux machine, or on a Mac through a Lima VM, and that machine becomes a node in your own cluster. The cluster will run virtual machines, block disks, S3-compatible object storage, VPC networks, load balancers, auto-scaling groups and IAM, managed from a web console laid out like the big cloud consoles and from a desktop app that shows the same console.

So far the repo holds the workspace setup and nothing you can run.

## Development

You need [Bun](https://bun.sh).

```sh
bun install
bun run typecheck
bun run lint
bun run test
```

How the code is laid out, and the naming rules, are in [CONVENTIONS.md](CONVENTIONS.md).
