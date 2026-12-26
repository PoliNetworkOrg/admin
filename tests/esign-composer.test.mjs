import assert from "node:assert/strict"
import test from "node:test"

import {
  composerPrimary,
  declinedLine,
  invalidRecipient,
  parseRecipients,
  prefillDraft,
  queuePrimary,
  savedToText,
  signsFirst,
  fitBatch,
  sortPdfs,
  withoutDroppedSpots,
} from "../src/features/esign/composer.ts"

void test("the creator alone signs with CIE in the click that creates the request", () => {
  assert.equal(composerPrimary(["me"], "me", true, true), "sign")
  assert.equal(composerPrimary(["me"], "me", false, true), "sign")
})

void test("a creator who signs first signs and sends; anyone else's first turn only sends", () => {
  assert.equal(composerPrimary(["me", "mario"], "me", true, true), "signAndSend")
  assert.equal(composerPrimary(["mario", "me"], "me", true, true), "send")
  // Without an order everyone's turn starts at once, the creator's too.
  assert.equal(composerPrimary(["mario", "me"], "me", false, true), "signAndSend")
  assert.equal(composerPrimary(["mario", "anna"], "me", false, true), "send")
  assert.equal(composerPrimary([], "me", true, true), "send")
})

void test("an empty spot counts as the signer it will hold, in its place", () => {
  assert.equal(composerPrimary(["me", ""], "me", true, true), "signAndSend")
  assert.equal(composerPrimary(["", "me"], "me", true, true), "send")
})

void test("phones and tablets only send, even on the creator's own turn", () => {
  assert.equal(composerPrimary(["me"], "me", true, false), "send")
  assert.equal(composerPrimary(["me", "mario"], "me", true, false), "send")
  assert.equal(signsFirst(["me", "mario"], "me", true), true)
})

void test("the save summary uses the request page's words and the full path", () => {
  assert.equal(
    savedToText("OneDrive (development copy)", "Verbali/2026", "Verbale - firmato.pdf"),
    "Will be saved to OneDrive (development copy): Verbali/2026/Verbale - firmato.pdf"
  )
  assert.equal(
    savedToText("OneDrive", "", "Contratto - firmato.pdf"),
    "Will be saved to OneDrive: /Contratto - firmato.pdf"
  )
})

void test("recipients split on commas, semicolons and spaces, and the first bad one is named", () => {
  const recipients = parseRecipients(" segreteria@polinetwork.org, mario@example.com;anna@example.com  ")
  assert.deepEqual(recipients, ["segreteria@polinetwork.org", "mario@example.com", "anna@example.com"])
  assert.equal(invalidRecipient(recipients), undefined)
  assert.equal(invalidRecipient(parseRecipients("mario@example.com, foo")), "foo")
  assert.deepEqual(parseRecipients(""), [])
})

const place = { page: 0, x: 0.1, y: 0.8, width: 0.3, height: 0.07, kind: "signature" }
const signer = (position, sub, name, role, extra = {}) => ({
  position,
  sub,
  name,
  role,
  places: [{ ...place, x: 0.1 + position * 0.4 }],
  status: "pending",
  declineReason: null,
  ...extra,
})
const declined = {
  title: "Verbale Consiglio Direttivo 2026-10-10",
  status: "declined",
  ordered: true,
  // Listed out of order: the prefill follows `position`.
  signers: [
    signer(1, "mario", "Mario Rossi", "Presidente", { status: "declined", declineReason: " Wrong date. " }),
    signer(0, "me", "Anna Bianchi", null, { status: "signed" }),
  ],
  output: { driveId: "dev", folderId: "f1", folderPath: "Verbali/2026", fileName: "Verbale - firmato.pdf" },
  email: { to: ["segreteria@example.org", "mario@example.com"], message: "In allegato." },
}

void test("a request sent again copies the title, the signers in order with roles and places, and the delivery", () => {
  const draft = prefillDraft(declined, ["dev"])
  assert.equal(draft.title, "Verbale Consiglio Direttivo 2026-10-10")
  assert.equal(draft.ordered, true)
  assert.deepEqual(
    draft.rows.map((r) => [r.id, r.person.name, r.role, r.spot, r.places[0].x]),
    [
      ["person:me", "Anna Bianchi", "", null, 0.1],
      ["person:mario", "Mario Rossi", "Presidente", null, 0.5],
    ]
  )
  assert.deepEqual(draft.rows[0].places[0], { ...place, x: 0.1 })
  assert.equal(draft.saveToDrive, true)
  assert.deepEqual(draft.folder, { driveId: "dev", id: "f1", path: "Verbali/2026" })
  assert.equal(draft.fileName, "Verbale - firmato.pdf")
  assert.equal(draft.emails, "segreteria@example.org, mario@example.com")
  assert.equal(draft.message, "In allegato.")
})

