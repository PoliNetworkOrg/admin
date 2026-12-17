import type { z } from "zod"

import { volunteerSchema } from "@/features/people/people.contract"

import { socioRecordSchema } from "./soci.contract"

/**
 * `soci.members.get`: a register entry and, for viewers with `people:read`, the socio's People record, `null` when none
 * is linked to their account; absent without `people:read`. The backend's `socioDetailSchema` (`src/soci/router.ts`),
 * kept apart from `soci.contract.ts` because People's contract already imports that one.
 */
export const socioDetailSchema = socioRecordSchema.extend({ person: volunteerSchema.nullable().optional() })
export type SocioDetail = z.infer<typeof socioDetailSchema>
