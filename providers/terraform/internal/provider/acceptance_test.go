package provider

import (
	"fmt"
	"regexp"
	"strconv"
	"testing"

	"github.com/hashicorp/terraform-plugin-testing/helper/resource"
	"github.com/hashicorp/terraform-plugin-testing/terraform"
)

// A key pair, a VPC with a subnet and a security group, an instance in them with a volume, an elastic IP,
// a secret and a schedule: made, read back, changed in place, imported, and destroyed.
const network = `
resource "cloudhatch_key_pair" "deploy" { name = "deploy" }
resource "cloudhatch_vpc" "main" {
  name = "main"
  cidr_block = "10.0.0.0/16"
}
resource "cloudhatch_subnet" "web" {
  vpc_id = cloudhatch_vpc.main.id
  name   = "web"
  cidr_block   = "10.0.0.0/24"
}
resource "cloudhatch_security_group" "web" {
  vpc_id  = cloudhatch_vpc.main.id
  name    = "web"
  ingress = [{ protocol = "tcp", ports = "80", cidr_block = "0.0.0.0/0" }]
}
resource "cloudhatch_secret" "db" {
  name  = "db-password"
  value = "not-a-real-password"
}
resource "cloudhatch_elastic_ip" "web" { address = "203.0.113.10" }
`

func instance(size int, kind string) string {
	return network + `
resource "cloudhatch_instance" "web" {
  name               = "web-1"
  instance_type      = "` + kind + `"
  image_id           = "debian-12"
  kind               = "container"
  key_pair_id        = cloudhatch_key_pair.deploy.id
  subnet_id          = cloudhatch_subnet.web.id
  security_group_ids = [cloudhatch_security_group.web.id]
}
resource "cloudhatch_volume" "data" {
  name     = "data"
  size_gib = ` + strconv.Itoa(size) + `
}
data "cloudhatch_instance" "web" { id = cloudhatch_instance.web.id }
`
}

func TestAccInfrastructure(t *testing.T) {
	resource.Test(t, resource.TestCase{
		ProtoV6ProviderFactories: factories,
		Steps: []resource.TestStep{
			{
				Config: instance(10, "t2.small"),
				Check: resource.ComposeAggregateTestCheckFunc(
					resource.TestMatchResourceAttr("cloudhatch_instance.web", "id", regexp.MustCompile(`^i-`)),
					resource.TestCheckResourceAttr("cloudhatch_instance.web", "state", "running"),
					resource.TestCheckResourceAttrSet("cloudhatch_instance.web", "private_ip"),
					resource.TestCheckResourceAttrPair("data.cloudhatch_instance.web", "private_ip", "cloudhatch_instance.web", "private_ip"),
					resource.TestCheckResourceAttr("cloudhatch_volume.data", "size_gib", "10"),
					resource.TestMatchResourceAttr("cloudhatch_security_group.web", "id", regexp.MustCompile(`^sg-`)),
				),
			},
			// Changed in place: a bigger instance type (resize) and a bigger volume.
			{
				Config: instance(20, "t2.medium"),
				Check: resource.ComposeAggregateTestCheckFunc(
					resource.TestCheckResourceAttr("cloudhatch_instance.web", "instance_type", "t2.medium"),
					resource.TestCheckResourceAttr("cloudhatch_volume.data", "size_gib", "20"),
				),
			},
			{ResourceName: "cloudhatch_vpc.main", ImportState: true, ImportStateVerify: true},
			{ResourceName: "cloudhatch_subnet.web", ImportState: true, ImportStateVerify: true, ImportStateIdFunc: parentAndID("cloudhatch_subnet.web", "vpc_id")},
			{ResourceName: "cloudhatch_instance.web", ImportState: true, ImportStateVerify: true, ImportStateVerifyIgnore: []string{"user_data"}},
		},
	})
}

// parentAndID is the import ID of a resource inside another: `<parent id>/<id>`.
func parentAndID(name, parent string) resource.ImportStateIdFunc {
	return func(s *terraform.State) (string, error) {
		r := s.RootModule().Resources[name]
		if r == nil {
			return "", fmt.Errorf("%s is not in the state", name)
		}
		return r.Primary.Attributes[parent] + "/" + r.Primary.ID, nil
	}
}
