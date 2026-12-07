/** The file a key pair's private key is saved as when it is made, in the key pair dialog and on its create page. */
export const keyFile = (keyPairName: string) => `${keyPairName}.pem`

/** The `ssh` command that signs in to `host` as `user` with a key pair's private key, quoted as AWS shows it. */
export const sshCommand = (keyPairName: string, user: string, host: string) => `ssh -i "${keyFile(keyPairName)}" ${user}@${host}`
