# Security

## Reporting a vulnerability

Please report security problems privately, through GitHub's private vulnerability reporting: open the repository's **Security** tab and choose **Report a vulnerability** (https://github.com/abappi19/cloudhatch/security/advisories/new). Don't open a public issue or pull request for it.

Include what you found, the version or commit, how to reproduce it, and what an attacker could do with it. A proof of concept helps.

## What happens next

- Within 3 working days you get a reply saying the report arrived.
- Within 10 working days you hear whether we treat it as a vulnerability, and how serious it is.
- We aim to release a fix within 90 days of the report, sooner for serious issues, and keep you updated until then.
- Once a fix is released, we publish a GitHub security advisory that credits you, unless you'd rather not be named. Please keep the details private until then.

## Supported versions

cloudhatch is in early development and has no stable release yet. Fixes go into the newest release only; upgrade to it to get them.

## Scope

This covers the code in this repository: the control plane, the node agent, the installer, the console and the packages. Problems in the components cloudhatch installs (Incus, OVN, SeaweedFS, HAProxy, PowerDNS and the others listed under `vendor/`) belong with those projects; tell us too if cloudhatch's configuration of them makes the problem worse.

For hardening a cluster that faces the internet, see the "Public mode hardening checklist" page in the docs.
