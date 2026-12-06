// Command terraform-provider-cloudhatch is the cloudhatch provider for Terraform and OpenTofu.
package main

import (
	"context"
	"flag"
	"log"

	"github.com/abappi19/cloudhatch/providers/terraform/internal/provider"
	"github.com/hashicorp/terraform-plugin-framework/providerserver"
)

var version = "dev" // set at release with -ldflags "-X main.version=…"

func main() {
	debug := flag.Bool("debug", false, "run with support for debuggers such as delve")
	flag.Parse()
	err := providerserver.Serve(context.Background(), provider.New(version), providerserver.ServeOpts{
		// Not published yet: the registry address waits for the provider's own repository.
		Address: "registry.terraform.io/abappi19/cloudhatch",
		Debug:   *debug,
	})
	if err != nil {
		log.Fatal(err)
	}
}
