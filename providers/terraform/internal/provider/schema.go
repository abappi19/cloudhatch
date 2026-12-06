package provider

import (
	"github.com/abappi19/cloudhatch/providers/terraform/internal/spec"
	"github.com/hashicorp/terraform-plugin-framework/attr"
	ds "github.com/hashicorp/terraform-plugin-framework/datasource/schema"
	rs "github.com/hashicorp/terraform-plugin-framework/resource/schema"
	"github.com/hashicorp/terraform-plugin-framework/resource/schema/boolplanmodifier"
	"github.com/hashicorp/terraform-plugin-framework/resource/schema/float64planmodifier"
	"github.com/hashicorp/terraform-plugin-framework/resource/schema/int64planmodifier"
	"github.com/hashicorp/terraform-plugin-framework/resource/schema/listplanmodifier"
	"github.com/hashicorp/terraform-plugin-framework/resource/schema/mapplanmodifier"
	"github.com/hashicorp/terraform-plugin-framework/resource/schema/objectplanmodifier"
	"github.com/hashicorp/terraform-plugin-framework/resource/schema/stringplanmodifier"
	"github.com/hashicorp/terraform-plugin-framework/types"
)

func attrType(t spec.Type) attr.Type {
	switch t.Kind {
	case spec.Int:
		return types.Int64Type
	case spec.Float:
		return types.Float64Type
	case spec.Bool:
		return types.BoolType
	case spec.List:
		return types.ListType{ElemType: attrType(*t.Elem)}
	case spec.Map:
		return types.MapType{ElemType: attrType(*t.Elem)}
	case spec.Object:
		fields := map[string]attr.Type{}
		for _, a := range t.Attrs {
			fields[a.Name] = attrType(a.Type)
		}
		return types.ObjectType{AttrTypes: fields}
	}
	return types.StringType
}

// resourceAttrs is a resource's schema. Inside an attribute only the API answers (computed), every
// nested attribute is computed too.
func resourceAttrs(attrs []spec.Attr, computedOnly bool) map[string]rs.Attribute {
	out := map[string]rs.Attribute{}
	for _, a := range attrs {
		req, opt, comp := a.Required, a.Optional, a.Computed
		if computedOnly {
			req, opt, comp = false, false, true
		}
		nestedComputed := computedOnly || (comp && !req && !opt)
		replace, keep := a.ForceNew && !computedOnly, a.Name == "id" && !computedOnly
		d, s := a.Description, a.Sensitive
		switch a.Type.Kind {
		case spec.Int:
			out[a.Name] = rs.Int64Attribute{Required: req, Optional: opt, Computed: comp, Sensitive: s, Description: d, PlanModifiers: mods(replace, false, int64planmodifier.RequiresReplace, int64planmodifier.UseStateForUnknown)}
		case spec.Float:
			out[a.Name] = rs.Float64Attribute{Required: req, Optional: opt, Computed: comp, Sensitive: s, Description: d, PlanModifiers: mods(replace, false, float64planmodifier.RequiresReplace, float64planmodifier.UseStateForUnknown)}
		case spec.Bool:
			out[a.Name] = rs.BoolAttribute{Required: req, Optional: opt, Computed: comp, Sensitive: s, Description: d, PlanModifiers: mods(replace, false, boolplanmodifier.RequiresReplace, boolplanmodifier.UseStateForUnknown)}
		case spec.List:
			if a.Type.Elem.Kind == spec.Object {
				out[a.Name] = rs.ListNestedAttribute{Required: req, Optional: opt, Computed: comp, Sensitive: s, Description: d, NestedObject: rs.NestedAttributeObject{Attributes: resourceAttrs(a.Type.Elem.Attrs, nestedComputed)}, PlanModifiers: mods(replace, false, listplanmodifier.RequiresReplace, listplanmodifier.UseStateForUnknown)}
			} else {
				out[a.Name] = rs.ListAttribute{Required: req, Optional: opt, Computed: comp, Sensitive: s, Description: d, ElementType: attrType(*a.Type.Elem), PlanModifiers: mods(replace, false, listplanmodifier.RequiresReplace, listplanmodifier.UseStateForUnknown)}
			}
		case spec.Map:
			if a.Type.Elem.Kind == spec.Object {
				out[a.Name] = rs.MapNestedAttribute{Required: req, Optional: opt, Computed: comp, Sensitive: s, Description: d, NestedObject: rs.NestedAttributeObject{Attributes: resourceAttrs(a.Type.Elem.Attrs, nestedComputed)}, PlanModifiers: mods(replace, false, mapplanmodifier.RequiresReplace, mapplanmodifier.UseStateForUnknown)}
			} else {
				out[a.Name] = rs.MapAttribute{Required: req, Optional: opt, Computed: comp, Sensitive: s, Description: d, ElementType: attrType(*a.Type.Elem), PlanModifiers: mods(replace, false, mapplanmodifier.RequiresReplace, mapplanmodifier.UseStateForUnknown)}
			}
		case spec.Object:
			out[a.Name] = rs.SingleNestedAttribute{Required: req, Optional: opt, Computed: comp, Sensitive: s, Description: d, Attributes: resourceAttrs(a.Type.Attrs, nestedComputed), PlanModifiers: mods(replace, false, objectplanmodifier.RequiresReplace, objectplanmodifier.UseStateForUnknown)}
		default:
			out[a.Name] = rs.StringAttribute{Required: req, Optional: opt, Computed: comp, Sensitive: s, Description: d, PlanModifiers: mods(replace, keep, stringplanmodifier.RequiresReplace, stringplanmodifier.UseStateForUnknown)}
		}
	}
	return out
}

