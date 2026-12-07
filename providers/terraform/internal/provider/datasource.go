package provider

import (
	"context"
	"net/http"

	"github.com/abappi19/cloudhatch/providers/terraform/internal/spec"
	"github.com/hashicorp/terraform-plugin-framework/datasource"
	ds "github.com/hashicorp/terraform-plugin-framework/datasource/schema"
	"github.com/hashicorp/terraform-plugin-go/tftypes"
)

// genericDataSource reads one existing resource of any type by its ID (and its parents' IDs).
type genericDataSource struct {
	spec   spec.Resource
	client *client
}

var _ datasource.DataSourceWithConfigure = &genericDataSource{}

func (d *genericDataSource) Metadata(_ context.Context, _ datasource.MetadataRequest, resp *datasource.MetadataResponse) {
	resp.TypeName = d.spec.Name
}

func (d *genericDataSource) Schema(_ context.Context, _ datasource.SchemaRequest, resp *datasource.SchemaResponse) {
	resp.Schema = ds.Schema{Description: "Reads an existing " + d.spec.Name + " by its ID.", Attributes: dataSourceAttrs(d.spec)}
}

func (d *genericDataSource) Configure(_ context.Context, req datasource.ConfigureRequest, _ *datasource.ConfigureResponse) {
	d.client, _ = req.ProviderData.(*client)
}

func (d *genericDataSource) Read(ctx context.Context, req datasource.ReadRequest, resp *datasource.ReadResponse) {
	r := &genericResource{spec: d.spec, client: d.client}
	given, err := fields(req.Config.Raw)
	var item map[string]any
	if err == nil {
		var id string
		_ = given["id"].As(&id)
		item, err = d.client.call(ctx, http.MethodGet, r.url(d.spec.Item, given, id), nil)
	}
	if err != nil {
		resp.Diagnostics.AddError("Reading "+d.spec.Name+" failed", err.Error())
		return
	}
	attrs := []spec.Attr{}
	values := map[string]tftypes.Value{}
	for _, a := range d.spec.Attrs {
		if a.WriteOnly {
			continue
		}
		attrs = append(attrs, a)
		if v, ok := given[a.Name]; ok && !v.IsNull() && isLookup(d.spec, a.Name) {
			values[a.Name] = v
		} else {
			values[a.Name] = fromJSON(item[a.JSON], a.Type)
		}
	}
	resp.State.Raw = tftypes.NewValue(objectType(attrs), values)
}

func isLookup(r spec.Resource, name string) bool { return name == "id" || isParent(r, name) }
