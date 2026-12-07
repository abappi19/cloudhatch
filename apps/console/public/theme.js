// Applies a saved light or dark theme before the page paints, so it doesn't flash the system one.
// The key is THEME_KEY in src/consts/app.const.ts.
try {
  const theme = localStorage.getItem('cloudhatch-theme')
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme
} catch {}
