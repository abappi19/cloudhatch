package provider

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"

	"github.com/abappi19/cloudhatch/providers/terraform/internal/spec"
	"github.com/hashicorp/terraform-plugin-framework/path"
	"github.com/hashicorp/terraform-plugin-framework/resource"
	rs "github.com/hashicorp/terraform-plugin-framework/resource/schema"
	"github.com/hashicorp/terraform-plugin-go/tftypes"
)

// genericResource is every resource: its spec says which API calls make, read, change and delete it, and
// how its attributes map to the API's JSON. A change made by a job is waited for until the item is ready.
type genericResource struct {
	spec   spec.Resource
	client *client
}

var (
	_ resource.ResourceWithConfigure   = &genericResource{}
	_ resource.ResourceWithImportState = &genericResource{}
)

func (r *genericResource) Metadata(_ context.Context, _ resource.MetadataRequest, resp *resource.MetadataResponse) {
	resp.TypeName = r.spec.Name
}

func (r *genericResource) Schema(_ context.Context, _ resource.SchemaRequest, resp *resource.SchemaResponse) {
	resp.Schema = rs.Schema{Description: fmt.Sprintf("%s. The YAML stacks' type is %s.", r.spec.Description, r.spec.Registry), Attributes: resourceAttrs(r.spec.Attrs, false)}
}

func (r *genericResource) Configure(_ context.Context, req resource.ConfigureRequest, _ *resource.ConfigureResponse) {
	r.client, _ = req.ProviderData.(*client)
}

// url is a path under the project, with its parents' IDs and the item's ID filled in.
func (r *genericResource) url(template string, values map[string]tftypes.Value, id string) string {
	path := "/v1/projects/" + r.client.project + template
	for _, p := range r.spec.Parents {
		var parent string
		_ = values[p.Attr].As(&parent)
		path = strings.ReplaceAll(path, "{"+p.Param+"}", parent)
	}
	return strings.ReplaceAll(path, "{"+r.spec.IDParam+"}", id)
}

func isParent(r spec.Resource, name string) bool {
	for _, p := range r.Parents {
		if p.Attr == name {
			return true
		}
	}
	return false
}

// state is the new state: the API's answer for what it answers, and the configuration's values for the
// rest. An optional attribute the configuration leaves out takes the API's value only when the API
// computes it, so a default the API fills in doesn't show as a change. A read (refresh, import) takes
// the API's value for every required attribute and every one already set, to show drift.
func (r *genericResource) state(planned map[string]tftypes.Value, item map[string]any, fromRead bool) tftypes.Value {
	values := map[string]tftypes.Value{}
	for _, a := range r.spec.Attrs {
		v, answered := item[a.JSON]
		prior, had := planned[a.Name]
		switch {
		case answered && !a.WriteOnly && !isParent(r.spec, a.Name) && (a.Computed || (fromRead && (a.Required || (had && !prior.IsNull())))):
			values[a.Name] = fromJSON(v, a.Type)
		case had && prior.IsKnown():
			values[a.Name] = prior
		default:
			values[a.Name] = fromJSON(nil, a.Type)
		}
	}
	return tftypes.NewValue(objectType(r.spec.Attrs), values)
}

func (r *genericResource) body(values map[string]tftypes.Value, update bool) (map[string]any, error) {
	out, _, err := attrsJSON(values, r.spec.Attrs, func(a spec.Attr) bool {
		takes := (a.Required || a.Optional) && !isParent(r.spec, a.Name)
		// PATCH takes what can change; PUT takes the whole resource again.
		return takes && (!update || r.spec.Update == http.MethodPut || !a.ForceNew)
	})
	return out, err
}

