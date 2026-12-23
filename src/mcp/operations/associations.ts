import { getPortalCourses, getPortalHome } from "@/features/association-portal/portal.functions"

import { read } from "../operation"

export const associationsOperations = [
  read("associations.courses.list", getPortalCourses, {
    guard: "associationSelfMiddleware",
    description:
      "Politecnico's degree courses and campuses an association profile may name (polimi_courses): { courses: [{ code, name, level, school, regulation, campuses, active }], campuses }. A degree under two regulations has two codes with the same name, level and school: prefer regulation 96/23, as 270 is being phased out. Courses no longer offered (active: false) appear only when a profile the account can see lists them.",
  }),
  read("associations.home.get", getPortalHome, {
    guard: "associationSelfMiddleware",
    description:
      'What needs the account\'s attention in the association portal ("Da fare"), computed by the backend from current state: { items: [{ kind, associationId, associationName, targetId, urgency: action | todo | info, at }], counters }. Items cover only the associations the account represents or its own requests; counters (submitted profiles, registrations, access requests, events, and later promotions and handovers) only for approvers, each only with the permission that reviews it, otherwise null.',
  }),
]
