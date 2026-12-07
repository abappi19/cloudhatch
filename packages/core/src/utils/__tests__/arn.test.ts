import { expect, test } from 'vitest'
import { addArns, arnOf } from '../arn.util'

test('a resource row gets an AWS-shaped ARN from its ID prefix, the project, and the cluster region', () => {
  expect(arnOf({ id: 'i-0abc', projectId: 'prj-1' })).toBe('arn:cloudhatch:ec2:local:prj-1:instance/i-0abc')
  expect(arnOf({ id: 'lb-9' }, 'prj-2')).toBe('arn:cloudhatch:elasticloadbalancing:local:prj-2:loadbalancer/lb-9')
  // S3 ARNs name the bucket and carry no region or account.
  expect(arnOf({ id: 'bkt-1', name: 'assets' })).toBe('arn:cloudhatch:s3:::assets')
  expect(arnOf({ id: 'job-1', projectId: 'prj-1' })).toBeUndefined()
})

test('addArns marks each row of a list and leaves other values alone', () => {
  const rows = [{ id: 'vol-1', projectId: 'prj-1' }, { id: 'job-1' }]
  addArns(rows)
  expect(rows[0]).toMatchObject({ arn: 'arn:cloudhatch:ec2:local:prj-1:volume/vol-1' })
  expect(rows[1]).not.toHaveProperty('arn')
  expect(() => addArns('text')).not.toThrow()
  expect(() => addArns(undefined)).not.toThrow()
})
