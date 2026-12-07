# vendor

The third-party components cloudhatch installs on a node (Incus, OVN, the object store, the identity provider, HAProxy), one folder per component and version: `vendor/<libname>/<version>/`.

Each folder holds:

- `manifest.json`: the name, the version, the licence (SPDX ID), the source (project URL and the release or commit), and per OS and arch the download URL and its SHA-256 checksum.
- Our config for it and the script that installs it, when it needs them.

The installer downloads the file named in the manifest at install time and refuses it if the checksum differs. Binaries and full source trees are never committed.

Code under Apache-2.0, MIT, BSD or ISC may be copied here with its licence file and a note of the source and commit. Code under AGPL, GPL, LGPL, SSPL, BSL or the Elastic licence is never copied: those components run unmodified as separate processes.
