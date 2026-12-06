/**
 * An access key as an AWS CLI profile and as environment variables. The region is the project's ID, which
 * is how the EC2-compatible API scopes calls to a project, and the endpoint is the console's own origin.
 */
export function awsConfig(key: { id: string; secret: string }, project: { id: string; name: string }, endpoint: string) {
  const profile = [
    `[profile cloudhatch-${project.name}]`,
    `aws_access_key_id = ${key.id}`,
    `aws_secret_access_key = ${key.secret}`,
    `region = ${project.id}`,
    `endpoint_url = ${endpoint}`,
  ].join('\n')
  const env = [
    `export AWS_ACCESS_KEY_ID=${key.id}`,
    `export AWS_SECRET_ACCESS_KEY=${key.secret}`,
    `export AWS_REGION=${project.id}`,
    `export AWS_ENDPOINT_URL=${endpoint}`,
  ].join('\n')
  return { profile, env }
}
