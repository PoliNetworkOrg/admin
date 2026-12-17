import { getPortalCourses } from "@/features/association-portal/portal.functions"

import { read } from "../operation"

export const associationsOperations = [
  read("associations.courses.list", getPortalCourses, {
    guard: "associationSelfMiddleware",
    description:
      "Politecnico's degree courses and campuses an association profile may name (polimi_courses): { courses: [{ code, name, level, school, campuses, active }], campuses }. Courses no longer offered (active: false) appear only when a profile the account can see lists them.",
  }),
]
