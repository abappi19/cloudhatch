/** Where the chosen theme is kept; public/theme.js reads the same key before the page paints. */
export const THEME_KEY = 'cloudhatch-theme'

/** With VITE_MOCK=1 every API call is answered in the browser by src/mocks, for working on the console without the API. */
export const MOCK = import.meta.env.VITE_MOCK === '1'
