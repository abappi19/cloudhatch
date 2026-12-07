# A small web server in its own network: a key pair, a VPC with a subnet and a security group, an instance
# with a data volume, and an elastic IP. Set CLOUDHATCH_ENDPOINT, CLOUDHATCH_PROJECT and CLOUDHATCH_TOKEN
# (an API token, or a service account's token), then `tofu init && tofu apply`.

terraform {
  required_providers {
    cloudhatch = { source = "abappi19/cloudhatch" }
  }
}

provider "cloudhatch" {}

resource "cloudhatch_key_pair" "deploy" {
  name = "deploy"
}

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
  vpc_id = cloudhatch_vpc.main.id
  name   = "web"
  ingress = [
    { protocol = "tcp", ports = "80", cidr_block = "0.0.0.0/0" },
    { protocol = "tcp", ports = "22", cidr_block = "10.0.0.0/8" },
  ]
}

resource "cloudhatch_instance" "web" {
  name               = "web-1"
  instance_type      = "t2.small"
  image_id           = "debian-12"
  key_pair_id        = cloudhatch_key_pair.deploy.id
  subnet_id          = cloudhatch_subnet.web.id
  security_group_ids = [cloudhatch_security_group.web.id]
  user_data          = file("${path.module}/cloud-init.yaml")
}

resource "cloudhatch_volume" "data" {
  name     = "data"
  size_gib = 20
}

resource "cloudhatch_elastic_ip" "web" {
  address = "203.0.113.10"
}

output "private_ip" {
  value = cloudhatch_instance.web.private_ip
}
