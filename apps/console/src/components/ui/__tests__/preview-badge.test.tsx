import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { PreviewBadge } from '../preview-badge.ui'

afterEach(cleanup)

test('only the services on the Preview list get the badge', () => {
  render(
    <>
      <PreviewBadge kind="dns-zones" />
      <PreviewBadge kind="instances" />
    </>,
  )
  expect(screen.getAllByText('Preview')).toHaveLength(1)
  expect(screen.getByText('Preview').getAttribute('title')).toBe('Not yet tested on a real host')
})
