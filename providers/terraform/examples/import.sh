#!/bin/sh
# Bringing resources made in the console under Terraform: import each by its ID, and a resource inside
# another (a subnet in a VPC, a record in a DNS zone) by both IDs, the parent's first.
set -eu
tofu import cloudhatch_vpc.main vpc-0123456789abcdef0
tofu import cloudhatch_subnet.web vpc-0123456789abcdef0/subnet-0123456789abcdef0
tofu import cloudhatch_dns_record.www zone-0123456789abcdef0/rec-0123456789abcdef0
