// Files imported as text (`import script from './run.sh' with { type: 'text' }`), which Bun inlines, also
// into the compiled binary.
declare module '*.sh' {
  const text: string
  export default text
}
declare module '*.conf' {
  const text: string
  export default text
}
declare module '*.service' {
  const text: string
  export default text
}
