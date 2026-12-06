package main

// def is what the OpenAPI spec doesn't say about a resource: its names, and which paths make it.
type def struct {
	name, registry, collection, item, idParam string
	parents                                   [][2]string // {attribute, path parameter}
}

// The first set of resources. Each Terraform name matches a type in the YAML stacks' registry
// (packages/resources): cloudhatch_<resource> ↔ cloudhatch::<service>::<resource>.
var defs = []def{
	{"cloudhatch_key_pair", "cloudhatch::compute::key-pair", "/key-pairs/", "/key-pairs/{id}", "id", nil},
	{"cloudhatch_instance", "cloudhatch::compute::instance", "/instances/", "/instances/{id}", "id", nil},
	{"cloudhatch_vpc", "cloudhatch::network::vpc", "/vpcs/", "/vpcs/{vpc}/", "vpc", nil},
	{"cloudhatch_subnet", "cloudhatch::network::subnet", "/vpcs/{vpc}/subnets/", "/vpcs/{vpc}/subnets/{subnet}", "subnet", [][2]string{{"vpc_id", "vpc"}}},
	{"cloudhatch_security_group", "cloudhatch::network::security-group", "/security-groups/", "/security-groups/{group}", "group", nil},
	{"cloudhatch_elastic_ip", "cloudhatch::network::elastic-ip", "/elastic-ips/", "/elastic-ips/{eip}/", "eip", nil},
	{"cloudhatch_load_balancer", "cloudhatch::network::load-balancer", "/load-balancers/", "/load-balancers/{lb}", "lb", nil},
	{"cloudhatch_target_group", "cloudhatch::network::target-group", "/target-groups/", "/target-groups/{tg}/", "tg", nil},
	{"cloudhatch_volume", "cloudhatch::storage::volume", "/volumes/", "/volumes/{volume}/", "volume", nil},
	{"cloudhatch_bucket", "cloudhatch::storage::bucket", "/buckets/", "/buckets/{bucket}/", "bucket", nil},
	{"cloudhatch_managed_service", "cloudhatch::managed::service", "/managed-services/", "/managed-services/{service}/", "service", nil},
	{"cloudhatch_dns_zone", "cloudhatch::dns::zone", "/dns-zones/", "/dns-zones/{zone}/", "zone", nil},
	{"cloudhatch_dns_record", "cloudhatch::dns::record", "/dns-zones/{zone}/records/", "/dns-zones/{zone}/records/{record}", "record", [][2]string{{"zone_id", "zone"}}},
	{"cloudhatch_secret", "cloudhatch::secrets::secret", "/secrets/", "/secrets/{secret}/", "secret", nil},
	{"cloudhatch_schedule", "cloudhatch::schedules::schedule", "/schedules/", "/schedules/{schedule}/", "schedule", nil},
}