// mods is the plan modifiers of one attribute: replace the resource when it changes, or keep its
// known value (the ID) while planning.
func mods[M any](replace, keep bool, requiresReplace, useState func() M) []M {
	var out []M
	if replace {
		out = append(out, requiresReplace())
	}
	if keep {
		out = append(out, useState())
	}
	return out
}

// dataSourceAttrs is the matching data source's schema: the ID and parents to look it up by, the rest read.
func dataSourceAttrs(r spec.Resource) map[string]ds.Attribute {
	lookup := map[string]bool{"id": true}
	for _, p := range r.Parents {
		lookup[p.Attr] = true
	}
	out := map[string]ds.Attribute{}
	for _, a := range r.Attrs {
		if a.WriteOnly {
			continue
		}
		out[a.Name] = dataSourceAttr(a.Type, lookup[a.Name], a.Sensitive, a.Description)
	}
	return out
}

func dataSourceAttr(t spec.Type, required, sensitive bool, d string) ds.Attribute {
	comp := !required
	switch t.Kind {
	case spec.Int:
		return ds.Int64Attribute{Required: required, Computed: comp, Sensitive: sensitive, Description: d}
	case spec.Float:
		return ds.Float64Attribute{Required: required, Computed: comp, Sensitive: sensitive, Description: d}
	case spec.Bool:
		return ds.BoolAttribute{Required: required, Computed: comp, Sensitive: sensitive, Description: d}
	case spec.List:
		if t.Elem.Kind == spec.Object {
			return ds.ListNestedAttribute{Computed: true, Sensitive: sensitive, Description: d, NestedObject: ds.NestedAttributeObject{Attributes: nestedDataSourceAttrs(t.Elem.Attrs)}}
		}
		return ds.ListAttribute{Computed: true, Sensitive: sensitive, Description: d, ElementType: attrType(*t.Elem)}
	case spec.Map:
		if t.Elem.Kind == spec.Object {
			return ds.MapNestedAttribute{Computed: true, Sensitive: sensitive, Description: d, NestedObject: ds.NestedAttributeObject{Attributes: nestedDataSourceAttrs(t.Elem.Attrs)}}
		}
		return ds.MapAttribute{Computed: true, Sensitive: sensitive, Description: d, ElementType: attrType(*t.Elem)}
	case spec.Object:
		return ds.SingleNestedAttribute{Computed: true, Sensitive: sensitive, Description: d, Attributes: nestedDataSourceAttrs(t.Attrs)}
	}
	return ds.StringAttribute{Required: required, Computed: comp, Sensitive: sensitive, Description: d}
}

func nestedDataSourceAttrs(attrs []spec.Attr) map[string]ds.Attribute {
	out := map[string]ds.Attribute{}
	for _, a := range attrs {
		out[a.Name] = dataSourceAttr(a.Type, false, a.Sensitive, a.Description)
	}
	return out
}
