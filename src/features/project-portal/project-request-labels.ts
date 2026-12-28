import type { StatusTone } from "@/components/primitives"

import type { ProjectRequestKind, ProjectRequestStatus } from "./project-portal.types"

export const requestKindLabel = {
  claim: "Richiesta di gestione",
  creation: "Nuovo progetto",
  change: "Modifica del progetto",
} satisfies Record<ProjectRequestKind, string>

export const requestStatusLabel = {
  draft: "Bozza",
  submitted: "In attesa",
  approved: "Approvata",
  rejected: "Rifiutata",
  withdrawn: "Ritirata",
  closed: "Chiusa",
} satisfies Record<ProjectRequestStatus, string>

export const requestTone = {
  draft: "neutral",
  submitted: "brand",
  approved: "success",
  rejected: "danger",
  withdrawn: "neutral",
  closed: "neutral",
} satisfies Record<ProjectRequestStatus, StatusTone>
