import { deleteSocioAccount } from "@/features/soci/soci-delete.functions"
import { completeMyDetails, getMySocio, uploadMyReceipt } from "@/features/soci/soci-self.functions"
import {
  admitExistingSocio,
  admitSocio,
  confirmFee,
  endSocio,
  findSociAccount,
  markFeePaid,
  registerSocio,
  rejectFee,
  restoreSocio,
  setSocioNumber,
  updateSocio,
} from "@/features/soci/soci-write.functions"
import {
  getFeeFile,
  getFeesToReviewCount,
  getPendingDeletion,
  getPendingDeletionCount,
  getSociFees,
  getSociList,
  getSociRegister,
  getSocio,
  sociFeesInput,
} from "@/features/soci/soci.functions"
import {
  admitExistingInputSchema,
  admitInputSchema,
  completeDetailsInputSchema,
  deleteAccountInputSchema,
  endInputSchema,
  fileInputSchema,
  findAccountInputSchema,
  markPaidInputSchema,
  numberInputSchema,
  receiptInputSchema,
  registerInputSchema,
  rejectInputSchema,
  restoreInputSchema,
  reviewInputSchema,
  setNumberInputSchema,
  updateInputSchema,
} from "@/features/soci/soci.validation"

import { destructive, read, write } from "../operation"

