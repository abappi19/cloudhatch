import { z } from 'zod'

// The body of POST /v1/projects/:project/instances, minus `kind` (always a VM from the wizard). An
// empty choice is left out of the call, so the API uses its default.
export const launchSchema = z.object({
  name: z
    .string()
    .trim()
    .regex(/^[a-z0-9][a-z0-9-]{0,62}$/, 'Use lowercase letters, digits and -, up to 63 characters.'),
  imageId: z.string().min(1, 'Pick an image.'),
  instanceType: z.string().min(1, 'Pick an instance type.'),
  keyPairId: z.string(),
  // The VPC only narrows the subnets; the API takes the subnet.
  vpc: z.string(),
  subnetId: z.string(),
  // Firewalls for its network interface, from the subnet's VPC.
  securityGroupIds: z.array(z.string()),
  userData: z.string().max(16384, 'User data is limited to 16 KB.'),
})

export type LaunchValues = z.infer<typeof launchSchema>
