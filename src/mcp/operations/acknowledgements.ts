import {
  createAcknowledgementCredit,
  createAcknowledgementProject,
  createAcknowledgementSection,
  deleteAcknowledgementCredit,
  deleteAcknowledgementProject,
  deleteAcknowledgementSection,
  getAcknowledgementPeople,
  getAcknowledgements,
  reorderAcknowledgementCredits,
  reorderAcknowledgementProjects,
  reorderAcknowledgementSections,
  updateAcknowledgementCredit,
  updateAcknowledgementProject,
  updateAcknowledgementSection,
} from "@/features/acknowledgements/acknowledgements.functions"
import {
  acknowledgementCreditInput,
  acknowledgementIdInput,
  acknowledgementProjectInput,
  acknowledgementSectionInput,
  reorderAcknowledgementCreditsInput,
  reorderAcknowledgementProjectsInput,
  reorderAcknowledgementSectionsInput,
  updateAcknowledgementCreditInput,
  updateAcknowledgementProjectInput,
  updateAcknowledgementSectionInput,
} from "@/features/acknowledgements/acknowledgements.validation"

import { destructive, read, write } from "../operation"

/** Web › Ringraziamenti: the website's thanks page, by project. Every change is public at once. */
export const acknowledgementsOperations = [
  read("acknowledgements.page.get", getAcknowledgements, {
    guard: "adminMiddleware",
    description:
      "The Ringraziamenti page: projects in display order, each with its people listed directly under it (credits) and its sections (name, icon) with their people. Each person has a name, an optional tag and, when linked, the People record (personId) whose name is shown.",
  }),
  read("acknowledgements.people.list", getAcknowledgementPeople, {
    guard: "peopleReadMiddleware",
    description: "The People records a credited person can be linked to: id and full name, by name.",
  }),
  write("acknowledgements.projects.create", createAcknowledgementProject, {
    guard: "webContentWriteMiddleware",
    input: acknowledgementProjectInput,
    description:
      "Add a project at the end of the public Ringraziamenti page: name in Italian, nameEn its optional English version, url an optional link (a page of the site like /progetti/x, or https://…; empty for none). An empty project isn't shown.",
  }),
  write("acknowledgements.projects.update", updateAcknowledgementProject, {
    guard: "webContentWriteMiddleware",
    input: updateAcknowledgementProjectInput,
    description:
      "Rename a project, change its English name (only when sent) or its link (empty removes it); id from acknowledgements.page.get.",
  }),
  write("acknowledgements.projects.reorder", reorderAcknowledgementProjects, {
    guard: "webContentWriteMiddleware",
    input: reorderAcknowledgementProjectsInput,
    description: "Save the order of every project of the page: ids lists each project id once.",
  }),
  destructive("acknowledgements.projects.delete", deleteAcknowledgementProject, {
    guard: "webContentWriteMiddleware",
    input: acknowledgementIdInput,
    description:
      "Delete one project with its sections and people from the public Ringraziamenti page. Can't be undone.",
  }),
  write("acknowledgements.sections.create", createAcknowledgementSection, {
    guard: "webContentWriteMiddleware",
    input: acknowledgementSectionInput,
    description:
      "Add a section (Design, IT…) at the end of a project, with an icon. A project with sections is shown full width, its sections side by side.",
  }),
  write("acknowledgements.sections.update", updateAcknowledgementSection, {
    guard: "webContentWriteMiddleware",
    input: updateAcknowledgementSectionInput,
    description: "Rename a section, change its English name (only when sent) or its icon.",
  }),
  write("acknowledgements.sections.reorder", reorderAcknowledgementSections, {
    guard: "webContentWriteMiddleware",
    input: reorderAcknowledgementSectionsInput,
    description: "Save the order of a project's sections: ids lists each of its section ids once.",
  }),
  destructive("acknowledgements.sections.delete", deleteAcknowledgementSection, {
    guard: "webContentWriteMiddleware",
    input: acknowledgementIdInput,
    description: "Delete one section and every person in it from the public Ringraziamenti page. Can't be undone.",
  }),
  write("acknowledgements.credits.create", createAcknowledgementCredit, {
    guard: "webContentWriteMiddleware",
    input: acknowledgementCreditInput,
    description:
      "Add a person at the end of a section (sectionId) or directly under the project (sectionId null): a People record (personId from acknowledgements.people.list, whose name the page shows automatically) or a name typed in (personId null). tag is the optional label under the name (Main designer), tagEn its English version.",
  }),
  write("acknowledgements.credits.update", updateAcknowledgementCredit, {
    guard: "webContentWriteMiddleware",
    input: updateAcknowledgementCreditInput,
    description:
      "Edit a person. Send only the fields to change. To switch to a typed name send personId null and name. An empty tag removes it. To move a person, send the destination projectId and sectionId (null for direct credits).",
  }),
  write("acknowledgements.credits.reorder", reorderAcknowledgementCredits, {
    guard: "webContentWriteMiddleware",
    input: reorderAcknowledgementCreditsInput,
    description:
      "Save the order of one list of people: a section's (sectionId), or those directly under the project (sectionId null); ids lists each of them once.",
  }),
  destructive("acknowledgements.credits.delete", deleteAcknowledgementCredit, {
    guard: "webContentWriteMiddleware",
    input: acknowledgementIdInput,
    description: "Remove one person from a project of the public Ringraziamenti page. Can't be undone.",
  }),
]
