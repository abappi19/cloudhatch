package main

// The API's OpenAPI spec, then the resources generated from it. Needs bun, from the monorepo.
//go:generate bun scripts/openapi.ts openapi.json
//go:generate go run ./internal/gen
//go:generate gofmt -w internal/provider/resources_gen.go
