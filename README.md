<p align="center"><img src="assets/logo.svg" alt="cloudhatch logo" width="96"></p>

# cloudhatch

cloudhatch is an open-source, self-hosted cloud. You install it on a Linux machine, or on a Mac where it runs inside a Linux VM, and that machine becomes a node of your own cluster. You launch instances, networks, load balancers, buckets and managed databases through an HTTP API laid out like the big public clouds' APIs, through a web console, and, for S3 and part of EC2, with the AWS CLI and SDKs.

> Early development: cloudhatch is not ready for real workloads. The code is tested against a fake Incus, and has not yet run end to end on a real node or a Mac. No release has been published, so there are no packages and the install script has nothing to download yet: you build it from source. The docs say where a part is built but not connected.

## Who it is for

People who want a small cloud of their own that looks like AWS: a home lab, a small team, or a developer who wants S3 and EC2 style endpoints to point the AWS tools at. It targets one machine up to a small cluster. It does not aim to replace a large multi-tenant deployment.

## What is in it

- IAM: users, service accounts, project roles, API tokens, access keys and two-step codes.
- Instances: VMs and system containers, with images, key pairs, volumes and snapshots.
- Networking: VPCs, subnets, NAT, security groups, elastic IPs, load balancers and DNS zones.
- Storage: S3-compatible buckets and static sites.
- Managed PostgreSQL, ElastiCache (Valkey) and NATS.
- Monitoring, logs, alarms, an activity log and scheduled jobs.
- YAML stacks, applied with `cloudhatch plan` and `cloudhatch apply`.
- A web console laid out like the AWS and GCP consoles.

## Quick start

