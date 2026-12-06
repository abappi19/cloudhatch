import { z } from 'zod'

export const launchSchema = z.object({
  name: z
    .string()
    .trim()
    .regex(/^[a-z0-9][a-z0-9-]{0,62}$/, 'Use lowercase letters, digits and -, up to 63 characters.'),
  image: z.string().min(1, 'Pick an image.'),
  type: z.string().min(1, 'Pick an instance type.'),
  keyPair: z.string().nullable(),
  vpc: z.string().min(1, 'Pick a VPC.'),
  subnet: z.string().min(1, 'Pick a subnet.'),
  securityGroups: z.array(z.string()).min(1, 'Pick at least one security group.'),
  diskGb: z.number({ error: 'Enter a size in GB.' }).int().min(1).max(16384),
  userData: z.string().max(16384, 'User data is limited to 16 KB.'),
})

export type LaunchValues = z.infer<typeof launchSchema>
