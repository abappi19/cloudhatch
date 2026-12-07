/** Saves `text` as a file named `name`, as the browser does for a download link. */
export function saveFile(name: string, text: string, type = 'application/x-pem-file') {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type }))
  a.download = name
  a.click()
  URL.revokeObjectURL(a.href)
}
