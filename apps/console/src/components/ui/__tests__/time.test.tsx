import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { Time } from '../time.ui'

afterEach(cleanup)

// Public images come without a createdAt; the images list used to throw on them and blank the page.
test('a missing or broken time shows a dash instead of throwing', () => {
  render(
    <>
      <Time iso={undefined} />
      <Time iso="not a date" />
    </>,
  )
  expect(screen.getAllByText('–')).toHaveLength(2)
})
