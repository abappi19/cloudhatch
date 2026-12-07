package provider

import (
	"encoding/json"
	"fmt"
	"math/big"
	"strconv"

	"github.com/abappi19/cloudhatch/providers/terraform/internal/spec"
	"github.com/hashicorp/terraform-plugin-go/tftypes"
)

// Converts between the API's JSON and Terraform's values, by the generated spec, so one resource
// implementation serves every resource type.

func tfType(t spec.Type) tftypes.Type {
	switch t.Kind {
	case spec.Int, spec.Float:
		return tftypes.Number
	case spec.Bool:
		return tftypes.Bool
	case spec.List:
		return tftypes.List{ElementType: tfType(*t.Elem)}
	case spec.Map:
		return tftypes.Map{ElementType: tfType(*t.Elem)}
	case spec.Object:
		return objectType(t.Attrs)
	}
	return tftypes.String
}

func objectType(attrs []spec.Attr) tftypes.Object {
	types := map[string]tftypes.Type{}
	for _, a := range attrs {
		types[a.Name] = tfType(a.Type)
	}
	return tftypes.Object{AttributeTypes: types}
}

// fromJSON is the Terraform value of `v` from the API's JSON; nil is null.
func fromJSON(v any, t spec.Type) tftypes.Value {
	typ := tfType(t)
	if v == nil {
		return tftypes.NewValue(typ, nil)
	}
	switch t.Kind {
	case spec.Int, spec.Float:
		switch n := v.(type) {
		case float64:
			return tftypes.NewValue(typ, new(big.Float).SetFloat64(n))
		case string:
			if f, err := strconv.ParseFloat(n, 64); err == nil {
				return tftypes.NewValue(typ, new(big.Float).SetFloat64(f))
			}
		}
		return tftypes.NewValue(typ, nil)
	case spec.Bool:
		b, _ := v.(bool)
		return tftypes.NewValue(typ, b)
	case spec.List:
		items, _ := v.([]any)
		values := make([]tftypes.Value, 0, len(items))
		for _, item := range items {
			values = append(values, fromJSON(item, *t.Elem))
		}
		return tftypes.NewValue(typ, values)
	case spec.Map:
		entries, _ := v.(map[string]any)
		values := map[string]tftypes.Value{}
		for k, item := range entries {
			values[k] = fromJSON(item, *t.Elem)
		}
		return tftypes.NewValue(typ, values)
	case spec.Object:
		fields, _ := v.(map[string]any)
		values := map[string]tftypes.Value{}
		for _, a := range t.Attrs {
			values[a.Name] = fromJSON(fields[a.JSON], a.Type)
		}
		return tftypes.NewValue(typ, values)
	}
	switch s := v.(type) {
	case string:
		return tftypes.NewValue(typ, s)
	case float64, bool:
		return tftypes.NewValue(typ, fmt.Sprint(s))
	}
	raw, _ := json.Marshal(v) // an object where the spec says string: keep it as JSON text
	return tftypes.NewValue(typ, string(raw))
}

// toJSON is the API's JSON for a known Terraform value; ok is false while it is unknown.
func toJSON(v tftypes.Value, t spec.Type) (out any, ok bool, err error) {
	if !v.IsFullyKnown() {
		return nil, false, nil
	}
	if v.IsNull() {
		return nil, true, nil
	}
	switch t.Kind {
	case spec.Int, spec.Float:
		var n big.Float
		if err := v.As(&n); err != nil {
			return nil, false, err
		}
		if t.Kind == spec.Int {
			i, _ := n.Int64()
			return i, true, nil
		}
		f, _ := n.Float64()
		return f, true, nil
	case spec.Bool:
		var b bool
		err := v.As(&b)
		return b, err == nil, err
	case spec.List:
		var items []tftypes.Value
		if err := v.As(&items); err != nil {
			return nil, false, err
		}
		out := make([]any, 0, len(items))
		for _, item := range items {
			j, _, err := toJSON(item, *t.Elem)
			if err != nil {
				return nil, false, err
			}
			out = append(out, j)
		}
		return out, true, nil
	case spec.Map:
		var entries map[string]tftypes.Value
		if err := v.As(&entries); err != nil {
			return nil, false, err
		}
		out := map[string]any{}
		for k, item := range entries {
			if out[k], _, err = toJSON(item, *t.Elem); err != nil {
				return nil, false, err
			}
		}
		return out, true, nil
	case spec.Object:
		var fields map[string]tftypes.Value
		if err := v.As(&fields); err != nil {
			return nil, false, err
		}
		return attrsJSON(fields, t.Attrs, func(spec.Attr) bool { return true })
	}
	var s string
	err = v.As(&s)
	return s, err == nil, err
}

// attrsJSON is the JSON object of the attributes `keep` picks, leaving out nulls.
func attrsJSON(fields map[string]tftypes.Value, attrs []spec.Attr, keep func(spec.Attr) bool) (map[string]any, bool, error) {
	out := map[string]any{}
	for _, a := range attrs {
		if !keep(a) {
			continue
		}
		j, ok, err := toJSON(fields[a.Name], a.Type)
		if err != nil {
			return nil, false, err
		}
		if ok && j != nil {
			out[a.JSON] = j
		}
	}
	return out, true, nil
}

// fields is a top-level object value's attributes by name.
func fields(v tftypes.Value) (map[string]tftypes.Value, error) {
	out := map[string]tftypes.Value{}
	if v.IsNull() || !v.IsKnown() {
		return out, nil
	}
	err := v.As(&out)
	return out, err
}
