package provider

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"os/exec"
	"testing"

	"github.com/abappi19/cloudhatch/providers/terraform/internal/spec"
	"github.com/hashicorp/terraform-plugin-framework/providerserver"
	"github.com/hashicorp/terraform-plugin-go/tfprotov6"
)

var factories = map[string]func() (tfprotov6.ProviderServer, error){
	"cloudhatch": providerserver.NewProtocol6WithError(New("test")()),
}

// With TF_ACC set, the acceptance tests run against the real API: testdata/stack.ts starts `cloudhatch
// serve` with a fake Incus and says where it is and how to sign in.
func TestMain(m *testing.M) {
	if os.Getenv("TF_ACC") == "" {
		os.Exit(m.Run())
	}
	cmd := exec.Command("bun", "stack.ts")
	cmd.Dir = "../../testdata"
	cmd.Stderr = os.Stderr
	stdin, _ := cmd.StdinPipe()
	stdout, _ := cmd.StdoutPipe()
	if err := cmd.Start(); err != nil {
		fmt.Fprintln(os.Stderr, "starting the test stack:", err)
		os.Exit(1)
	}
	var stack struct{ Endpoint, Token, Project string }
	line, err := bufio.NewReader(stdout).ReadBytes('\n')
	if err == nil {
		err = json.Unmarshal(line, &stack)
	}
	code := 1
	if err != nil {
		fmt.Fprintln(os.Stderr, "the test stack didn't start:", err)
	} else {
		os.Setenv("CLOUDHATCH_ENDPOINT", stack.Endpoint)
		os.Setenv("CLOUDHATCH_TOKEN", stack.Token)
		os.Setenv("CLOUDHATCH_PROJECT", stack.Project)
		code = m.Run()
	}
	stdin.Close()
	_, _ = io.Copy(io.Discard, stdout)
	_ = cmd.Wait()
	os.Exit(code)
}

func TestSchemasAreValid(t *testing.T) {
	server, _ := factories["cloudhatch"]()
	res, err := server.GetProviderSchema(context.Background(), &tfprotov6.GetProviderSchemaRequest{})
	if err != nil {
		t.Fatal(err)
	}
	for _, d := range res.Diagnostics {
		t.Errorf("%s: %s", d.Summary, d.Detail)
	}
	if len(res.ResourceSchemas) != len(resources) || len(res.DataSourceSchemas) != len(resources) {
		t.Fatalf("%d resources and %d data sources, want %d each", len(res.ResourceSchemas), len(res.DataSourceSchemas), len(resources))
	}
}

func TestJSONRoundTrip(t *testing.T) {
	typ := spec.Type{Kind: spec.Object, Attrs: []spec.Attr{
		{Name: "size_gib", JSON: "sizeGib", Type: spec.Type{Kind: spec.Int}},
		{Name: "tags", JSON: "tags", Type: spec.Type{Kind: spec.Map, Elem: &spec.Type{Kind: spec.String}}},
		{Name: "rules", JSON: "rules", Type: spec.Type{Kind: spec.List, Elem: &spec.Type{Kind: spec.Object, Attrs: []spec.Attr{{Name: "cidr_block", JSON: "cidrBlock", Type: spec.Type{Kind: spec.String}}}}}},
		{Name: "nat", JSON: "nat", Type: spec.Type{Kind: spec.Bool}},
	}}
	in := map[string]any{"sizeGib": float64(10), "tags": map[string]any{"a": "b"}, "rules": []any{map[string]any{"cidrBlock": "10.0.0.0/8"}}, "nat": true}
	out, ok, err := toJSON(fromJSON(in, typ), typ)
	if err != nil || !ok {
		t.Fatal(err)
	}
	got, _ := json.Marshal(out)
	if want := `{"nat":true,"rules":[{"cidrBlock":"10.0.0.0/8"}],"sizeGib":10,"tags":{"a":"b"}}`; string(got) != want {
		t.Fatalf("got %s, want %s", got, want)
	}
	// TypeBox sends some integers as strings: they still read as numbers.
	if v := fromJSON("42", spec.Type{Kind: spec.Int}); v.IsNull() {
		t.Fatal("a numeric string should read as a number")
	}
}