func (r *genericResource) Create(ctx context.Context, req resource.CreateRequest, resp *resource.CreateResponse) {
	planned, err := fields(req.Plan.Raw)
	if err == nil {
		var body map[string]any
		if body, err = r.body(planned, false); err == nil {
			var made map[string]any
			if made, err = r.client.call(ctx, http.MethodPost, r.url(r.spec.Collection, planned, ""), body); err == nil {
				id, _ := made["id"].(string)
				if id == "" {
					err = fmt.Errorf("the API's answer to creating %s has no id", r.spec.Name)
				} else {
					// Saved at once, so a failed wait leaves it in the state, to be deleted or fixed.
					planned["id"] = tftypes.NewValue(tftypes.String, id)
					resp.State.Raw = r.state(planned, made, false)
					var item map[string]any
					if item, err = r.client.waitReady(ctx, r.url(r.spec.Item, planned, id)); err == nil {
						for k, v := range made { // what only the create answers, such as a generated private key
							if _, ok := item[k]; !ok {
								item[k] = v
							}
						}
						resp.State.Raw = r.state(planned, item, false)
					}
				}
			}
		}
	}
	if err != nil {
		resp.Diagnostics.AddError("Creating "+r.spec.Name+" failed", err.Error())
	}
}

func (r *genericResource) Read(ctx context.Context, req resource.ReadRequest, resp *resource.ReadResponse) {
	prior, err := fields(req.State.Raw)
	if err == nil {
		var id string
		_ = prior["id"].As(&id)
		var item map[string]any
		item, err = r.client.call(ctx, http.MethodGet, r.url(r.spec.Item, prior, id), nil)
		if errors.Is(err, errNotFound) || (err == nil && gone[status(item)]) {
			resp.State.RemoveResource(ctx)
			return
		}
		if err == nil {
			resp.State.Raw = r.state(prior, item, true)
		}
	}
	if err != nil {
		resp.Diagnostics.AddError("Reading "+r.spec.Name+" failed", err.Error())
	}
}

func (r *genericResource) Update(ctx context.Context, req resource.UpdateRequest, resp *resource.UpdateResponse) {
	planned, err := fields(req.Plan.Raw)
	if err == nil && r.spec.Update == "" {
		err = fmt.Errorf("%s can't be changed in place", r.spec.Name) // every argument replaces it instead
	}
	if err == nil {
		var id string
		_ = planned["id"].As(&id)
		var body map[string]any
		if body, err = r.body(planned, true); err == nil {
			item := r.url(r.spec.Item, planned, id)
			if _, err = r.client.call(ctx, r.spec.Update, item, body); err == nil {
				var now map[string]any
				if now, err = r.client.waitReady(ctx, item); err == nil {
					resp.State.Raw = r.state(planned, now, false)
				}
			}
		}
	}
	if err != nil {
		resp.Diagnostics.AddError("Changing "+r.spec.Name+" failed", err.Error())
	}
}

func (r *genericResource) Delete(ctx context.Context, req resource.DeleteRequest, resp *resource.DeleteResponse) {
	prior, err := fields(req.State.Raw)
	if err == nil {
		var id string
		_ = prior["id"].As(&id)
		item := r.url(r.spec.Item, prior, id)
		if _, err = r.client.call(ctx, http.MethodDelete, item, nil); errors.Is(err, errNotFound) {
			return
		}
		if err == nil {
			err = r.client.waitGone(ctx, item)
		}
	}
	if err != nil {
		resp.Diagnostics.AddError("Deleting "+r.spec.Name+" failed", err.Error())
	}
}

// ImportState takes the ID, or for a resource inside another the parents' IDs first: `<vpc id>/<subnet id>`.
func (r *genericResource) ImportState(ctx context.Context, req resource.ImportStateRequest, resp *resource.ImportStateResponse) {
	parts := strings.Split(req.ID, "/")
	if len(parts) != len(r.spec.Parents)+1 {
		names := []string{}
		for _, p := range r.spec.Parents {
			names = append(names, p.Attr)
		}
		resp.Diagnostics.AddError("Wrong import ID", fmt.Sprintf("Import %s by %s.", r.spec.Name, strings.Join(append(names, "id"), "/")))
		return
	}
	for i, p := range r.spec.Parents {
		resp.Diagnostics.Append(resp.State.SetAttribute(ctx, path.Root(p.Attr), parts[i])...)
	}
	resp.Diagnostics.Append(resp.State.SetAttribute(ctx, path.Root("id"), parts[len(parts)-1])...)
}
