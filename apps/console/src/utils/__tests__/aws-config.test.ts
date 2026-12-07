import { expect, test } from 'vitest'
import { awsConfig } from '../aws-config.util'

test('a key becomes a CLI profile and environment variables for the project', () => {
  const { profile, env } = awsConfig({ id: 'CHAK0123', secret: 's3cret' }, { id: 'prj-0a1b', name: 'web' }, 'https://cloud.example.org')
  expect(profile).toBe(
    '[profile cloudhatch-web]\naws_access_key_id = CHAK0123\naws_secret_access_key = s3cret\nregion = prj-0a1b\nendpoint_url = https://cloud.example.org',
  )
  expect(env).toContain('export AWS_REGION=prj-0a1b')
  expect(env).toContain('export AWS_ENDPOINT_URL=https://cloud.example.org')
})