You need [Bun](https://bun.sh) and a Linux machine with root access. Check the machine first, then build and run:

```sh
git clone https://github.com/abappi19/cloudhatch.git
cd cloudhatch
bun install
bun run --cwd apps/cloudhatch build   # builds the console, then writes apps/cloudhatch/dist/cloudhatch
sudo install apps/cloudhatch/dist/cloudhatch /usr/local/bin/

sudo cloudhatch preflight
sudo cloudhatch serve
```

`serve` listens on port 8080 and prints a one-time setup token (the service doesn't; `sudo cloudhatch setup-token` does). Open `http://localhost:8080/` and paste the token to create the first admin, or do the setup from the command line. On a Mac, build the same way, then run `cloudhatch serve` without `sudo`: it creates a Lima VM and runs the node there.

The step-by-step pages:

- [Install on Linux](apps/docs/content/docs/getting-started/linux.mdx): requirements, supported distributions, adding machines.
- [Install on a Mac](apps/docs/content/docs/getting-started/macos.mdx): the Lima VM and its limits (KVM guests need Apple silicon M3 or newer and macOS 15 or newer; otherwise containers only).
- [First-run setup](apps/docs/content/docs/getting-started/first-run-setup.mdx).
- [Quick start](apps/docs/content/docs/getting-started/quick-start.mdx): from a fresh install to an instance and a bucket.

Once a release exists, `packaging/install.sh` installs the package for Debian, Ubuntu and Fedora and the plain binary elsewhere. It is not usable before then.

## Using the AWS CLI

The S3 endpoint and the EC2 endpoint accept requests signed with Signature Version 4 and a cloudhatch access key. Point the AWS tools at them with `--endpoint-url`:

```sh
aws configure --profile cloudhatch   # the access key (CHAK...) and its secret

# S3, on the object store's port
aws --profile cloudhatch --endpoint-url http://localhost:8333 s3 cp photo.jpg s3://photos/
aws --profile cloudhatch --endpoint-url http://localhost:8333 s3 ls s3://photos/

# EC2, at /ec2 on the API; the region is the project's ID
aws --profile cloudhatch --endpoint-url http://localhost:8080/ec2 --region prj-... ec2 describe-instances
```

The EC2 endpoint answers these actions and no others: `RunInstances`, `DescribeInstances`, `StartInstances`, `StopInstances`, `RebootInstances`, `TerminateInstances`, `DescribeImages`, `DescribeInstanceTypes`, `CreateKeyPair`, `ImportKeyPair`, `DescribeKeyPairs`, `DeleteKeyPair`, and for volumes `CreateVolume`, `DescribeVolumes`, `AttachVolume`, `DetachVolume`, `DeleteVolume` and `ModifyVolume`. Snapshots, tags, regions and availability zones are not there yet. Everything else is reached through cloudhatch's own API. See [AWS CLI and SDKs](apps/docs/content/docs/aws/aws-cli.mdx) and [AWS coverage](apps/docs/content/docs/aws/coverage.mdx), which lists each AWS service and action and whether cloudhatch has it.

## Services

The full table, with what each service is missing, is on the [AWS coverage](apps/docs/content/docs/aws/coverage.mdx) page.

| AWS counterpart | cloudhatch | Status |
| --- | --- | --- |
| EC2 instances | [Instances](apps/docs/content/docs/services/instances.mdx) | Partial: VMs and containers, a fixed list of instance types |
| EC2 Auto Scaling | [Auto-scaling groups](apps/docs/content/docs/services/auto-scaling.mdx) | Partial: target tracking on one metric |
| AMIs, key pairs | [Images](apps/docs/content/docs/services/images.mdx), [key pairs](apps/docs/content/docs/services/key-pairs.mdx) | Built |
| EBS | [Volumes and snapshots](apps/docs/content/docs/services/volumes.mdx) | Built |
| ECR | [Container registry](apps/docs/content/docs/services/container-registry.mdx) | Built |
| S3 | [Buckets](apps/docs/content/docs/services/buckets.mdx) | Partial: key grants and public reads; no bucket policies or versioning |
| VPC, security groups | [VPCs](apps/docs/content/docs/services/vpcs.mdx) | Built |
| Elastic IPs | [Elastic IPs](apps/docs/content/docs/services/vpcs.mdx#elastic-ips) | Partial: you bring the address |
| Elastic Load Balancing | [Load balancers](apps/docs/content/docs/services/load-balancers.mdx) | Built |
| Route 53 | [DNS zones](apps/docs/content/docs/services/dns.mdx) | Partial: zones and records only |
| RDS for PostgreSQL, ElastiCache | [Managed services](apps/docs/content/docs/services/managed-services.mdx) | Built |
| SQS, SNS | NATS queues and topics | Partial: cloudhatch's own HTTP API, not the SQS and SNS APIs |
| CloudWatch | [Monitoring](apps/docs/content/docs/services/monitoring.mdx), [alarms](apps/docs/content/docs/services/alarms.mdx) | Partial: five instance metrics, webhook alarms |
| CloudTrail | [Activity log](apps/docs/content/docs/services/activity.mdx) | Built |
| EventBridge Scheduler | [Scheduled jobs](apps/docs/content/docs/services/scheduled-jobs.mdx) | Built |
| CloudFormation | YAML stacks | Built |
| IAM | [IAM](apps/docs/content/docs/services/iam.mdx) | Partial: roles, no policies |
| Secrets Manager | [Secrets](apps/docs/content/docs/services/secrets.mdx) | Partial: no rotation |
| Lambda, ECS, EKS, EFS, CloudFront, DynamoDB, KMS | | Not built |

"Built" means the code exists and passes its tests against a fake Incus; see the note at the top about real nodes.

## How it compares

How cloudhatch differs from other self-hosted options. Where another project is stronger, the table says so. Facts about the other projects come from their public documentation; check there before deciding.

| | cloudhatch | OpenStack | CloudStack | Proxmox VE | Ubicloud |
| --- | --- | --- | --- | --- | --- |
| Licence | Apache-2.0, no paid tier | Apache-2.0 | Apache-2.0 | AGPL-3.0 | Open source |
| AWS API compatibility | S3 and a subset of EC2, through the AWS CLI and SDKs | Its own APIs; an EC2 API is a separate add-on project | Its own API | Its own API | Its own API |
| Built-in web console | Yes | Yes (Horizon) | Yes | Yes | Yes |
| Shape of an install | One binary on one machine | Several services, planned per deployment | A management server, a database and hypervisor hosts | An ISO installed on each host | A control plane and bare-metal hosts |
| Hosted option from the project | No | No | No | No | Yes |
| Maturity | Early development, nothing released | Mature, widely deployed | Mature, widely deployed | Mature, widely deployed | Not checked |
| Service breadth | Compute, storage, networking, databases, monitoring, IAM | Much broader | Broader | VMs, containers, storage, clustering and HA | Compute, networking, block storage, PostgreSQL |
| Large multi-node clusters | Not tested | Built for them | Built for them | Clusters supported | Runs on bare-metal providers |

cloudhatch's pitch is narrow: the AWS tools and an AWS-shaped console on a single machine, with one binary to install and run. OpenStack and CloudStack cover far more and scale further, with more to operate. Proxmox VE is the better choice for plain virtualization today. Ubicloud is the closest in spirit and has a hosted service.

## Architecture

The control plane is one Bun process: an Elysia API with a SQLite database, the durable job engine and the web console. A node agent runs on each machine with the `compute` role. The control plane and agents drive other software over its own API and never reimplement it:

- [Incus](https://linuxcontainers.org/incus/) runs VMs and containers.
- SeaweedFS stores objects behind the S3 endpoint.
- HAProxy and OVN carry traffic; WireGuard links the nodes.
- VictoriaMetrics and VictoriaLogs keep metrics and logs; PowerDNS serves DNS zones.

Pinned versions, download URLs and checksums for these are under [`vendor/`](vendor). The installer fetches them and checks the checksums. Read [Nodes](apps/docs/content/docs/concepts/nodes.mdx) and [Projects](apps/docs/content/docs/concepts/projects.mdx) for the model; the code layout is in [CONVENTIONS.md](CONVENTIONS.md):

| Folder | Holds |
| --- | --- |
| `apps/` | `cloudhatch` (the CLI and control plane), `api`, `console` (React and Vite), `docs`, `e2e` |
| `features/` | One package per API feature |
| `packages/` | Shared code: database, jobs, scheduler, the Incus client, the installer |
| `providers/terraform` | A Terraform provider generated from the API's OpenAPI spec; not published |

## Console

The control plane serves the console on the API's port, `http://<control plane>:8080/`. It has a project switcher and service search in the top bar, a services menu by group, list pages with filters and bulk actions, detail pages with tabs, and a step-by-step wizard to launch an instance. See [The web console](apps/docs/content/docs/console/index.mdx).

## Configuration

Settings come from environment variables (with the packages, `/etc/cloudhatch/cloudhatch.env`) and, for the install settings, flags or a YAML file (`cloudhatch init --print-config` prints one with every default, `cloudhatch config show` shows where each value came from). The database is a SQLite file, `/var/lib/cloudhatch/cloudhatch.db` (`data/cloudhatch.db` when run from source); `CLOUDHATCH_PORT` changes the port. See [Environment variables](apps/docs/content/docs/reference/environment.mdx), [Install settings](apps/docs/content/docs/reference/configuration.mdx) and the [CLI reference](apps/docs/content/docs/reference/cli.mdx).

## Development

You need [Bun](https://bun.sh).

```sh
bun install
bun run check     # format, typecheck, lint and tests
```

To run the API from source (put variables in a `.env` file at the root):

```sh
bun run --cwd apps/api dev
```

It listens on port 8080 and prints the setup token on each start from a terminal until first-run setup is done; `cloudhatch setup-token` makes one for the service. `CLOUDHATCH_ADMIN_TOKEN` (16 characters or more) lets automation sign in with `Authorization: Bearer <token>`. `GET /health` and the OpenAPI spec at `/openapi/json` answer without signing in.

## Contributing

Read [CONVENTIONS.md](CONVENTIONS.md) for the layout and naming rules. Make `bun run check` pass before you open a pull request. Report security problems privately, as [SECURITY.md](SECURITY.md) describes.

## Licence

[Apache-2.0](LICENSE).
