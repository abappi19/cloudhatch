// Package spec describes the provider's resources: what internal/gen generates from the API's OpenAPI
// spec, and what the generic resource and data source in internal/provider read.
package spec

// Kind is an attribute's Terraform type.
type Kind int

const (
	String Kind = iota
	Int
	Float
	Bool
	List   // of Elem
	Map    // of Elem, keyed by string
	Object // with Attrs
)

// Type is an attribute's type; Elem for a list or map, Attrs for an object.
type Type struct {
	Kind  Kind
	Elem  *Type
	Attrs []Attr
}

// Attr is one attribute: its snake_case name in Terraform and its camelCase name in the API's JSON.
type Attr struct {
	Name        string
	JSON        string
	Type        Type
	Required    bool // the API needs it on create
	Optional    bool // the API takes it on create
	Computed    bool // the API answers it (for an argument: it has a default)
	ForceNew    bool // a change replaces the resource: the API can't update it in place
	WriteOnly   bool // the API takes it but never answers it, such as a secret's value
	Sensitive   bool
	Description string
}

// Parent is a path parameter from another resource, such as a subnet's VPC.
type Parent struct {
	Attr  string // the attribute that holds its ID, such as vpc_id
	Param string // the path parameter, such as vpc
}

// Resource is one resource type and the API calls behind it. Paths are under /v1/projects/{project}.
type Resource struct {
	Name        string // cloudhatch_instance
	Registry    string // cloudhatch::compute::instance, the same type in the YAML stacks' registry
	Description string
	Collection  string // POST to create: /instances/
	Item        string // GET, update and DELETE: /instances/{id}
	IDParam     string // the item's path parameter: id
	Update      string // PUT, PATCH, or empty when every change replaces it
	Parents     []Parent
	Attrs       []Attr
}
