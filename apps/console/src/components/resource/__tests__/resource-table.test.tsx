import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { type Column, ResourceTable } from '../resource-table.component'

afterEach(cleanup)

type Row = { id: string; name: string; size: number }
const rows: Row[] = Array.from({ length: 25 }, (_, i) => ({ id: `vol-${i}`, name: `disk-${i}`, size: (i * 7) % 25 }))
const columns: Column<Row>[] = [
  { key: 'name', label: 'Name' },
  { key: 'size', label: 'Size' },
  { key: 'id', label: 'ID', hidden: true },
]

const names = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((r) => within(r).getAllByRole('cell')[1]!.textContent)

test('pages of 20, filter by any value, and sort by a column', () => {
  render(<ResourceTable title="Volumes" rows={rows} columns={columns} actions={() => null} />)
  expect(names()).toHaveLength(20)
  expect(screen.getByText('1–20 of 25')).toBeTruthy()
  fireEvent.click(screen.getByLabelText('Next page'))
  expect(names()).toHaveLength(5)

  fireEvent.change(screen.getByLabelText('Filter volumes'), { target: { value: 'disk-1' } })
  // disk-1 and disk-10 to disk-19
  expect(names()).toHaveLength(11)

  fireEvent.change(screen.getByLabelText('Filter volumes'), { target: { value: '' } })
  fireEvent.click(screen.getByRole('button', { name: 'Size' }))
  expect(names()[0]).toBe('disk-0')
  fireEvent.click(screen.getByRole('button', { name: 'Size' }))
  expect(screen.getByRole('columnheader', { name: 'Size' }).getAttribute('aria-sort')).toBe('descending')
  expect(names()[0]).toBe('disk-7') // 7 * 7 % 25 = 24, the largest
})

test('bulk actions get the chosen rows, and the header box chooses the whole page', () => {
  const actions = vi.fn((chosen: Row[]) => <span>{chosen.length} chosen</span>)
  render(<ResourceTable title="Volumes" rows={rows} columns={columns} actions={actions} />)
  fireEvent.click(screen.getByLabelText('Choose vol-3'))
  expect(screen.getByText('1 chosen')).toBeTruthy()
  fireEvent.click(screen.getByLabelText('Choose every row on this page'))
  expect(screen.getByText('20 chosen')).toBeTruthy()
  expect(actions.mock.lastCall![0].map((r) => r.id)).toContain('vol-19')
})

test('the column picker shows a hidden column', () => {
  render(<ResourceTable title="Volumes" rows={rows} columns={columns} />)
  expect(screen.queryByRole('columnheader', { name: 'ID' })).toBeNull()
  fireEvent.click(screen.getByLabelText('Columns'))
  fireEvent.click(screen.getByRole('checkbox', { name: 'ID' }))
  expect(screen.getByRole('columnheader', { name: 'ID' })).toBeTruthy()
})

test('an empty list shows its empty state, and an error offers to try again', () => {
  const retry = vi.fn()
  const { rerender } = render(<ResourceTable title="Volumes" rows={[]} columns={columns} empty={<p>No volumes yet</p>} />)
  expect(screen.getByText('No volumes yet')).toBeTruthy()
  rerender(<ResourceTable title="Volumes" rows={undefined} columns={columns} error={new Error('The API answered 500.')} onRefresh={retry} />)
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(retry).toHaveBeenCalled()
})
