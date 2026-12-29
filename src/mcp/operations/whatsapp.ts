import {
  createWhatsappGroup,
  deleteWhatsappGroup,
  editWhatsappGroup,
  editWhatsappGroupInput,
  getWhatsappGroup,
  getWhatsappGroups,
  setWhatsappGroupVisibility,
  whatsappGroupIdInput,
  whatsappGroupInput,
  whatsappGroupVisibilityInput,
} from "@/features/whatsapp/groups.functions"

import { destructive, read, write } from "../operation"

export const whatsappOperations = [
  read("whatsapp.groups.list", getWhatsappGroups, {
    guard: "adminMiddleware",
    description:
      "List the WhatsApp groups, hidden ones included. joinUrl is the short link to share, null while there is none (labels.shortLinks.status); link is the private invite link, never to be shared publicly.",
  }),
  read("whatsapp.groups.get", getWhatsappGroup, {
    guard: "adminMiddleware",
    input: whatsappGroupIdInput,
    description:
      "One WhatsApp group by id, null if there is none. After a new invite link is saved, its joinUrl is null for a moment.",
  }),
  write("whatsapp.groups.create", createWhatsappGroup, {
    guard: "whatsappGroupsWriteMiddleware",
    input: whatsappGroupInput,
    description: "Add a WhatsApp group with its chat.whatsapp.com invite link.",
  }),
  write("whatsapp.groups.edit", editWhatsappGroup, {
    guard: "whatsappGroupsWriteMiddleware",
    input: editWhatsappGroupInput,
    description:
      "Edit one WhatsApp group's title and invite link. For its visibility use whatsapp.groups.setVisibility.",
  }),
  write("whatsapp.groups.setVisibility", setWhatsappGroupVisibility, {
    guard: "whatsappGroupsWriteMiddleware",
    input: whatsappGroupVisibilityInput,
    description: "Hide one WhatsApp group from the website, or show it again.",
  }),
  destructive("whatsapp.groups.delete", deleteWhatsappGroup, {
    guard: "whatsappGroupsWriteMiddleware",
    input: whatsappGroupIdInput,
    description: "Delete one WhatsApp group.",
  }),
]
