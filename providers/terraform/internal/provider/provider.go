// Package provider is the cloudhatch Terraform/OpenTofu provider. Its resources and data sources are
// generated from the API's OpenAPI spec (resources_gen.go) and served by one generic implementation.
package provider

import (
	"context"
	"net/http"
	"os"
	"time"

	"github.com/hashicorp/terraform-plugin-framework/datasource"
	"github.com/hashicorp/terraform-plugin-framework/provider"
	"github.com/hashicorp/terraform-plugin-framework/provider/schema"
	"github.com/hashicorp/terraform-plugin-framework/resource"
	"github.com/hashicorp/terraform-plugin-framework/types"
)

type cloudhatchProvider struct{ version string }

// New makes the provider, for providerserver.
func New(version string) func() provider.Provider {
	return func() provider.Provider { return &cloudhatchProvider{version: version} }
}

type config struct {
	Endpoint        types.String `tfsdk:"endpoint"`
	Project         types.String `tfsdk:"project"`
	Token           types.String `tfsdk:"token"`
	AccessKeyID     types.String `tfsdk:"access_key_id"`
	SecretAccessKey types.String `tfsdk:"secret_access_key"`
	WaitTimeout     types.String `tfsdk:"wait_timeout"`
}

func (p *cloudhatchProvider) Metadata(_ context.Context, _ provider.MetadataRequest, resp *provider.MetadataResponse) {
	resp.TypeName = "cloudhatch"
	resp.Version = p.version
}

func (p *cloudhatchProvider) Schema(_ context.Context, _ provider.SchemaRequest, resp *provider.SchemaResponse) {
	resp.Schema = schema.Schema{
		Description: "Manages resources in one cloudhatch project.",
		Attributes: map[string]schema.Attribute{
			"endpoint":          schema.StringAttribute{Optional: true, Description: "The API's URL, such as https://cloud.example.com. Or CLOUDHATCH_ENDPOINT."},
			"project":           schema.StringAttribute{Optional: true, Description: "The project ID resources are made in. Or CLOUDHATCH_PROJECT."},
			"token":             schema.StringAttribute{Optional: true, Sensitive: true, Description: "An API token or a service account's token. Or CLOUDHATCH_TOKEN."},
			"access_key_id":     schema.StringAttribute{Optional: true, Description: "An access key, instead of a token. Or CLOUDHATCH_ACCESS_KEY_ID."},
			"secret_access_key": schema.StringAttribute{Optional: true, Sensitive: true, Description: "The access key's secret. Or CLOUDHATCH_SECRET_ACCESS_KEY."},
			"wait_timeout":      schema.StringAttribute{Optional: true, Description: "How long to wait for a resource to be ready or gone, such as 20m (the default)."},
		},
	}
}

func setting(v types.String, env string) string {
	if !v.IsNull() && !v.IsUnknown() && v.ValueString() != "" {
		return v.ValueString()
	}
	return os.Getenv(env)
}

func (p *cloudhatchProvider) Configure(ctx context.Context, req provider.ConfigureRequest, resp *provider.ConfigureResponse) {
	var cfg config
	resp.Diagnostics.Append(req.Config.Get(ctx, &cfg)...)
	if resp.Diagnostics.HasError() {
		return
	}
	c := &client{
		endpoint: setting(cfg.Endpoint, "CLOUDHATCH_ENDPOINT"),
		project:  setting(cfg.Project, "CLOUDHATCH_PROJECT"),
		token:    setting(cfg.Token, "CLOUDHATCH_TOKEN"),
		keyID:    setting(cfg.AccessKeyID, "CLOUDHATCH_ACCESS_KEY_ID"),
		secret:   setting(cfg.SecretAccessKey, "CLOUDHATCH_SECRET_ACCESS_KEY"),
		wait:     20 * time.Minute,
		http:     &http.Client{Timeout: time.Minute},
	}
	if w := cfg.WaitTimeout.ValueString(); w != "" {
		d, err := time.ParseDuration(w)
		if err != nil {
			resp.Diagnostics.AddError("wait_timeout is not a duration", err.Error())
			return
		}
		c.wait = d
	}
	switch {
	case c.endpoint == "":
		resp.Diagnostics.AddError("No endpoint", "Set the provider's endpoint, or CLOUDHATCH_ENDPOINT.")
	case c.project == "":
		resp.Diagnostics.AddError("No project", "Set the provider's project, or CLOUDHATCH_PROJECT.")
	case c.token == "" && (c.keyID == "" || c.secret == ""):
		resp.Diagnostics.AddError("No credentials", "Set token (CLOUDHATCH_TOKEN), or access_key_id and secret_access_key.")
	}
	resp.ResourceData, resp.DataSourceData = c, c
}

func (p *cloudhatchProvider) Resources(context.Context) []func() resource.Resource {
	var out []func() resource.Resource
	for _, r := range resources {
		out = append(out, func() resource.Resource { return &genericResource{spec: r} })
	}
	return out
}

func (p *cloudhatchProvider) DataSources(context.Context) []func() datasource.DataSource {
	var out []func() datasource.DataSource
	for _, r := range resources {
		out = append(out, func() datasource.DataSource { return &genericDataSource{spec: r} })
	}
	return out
}
