import { expect, test } from 'vitest'
import { can, minRole } from '../index'
import { call, orgWithProject, user } from './fixtures'

test('an action needs the role the table gives, or one from its verb', () => {
  expect(minRole('members.change')).toBe('admin')
  expect(minRole('instance.list')).toBe('viewer')
  expect(minRole('instance.get')).toBe('viewer')
  expect(minRole('instance.create')).toBe('editor')
  expect(minRole('secret.read')).toBe('editor')
  expect(minRole('secrets.read')).toBe('viewer')
})

test('can() follows the caller role on the project, and cluster admins may do anything', async () => {
  const { project } = await orgWithProject()
  const [viewer, editor, admin, outsider] = await Promise.all([user(), user(), user(), user()])
  for (const [who, role] of [
    [viewer, 'viewer'],
    [editor, 'editor'],
    [admin, 'admin'],
  ] as const)
    expect((await call('PUT', `/v1/projects/${project.id}/members/${who.id}`, { body: { role } })).status).toBe(200)

  const principal = (id: string) => ({ kind: 'user' as const, id, admin: false, via: 'token' as const, credentialId: '' })
  const table = [
    ['instance.list', [true, true, true, false]],
    ['instance.create', [false, true, true, false]],
    ['members.change', [false, false, true, false]],
  ] as const
  for (const [action, expected] of table)
    expect(await Promise.all([viewer, editor, admin, outsider].map((who) => can(principal(who.id), project.id, action)))).toEqual(expected)
  expect(await can({ kind: 'admin', id: 'admin' }, project.id, 'members.change')).toBe(true)
  expect(await can(null, project.id, 'instance.list')).toBe(false)
})