void test("a request kept in the dashboard stays so, and a folder on a drive gone is asked again", () => {
  const kept = prefillDraft({ ...declined, output: null, email: null }, ["dev"])
  assert.equal(kept.saveToDrive, false)
  assert.equal(kept.folder, null)
  assert.equal(kept.emails, "")
  assert.equal(kept.message, "")
  const driveGone = prefillDraft(declined, ["other"])
  assert.equal(driveGone.saveToDrive, true)
  assert.equal(driveGone.folder, null)
  assert.equal(driveGone.fileName, "Verbale - firmato.pdf")
  assert.equal(prefillDraft(declined, []).saveToDrive, false, "no drives configured at all")
})

void test("a declined request names who declined and why; other requests have no line", () => {
  assert.equal(declinedLine(declined), "Mario Rossi declined: “Wrong date.”")
  const noReason = declined.signers.map((s) => ({ ...s, declineReason: null }))
  assert.equal(declinedLine({ status: "declined", signers: noReason }), "Mario Rossi declined.")
  assert.equal(declinedLine({ ...declined, status: "cancelled" }), null)
})

const MB = 1024 * 1024
const file = (name, size = MB) => ({ name, size })

void test("PDFs chosen together are sorted as a folder lists them, and the others are named", () => {
  const { pdfs, skipped } = sortPdfs(
    [
      file("Verbale 10.pdf"),
      file("note.docx"),
      file("Verbale 2.PDF"),
      file("scan.pdf", 40 * MB),
      file("Verbale 1.pdf"),
    ],
    30 * MB
  )
  assert.deepEqual(
    pdfs.map((f) => f.name),
    ["Verbale 1.pdf", "Verbale 2.PDF", "Verbale 10.pdf"]
  )
  assert.equal(skipped, "Skipped note.docx: not a PDF. Skipped scan.pdf: larger than 30 MB.")
  assert.equal(sortPdfs([file("a.txt"), file("b.png")], 30 * MB).skipped, "Skipped a.txt, b.png: not PDFs.")
  assert.equal(sortPdfs([file("a.pdf"), file("b.pdf")], 30 * MB).skipped, null)
})

void test("a single file keeps the plain messages", () => {
  assert.equal(sortPdfs([file("a.docx")], 30 * MB).skipped, "Choose a PDF file.")
  assert.equal(sortPdfs([file("a.pdf", 31 * MB)], 30 * MB).skipped, "The PDF is larger than 30 MB.")
  assert.deepEqual(sortPdfs([file("a.pdf")], 30 * MB), { pdfs: [file("a.pdf")], skipped: null })
})

void test("before the last document the primary creates the request and opens the next one", () => {
  assert.deepEqual(queuePrimary("send", { more: 2, toSign: 0 }), { action: "next", label: "Send and next", signs: 0 })
  // The creator's own signature waits for the last document.
  assert.deepEqual(queuePrimary("sign", { more: 1, toSign: 3 }), {
    action: "next",
    label: "Confirm and next",
    signs: 0,
  })
  assert.equal(queuePrimary("signAndSend", { more: 1, toSign: 0 }).label, "Confirm and next")
})

void test("the last document signs the earlier requests that wait for the creator, with one PIN", () => {
  assert.deepEqual(queuePrimary("sign", { more: 0, toSign: 2 }), { action: "sign", label: "Sign 3 with CIE", signs: 3 })
  assert.deepEqual(queuePrimary("send", { more: 0, toSign: 2 }), {
    action: "sign",
    label: "Send and sign 2 with CIE",
    signs: 2,
  })
  // Nothing earlier to sign: the single document's primary.
  assert.deepEqual(queuePrimary("send", { more: 0, toSign: 0 }), { action: "send", label: "Send request", signs: 0 })
  assert.equal(queuePrimary("sign", { more: 0, toSign: 0 }).label, "Sign with CIE")
  assert.equal(queuePrimary("signAndSend", { more: 0, toSign: 0 }).label, "Sign and send")
})

void test("the next document leaves out the empty spots removed by hand, but not the filled ones", () => {
  const spot = (key) => ({ id: key, key, role: key, places: [] })
  const rows = [
    { id: "spot:p", spot: spot("presidente"), person: { sub: "paolo", name: "Paolo" }, role: "Presidente", places: [] },
    { id: "spot:s", spot: spot("segretario"), person: null, role: "Segretario", places: [] },
    { id: "spot:t", spot: spot("tesoriere"), person: null, role: "Tesoriere", places: [] },
    { id: "person:anna", spot: null, person: { sub: "anna", name: "Anna" }, role: "", places: [] },
  ]
  assert.deepEqual(
    withoutDroppedSpots(rows, new Set(["segretario", "presidente"])).map((r) => r.id),
    ["spot:p", "spot:t", "person:anna"]
  )
})

test("a batch holds at most one signature's worth of documents, naming the ones left out", () => {
  const files = ["b.pdf", "c.pdf", "d.pdf"].map((name) => ({ name }))
  assert.deepEqual(fitBatch(files, 5, 10), { kept: files, left: null })
  assert.deepEqual(fitBatch(files, 1, 10), {
    kept: [files[0]],
    left: "Only 10 documents at a time: left out c.pdf, d.pdf.",
  })
  assert.deepEqual(fitBatch(files, -2, 10).kept, [])
})
