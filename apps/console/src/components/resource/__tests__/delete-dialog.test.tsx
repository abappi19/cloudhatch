import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { DeleteDialog } from '../delete-dialog.component'

afterEach(cleanup)

test('one resource is confirmed by typing its name', () => {
  const confirm = vi.fn()
  render(<DeleteDialog open onClose={() => {}} noun="bucket" names={['assets']} onConfirm={confirm} />)
  expect(screen.getByText('Delete bucket assets?')).toBeTruthy()
  const button = screen.getByRole('button', { name: 'Delete' }) as HTMLButtonElement
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'asset' } })
  expect(button.disabled).toBe(true)
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'assets' } })
  fireEvent.click(button)
  expect(confirm).toHaveBeenCalledOnce()
})

test('several are confirmed by typing the verb', () => {
  const confirm = vi.fn()
  render(<DeleteDialog open onClose={() => {}} noun="instance" verb="Terminate" names={['web-1', 'web-2']} onConfirm={confirm} />)
  expect(screen.getByText('Terminate 2 instances?')).toBeTruthy()
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'terminate' } })
  fireEvent.click(screen.getByRole('button', { name: 'Terminate' }))
  expect(confirm).toHaveBeenCalledOnce()
})
