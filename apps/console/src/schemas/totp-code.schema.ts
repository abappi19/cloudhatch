import { z } from 'zod'

export const totpCodeSchema = z.object({ code: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code from the app.') })

export type TotpCodeValues = z.infer<typeof totpCodeSchema>
