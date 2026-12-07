// Command gen writes internal/provider/resources_gen.go from openapi.json (the API's spec, written by
// scripts/openapi.ts) and the table in resources.go. Run through `go generate ./...`.
package main

import (
	"encoding/json"
	"fmt"
	"os"
	"regexp"
	"slices"
	"strings"

	"github.com/abappi19/cloudhatch/providers/terraform/internal/spec"
)

type schema struct {
	Ref         string             `json:"$ref"`
	Type        any                `json:"type"`
	Format      string             `json:"format"`
	Description string             `json:"description"`
	Properties  map[string]*schema `json:"properties"`
	Required    []string           `json:"required"`
	Items       *schema            `json:"items"`
	AnyOf       []*schema          `json:"anyOf"`
	OneOf       []*schema          `json:"oneOf"`
	Additional  any                `json:"additionalProperties"`
}

type operation struct {
	Summary     string `json:"summary"`
	RequestBody *struct {
		Content map[string]struct{ Schema *schema } `json:"content"`
	} `json:"requestBody"`
	Responses map[string]struct {
		Content map[string]struct{ Schema *schema } `json:"content"`
	} `json:"responses"`
}

type document struct {
	Paths      map[string]map[string]*operation `json:"paths"`
	Components struct {
		Schemas map[string]*schema `json:"schemas"`
	} `json:"components"`
}

var doc document

func must(err error) {
	if err != nil {
		fmt.Fprintln(os.Stderr, "gen:", err)
		os.Exit(1)
	}
}

func resolve(s *schema) *schema {
	if s != nil && s.Ref != "" {
		return resolve(doc.Components.Schemas[strings.TrimPrefix(s.Ref, "#/components/schemas/")])
	}
	return s
}

// The JSON schema's type names, without "null".
func types(s *schema) []string {
	switch t := s.Type.(type) {
	case string:
		return []string{t}
	case []any:
		var out []string
		for _, v := range t {
			if v != "null" {
				out = append(out, v.(string))
			}
		}
		return out
	}
	return nil
}

func tfType(s *schema) spec.Type {
	s = resolve(s)
	if s == nil {
		return spec.Type{Kind: spec.String}
	}
	if alts := append(slices.Clone(s.AnyOf), s.OneOf...); len(alts) > 0 {
		// TypeBox's numeric fields are "an integer, or a string holding one": the integer wins.
		var kinds []spec.Type
		for _, a := range alts {
			if t := resolve(a); t != nil && !slices.Equal(types(t), []string{"null"}) && (len(types(t)) > 0 || len(t.AnyOf) > 0 || t.Properties != nil) {
				kinds = append(kinds, tfType(t))
			}
		}
		for _, k := range kinds {
			if k.Kind == spec.Int || k.Kind == spec.Float {
				return k
			}
		}
		if len(kinds) > 0 {
			return kinds[0]
		}
		return spec.Type{Kind: spec.String}
	}
	switch t := types(s); {
	case slices.Contains(t, "integer"):
		return spec.Type{Kind: spec.Int}
	case slices.Contains(t, "number"):
		return spec.Type{Kind: spec.Float}
	case slices.Contains(t, "boolean"):
		return spec.Type{Kind: spec.Bool}
	case slices.Contains(t, "array"):
		elem := tfType(s.Items)
		return spec.Type{Kind: spec.List, Elem: &elem}
	case slices.Contains(t, "object") || s.Properties != nil:
		if len(s.Properties) == 0 {
			elem := spec.Type{Kind: spec.String}
			if a, ok := s.Additional.(map[string]any); ok {
				raw, _ := json.Marshal(a)
				var as schema
				must(json.Unmarshal(raw, &as))
				elem = tfType(&as)
			}
			return spec.Type{Kind: spec.Map, Elem: &elem}
		}
		return spec.Type{Kind: spec.Object, Attrs: objectAttrs(s)}
	}
	return spec.Type{Kind: spec.String}
}

// A nested object's attributes: whatever is required must be set, the rest may be.
func objectAttrs(s *schema) []spec.Attr {
	var out []spec.Attr
	for _, name := range sortedKeys(s.Properties) {
		p := resolve(s.Properties[name])
		required := slices.Contains(s.Required, name)
		out = append(out, spec.Attr{Name: snake(name), JSON: name, Type: tfType(p), Required: required, Optional: !required, Description: p.Description})
	}
	return out
}

func sortedKeys[V any](m map[string]V) []string {
	keys := make([]string, 0, len(m))
	for k := range m {
		keys = append(keys, k)
	}
	slices.Sort(keys)
	return keys
}

var upper = regexp.MustCompile(`([a-z0-9])([A-Z])`)

func snake(s string) string { return strings.ToLower(upper.ReplaceAllString(s, "${1}_${2}")) }

var sensitive = regexp.MustCompile(`(?i)password|secret|privatekey|userdata|^value$`)

func body(op *operation) *schema {
	if op == nil || op.RequestBody == nil {
		return nil
	}
	return resolve(op.RequestBody.Content["application/json"].Schema)
}

func response(op *operation) *schema {
	if op == nil {
		return nil
	}
	for _, code := range []string{"200", "201", "202"} {
		if r, ok := op.Responses[code]; ok {
			if s := resolve(r.Content["application/json"].Schema); s != nil && s.Properties != nil {
				return s
			}
		}
	}
	return nil
}

