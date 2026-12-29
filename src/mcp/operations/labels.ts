import {
  createGroupLabel,
  createReleaseLabel,
  deleteGroupLabel,
  editGroupLabel,
  groupLabelTagInput,
  listGroupLabels,
  listGroupsForLabels,
  listGroupsWithLabels,
  renameGroupLabel,
  tagGroup,
  untagGroup,
} from "@/features/group-labels/group-labels.functions"
import {
  createGroupLabelInput,
  createReleaseLabelInput,
  editGroupLabelInput,
  groupLabelIdentifierInput,
  renameGroupLabelInput,
} from "@/features/group-labels/group-labels.validation"
import {
  getCourseExams,
  getExamCourses,
  getGroupExams,
  linkExam,
  unlinkExam,
} from "@/features/group-suggestions/exam-links.functions"
import {
  acceptSuggestions,
  getSuggestions,
  rejectSuggestions,
  runSuggestions,
} from "@/features/group-suggestions/group-suggestions.functions"
import {
  courseExamsInput,
  decisionInput,
  groupExamsInput,
  linkExamInput,
  suggestionListInput,
  unlinkExamInput,
} from "@/features/group-suggestions/group-suggestions.validation"
import { findGroupByJoinCode, getShortLinksStatus, joinCodeInput } from "@/features/groups/short-links.functions"

import { destructive, read, write } from "../operation"

export const labelsOperations = [
  read("labels.labels.list", listGroupLabels, {
    guard: "adminMiddleware",
    description:
      'Every group label: tags, categories (dotted paths under a root, e.g. "didattica.design") and publications ("release-…"), with color and description.',
  }),
  read("labels.groups.list", listGroupsWithLabels, {
    guard: "adminMiddleware",
    description: "Every Telegram and WhatsApp group with its labels resolved.",
  }),
  read("labels.groups.findByJoinCode", findGroupByJoinCode, {
    guard: "adminMiddleware",
    input: joinCodeInput,
    description:
      'The Telegram or WhatsApp group of a join code, the last part of its short link ("K7MX3P"), in either case. Null if the code names no group now.',
  }),
  read("labels.shortLinks.status", getShortLinksStatus, {
    guard: "adminMiddleware",
    description:
      "The groups' short links: whether they are on, how many the link shortener still has to take, and when it last took one. Null when it can't be read.",
  }),
  read("labels.groups.listByPlatform", listGroupsForLabels, {
    guard: "adminMiddleware",
    description: "The Telegram groups and the WhatsApp groups, as two lists, for picking a group to label.",
  }),
  write("labels.groups.tag", tagGroup, {
    guard: "labelsWriteMiddleware",
    input: groupLabelTagInput,
    description:
      'Add a label to one group (type "tg" or "wa": their ids may collide; ids from labels.groups.list). Labels decide where the public website lists the group.',
  }),
  write("labels.groups.untag", untagGroup, {
    guard: "labelsWriteMiddleware",
    input: groupLabelTagInput,
    description:
      'Remove a label from one group (type "tg" or "wa"). The public website stops listing it under that label.',
  }),
  write("labels.labels.create", createGroupLabel, {
    guard: "labelsWriteMiddleware",
    input: createGroupLabelInput,
    description:
      'Create a tag (no dots), a category root, or a category nested under an existing root, with a #rrggbb color. The "release-" prefix is reserved.',
  }),
  write("labels.publications.create", createReleaseLabel, {
    guard: "labelsWriteMiddleware",
    // The validator turns `name` into `label: "release-<name>"`, which it would refuse on the server function's own
    // parse: pass its input object, so the server function transforms it once.
    input: createReleaseLabelInput.in,
    description:
      'Create a publication label "release-<name>" from its name (without the prefix), color and description.',
  }),
  write("labels.labels.edit", editGroupLabel, {
    guard: "labelsWriteMiddleware",
    input: editGroupLabelInput,
    description: "Change one label's color and description; label names it as listed by labels.labels.list.",
  }),
  write("labels.labels.rename", renameGroupLabel, {
    guard: "labelsWriteMiddleware",
    input: renameGroupLabelInput,
    description:
      "Rename one label to newLabel, also re-pathing every label nested under it; groups keep their labels. Same category root only; publications can't be renamed.",
  }),
  destructive("labels.labels.delete", deleteGroupLabel, {
    guard: "labelsWriteMiddleware",
    input: groupLabelIdentifierInput,
    description:
      "Delete one label: it is removed from every group that uses it, and deleting a category may remove the labels nested under it too. Can't be undone.",
  }),
  read("labels.suggestions.list", getSuggestions, {
    guard: "adminMiddleware",
    input: suggestionListInput,
    description:
      'Suggestions about groups that the account may decide, pending unless status says otherwise, each with its confidence, source (matcher or llm) and reason. Kinds: "exam" (link the group to an exam; exam.courses says which courses list it, with study years, CFU, campuses and languages, which tells apart exams with the same name), "label" (give it a label), "label_course" (a label stands for a Politecnico course), "hide" (take it off the website), "no_reco" (never recommend it). Narrow with courseCode, label or group. After an accept or reject whose answer was lost, read status "accepted" or "rejected" for its group to see how each id ended.',
  }),
  write("labels.suggestions.accept", acceptSuggestions, {
    guard: "groupSuggestionsReviewMiddleware",
    input: decisionInput,
    description:
      "Apply suggestions by id: links the exam, adds the label or hides the group at once. Each id is decided on its own; the answer has one row per id, with the reason of those that failed. Accept only the ids the user named.",
  }),
  destructive("labels.suggestions.reject", rejectSuggestions, {
    guard: "groupSuggestionsReviewMiddleware",
    input: decisionInput,
    description:
      "Turn suggestions down by id, for good: they are never proposed again. The answer has one row per id, with the reason of those that failed.",
  }),
  write("labels.suggestions.run", runSuggestions, {
    guard: "labelsWriteMiddleware",
    description:
      'Look for new suggestions now instead of at the nightly run. "busy" means a search is already running. Exact exam links may be added directly ("accepted").',
  }),
  read("labels.exams.courses", getExamCourses, {
    guard: "adminMiddleware",
    description: "Politecnico's courses with their codes, for labels.exams.byCourse.",
  }),
  read("labels.exams.byCourse", getCourseExams, {
    guard: "adminMiddleware",
    input: courseExamsInput,
    description:
      "One course's exams by track, study year and group of electives, each with the groups linked to it (an exam without one has an empty list). Null when the catalogue has no study plan for the course.",
  }),
  read("labels.exams.forGroup", getGroupExams, {
    guard: "adminMiddleware",
    input: groupExamsInput,
    description: "The exams one group is linked to.",
  }),
  write("labels.exams.link", linkExam, {
    guard: "labelsWriteMiddleware",
    input: linkExamInput,
    description:
      "Link a group to an exam by its six-digit code, or change which course's edition the link is for. A pending suggestion of the same link is accepted.",
  }),
  destructive("labels.exams.unlink", unlinkExam, {
    guard: "labelsWriteMiddleware",
    input: unlinkExamInput,
    description: "Unlink a group from an exam, in every course; the matchers don't propose the link again.",
  }),
]
