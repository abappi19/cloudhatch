import { useEffect, useState } from 'react'
import { THEME_KEY } from '../consts/app.const'

export type Theme = 'system' | 'light' | 'dark'

// Storage can throw (blocked site data, some private windows); the theme then just isn't kept.
function saved(): Theme {
  try {
    const theme = localStorage.getItem(THEME_KEY)
    return theme === 'light' || theme === 'dark' ? theme : 'system'
  } catch {
    return 'system'
  }
}

/** System, light or dark, kept in localStorage. `system` leaves it to prefers-color-scheme. */
export function useTheme() {
  const [theme, setTheme] = useState(saved)
  useEffect(() => {
    const root = document.documentElement
    if (theme === 'system') delete root.dataset.theme
    else root.dataset.theme = theme
    try {
      if (theme === 'system') localStorage.removeItem(THEME_KEY)
      else localStorage.setItem(THEME_KEY, theme)
    } catch {}
  }, [theme])
  return [theme, setTheme] as const
}
