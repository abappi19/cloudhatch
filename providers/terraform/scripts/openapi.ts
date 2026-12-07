// Writes the API's OpenAPI spec to the file named by the first argument, from the app itself, with no
// server running. Run by `go generate` in providers/terraform.
process.env.CLOUDHATCH_DB = ':memory:'
const { app } = await import('../../../apps/api/src/app')
const res = await app.handle(new Request('http://localhost/openapi/json'))
await Bun.write(process.argv[2]!, JSON.stringify(await res.json(), null, 2) + '\n')
process.exit(0)