export const sociOperations = [
  // The Libro Soci.
  read("soci.register.get", getSociRegister, {
    guard: "sociReadMiddleware",
    description:
      "The Libro Soci: every socio by member number, mismatches with the Microsoft 365 Soci group, the suggested next member number (nextNumber, null if Microsoft 365 is unreadable), and the Soci group's accounts without a record (null if unreadable).",
  }),
  read("soci.socios.list", getSociList, {
    guard: "sociReadMiddleware",
    description: "Every socio record, without the Soci group's unregistered accounts.",
  }),
  read("soci.socios.get", getSocio, {
    guard: "sociReadMiddleware",
    input: numberInputSchema,
    description:
      "One socio by member number: bookkeeping details, account, admission and end, fees. With people:read, person is the People record linked to the socio's account (ID, name, current roles; null when none), joined through their PoliNetwork APS account.",
  }),
  destructive("soci.socios.admit", admitSocio, {
    guard: "sociWriteMiddleware",
    input: admitInputSchema,
    description:
      "Admit a new socio: creates a Microsoft 365 account in Soci (licences, member number), emails its credentials to sendEmailTo, then the record. Not undoable here.",
  }),
  read("soci.accounts.find", findSociAccount, {
    guard: "sociWriteMiddleware",
    input: findAccountInputSchema,
    description:
      "Look up one PoliNetwork account by address (whole, or the part before @polinetwork.org): admissible, in_soci (use soci.socios.register), has_record (socioNumber) or not_found.",
  }),
  destructive("soci.socios.admitExisting", admitExistingSocio, {
    guard: "sociWriteMiddleware",
    input: admitExistingInputSchema,
    description:
      "Admit a socio who already has a PoliNetwork account (entraObjectId from soci.accounts.find, status admissible): adds it to the Soci group, then writes the record with the first fee paid. Number only if the account has none. No email. Not undoable here.",
  }),
  write("soci.socios.register", registerSocio, {
    guard: "sociWriteMiddleware",
    input: registerInputSchema,
    description:
      "Record a socio for an account already in Soci (entraObjectId from soci.register.get's unregistered); number only if the account has none.",
  }),
  write("soci.socios.update", updateSocio, {
    guard: "sociWriteMiddleware",
    input: updateInputSchema,
    description: "Edit a socio's bookkeeping details and admission date; empty strings mean unknown.",
  }),
  destructive("soci.socios.setNumber", setSocioNumber, {
    guard: "sociWriteMiddleware",
    input: setNumberInputSchema,
    description:
      "Change a socio's member number on the record and the Microsoft 365 account; the old one is never reused. Optionally emails the new number to notifyEmail.",
  }),

  // Ending membership, and the accounts it leaves to delete.
  destructive("soci.socios.end", endSocio, {
    guard: "sociWriteMiddleware",
    input: endInputSchema,
    description:
      "End a socio's membership now: records endedOn and endReason in the Libro Soci and removes the account from Soci, so it loses the Socio role, and puts the account in pending deletion. Only soci.socios.restore corrects a mistake.",
  }),
  destructive("soci.socios.restore", restoreSocio, {
    guard: "sociWriteMiddleware",
    input: restoreInputSchema,
    description:
      "Correct a mistaken end while the Microsoft 365 account still exists: the socio is current again and regains the Socio role; reason is required. Unpaid fees stay due.",
  }),
  read("soci.pendingDeletion.list", getPendingDeletion, {
    guard: "sociReadMiddleware",
    description: "Former soci whose Microsoft 365 account waits to be deleted.",
  }),
  read("soci.pendingDeletion.count", getPendingDeletionCount, {
    guard: "sociReadMiddleware",
    description: "How many former soci's accounts wait to be deleted.",
  }),
  destructive("soci.accounts.delete", deleteSocioAccount, {
    guard: "sociDeleteMiddleware",
    input: deleteAccountInputSchema,
    description:
      "Permanently delete one former socio's Microsoft 365 account (entraObjectId from soci.pendingDeletion.list). Cannot be undone.",
  }),

  // Fees.
  read("soci.fees.list", getSociFees, {
    guard: "sociReadMiddleware",
    input: sociFeesInput,
    description:
      "One fee year's fees (current year by default) with totals per status, and the fee years to choose from. Uploaded receipts carry their fileId.",
  }),
  read("soci.fees.toReviewCount", getFeesToReviewCount, {
    guard: "sociReadMiddleware",
    description: "How many transfer receipts wait for review in the current fee year.",
  }),
  read("soci.fees.file", getFeeFile, {
    guard: "sociReadMiddleware",
    input: fileInputSchema,
    description: "An uploaded transfer receipt (fileId from soci.fees.list) as file name, content type and base64.",
  }),
  destructive("soci.fees.confirm", confirmFee, {
    guard: "sociWriteMiddleware",
    input: reviewInputSchema,
    description:
      "Confirm a reviewed receipt (fileId from soci.fees.list): the fee is paid on its transfer date and the socio is emailed. Fails if a newer receipt arrived.",
  }),
  destructive("soci.fees.reject", rejectFee, {
    guard: "sociWriteMiddleware",
    input: rejectInputSchema,
    description:
      "Reject a reviewed receipt: the fee is Due again and the socio gets the reason by email and in My area.",
  }),
  write("soci.fees.markPaid", markFeePaid, {
    guard: "sociWriteMiddleware",
    input: markPaidInputSchema,
    description:
      "Record a fee paid outside the dashboard (transfer or other) on a date; opens the fee year for the socio if needed.",
  }),

  // The caller's own socio record (My area).
  read("soci.me.get", getMySocio, {
    guard: "peopleSelfMiddleware",
    description:
      "The caller's own socio record: details, fields they may complete, this fee year's amount, IBAN and reference, and their fees. null if not a socio.",
  }),
  write("soci.me.uploadReceipt", uploadMyReceipt, {
    guard: "peopleSelfMiddleware",
    input: receiptInputSchema,
    files: [{ field: "file", required: true, description: "The transfer receipt: PDF, JPEG or PNG, at most 10 MB." }],
    description:
      "Upload the caller's transfer receipt for this fee year with the transfer date and amount in cents, replacing one still waiting for review.",
  }),
  destructive("soci.me.completeDetails", completeMyDetails, {
    guard: "peopleSelfMiddleware",
    input: completeDetailsInputSchema,
    description:
      "Fill in the caller's own empty socio fields (see soci.me.get's missing). Once recorded, only the Direttivo can change them.",
  }),
]