func build(d def) spec.Resource {
	const base = "/v1/projects/{project}"
	collection, item := doc.Paths[base+d.collection], doc.Paths[base+d.item]
	if collection == nil || item == nil || collection["post"] == nil || item["get"] == nil || item["delete"] == nil {
		must(fmt.Errorf("%s: the spec has no POST %s, or no GET and DELETE %s", d.name, d.collection, d.item))
	}
	r := spec.Resource{Name: d.name, Registry: d.registry, Collection: d.collection, Item: d.item, IDParam: d.idParam, Description: collection["post"].Summary}
	var update *schema
	for _, method := range []string{"patch", "put"} {
		if op := item[method]; op != nil {
			r.Update, update = strings.ToUpper(method), body(op)
		}
	}
	in, out := body(collection["post"]), response(item["get"])
	if out == nil {
		out = response(collection["post"])
	}

	r.Attrs = append(r.Attrs, spec.Attr{Name: "id", JSON: "id", Type: spec.Type{Kind: spec.String}, Computed: true, Description: "The resource's ID."})
	for _, p := range d.parents {
		r.Attrs = append(r.Attrs, spec.Attr{Name: p[0], JSON: p[1] + "Id", Type: spec.Type{Kind: spec.String}, Required: true, ForceNew: true})
		r.Parents = append(r.Parents, spec.Parent{Attr: p[0], Param: p[1]})
	}
	taken := func(name string) bool {
		return slices.ContainsFunc(r.Attrs, func(a spec.Attr) bool { return a.Name == snake(name) })
	}

	if in != nil {
		for _, name := range sortedKeys(in.Properties) {
			if taken(name) {
				continue
			}
			p := resolve(in.Properties[name])
			required := slices.Contains(in.Required, name)
			answered := out != nil && out.Properties[name] != nil
			updatable := update != nil && update.Properties[name] != nil
			r.Attrs = append(r.Attrs, spec.Attr{
				Name: snake(name), JSON: name, Type: tfType(p),
				Required: required, Optional: !required, Computed: !required && answered,
				ForceNew: !updatable, WriteOnly: out != nil && !answered,
				Sensitive: sensitive.MatchString(name), Description: p.Description,
			})
		}
	}
	if out != nil {
		for _, name := range sortedKeys(out.Properties) {
			if taken(name) || (in != nil && in.Properties[name] != nil) {
				continue
			}
			p := resolve(out.Properties[name])
			r.Attrs = append(r.Attrs, spec.Attr{Name: snake(name), JSON: name, Type: tfType(p), Computed: true, Sensitive: sensitive.MatchString(name), Description: p.Description})
		}
	}
	return r
}

func main() {
	raw, err := os.ReadFile("openapi.json")
	must(err)
	must(json.Unmarshal(raw, &doc))
	var out []spec.Resource
	for _, d := range defs {
		out = append(out, build(d))
	}
	var b strings.Builder
	b.WriteString("// Code generated by internal/gen from openapi.json. DO NOT EDIT.\n\npackage provider\n\nimport \"github.com/abappi19/cloudhatch/providers/terraform/internal/spec\"\n\nvar resources = []spec.Resource{\n")
	for _, r := range out {
		fmt.Fprintf(&b, "{\nName: %q,\nRegistry: %q,\nDescription: %q,\nCollection: %q,\nItem: %q,\nIDParam: %q,\nUpdate: %q,\n", r.Name, r.Registry, r.Description, r.Collection, r.Item, r.IDParam, r.Update)
		if len(r.Parents) > 0 {
			b.WriteString("Parents: []spec.Parent{\n")
			for _, p := range r.Parents {
				fmt.Fprintf(&b, "{Attr: %q, Param: %q},\n", p.Attr, p.Param)
			}
			b.WriteString("},\n")
		}
		b.WriteString("Attrs: ")
		writeAttrs(&b, r.Attrs)
		b.WriteString(",\n},\n")
	}
	b.WriteString("}\n")
	must(os.WriteFile("internal/provider/resources_gen.go", []byte(b.String()), 0o644))
}

var kindNames = map[spec.Kind]string{spec.String: "String", spec.Int: "Int", spec.Float: "Float", spec.Bool: "Bool", spec.List: "List", spec.Map: "Map", spec.Object: "Object"}

func writeType(b *strings.Builder, t spec.Type) {
	fmt.Fprintf(b, "spec.Type{Kind: spec.%s", kindNames[t.Kind])
	if t.Elem != nil {
		b.WriteString(", Elem: &")
		writeType(b, *t.Elem)
	}
	if len(t.Attrs) > 0 {
		b.WriteString(", Attrs: ")
		writeAttrs(b, t.Attrs)
	}
	b.WriteString("}")
}

func writeAttrs(b *strings.Builder, attrs []spec.Attr) {
	b.WriteString("[]spec.Attr{\n")
	for _, a := range attrs {
		fmt.Fprintf(b, "{Name: %q, JSON: %q, Type: ", a.Name, a.JSON)
		writeType(b, a.Type)
		flags := []struct {
			name string
			on   bool
		}{{"Required", a.Required}, {"Optional", a.Optional}, {"Computed", a.Computed}, {"ForceNew", a.ForceNew}, {"WriteOnly", a.WriteOnly}, {"Sensitive", a.Sensitive}}
		for _, f := range flags {
			if f.on {
				fmt.Fprintf(b, ", %s: true", f.name)
			}
		}
		if a.Description != "" {
			fmt.Fprintf(b, ", Description: %q", a.Description)
		}
		b.WriteString("},\n")
	}
	b.WriteString("}")
}
