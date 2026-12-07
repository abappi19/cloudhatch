import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { PreviewBadge } from '../preview-badge.ui'

vi.mock('../../../consts/services.const', async (original) => ({ ...(await original<object>()), PREVIEW: new Set(['sites']) })) // none is Preview now
afterEach(cleanup)

test('only the services on the Preview list get the badge', () => {
  render(
    <>
      <PreviewBadge kind="sites" />
      <PreviewBadge kind="instances" />
    </>,
  )
  expect(screen.getAllByText('Preview')).toHaveLength(1)
  expect(screen.getByText('Preview').getAttribute('title')).toBe('Not yet tested on a real host')
})
