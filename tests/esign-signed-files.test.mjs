import assert from "node:assert/strict"
import test from "node:test"

import {
  byCompletion,
  driveOptions,
  inPeriod,
  isInDrive,
  parsePeriod,
  savedPath,
  savedState,
  searchText,
} from "../src/features/esign/signed-files.ts"

const output = { driveId: "seg", folderId: "f1", folderPath: "Verbali/2026", fileName: "Verbale CD.pdf" }
const item = { id: "item-1", name: "Verbale CD 1.pdf", webUrl: "https://contoso.sharepoint.com/x" }

function file(over = {}) {
  return {
    id: "r1",
    title: "Verbale CD 10/10",
    output,
    outputDriveLabel: "OneDrive · Segreteria",
    delivery: { status: "delivered", driveItem: item, emailedTo: [], error: null, attemptedAt: null },
    completedAt: "2026-11-20T10:00:00Z",
    signers: [{ id: "s1", name: "Mario Rossi" }],
    createdByName: "Luca Verdi",
    ...over,
  }
}

test("says where each signed PDF went", () => {
  assert.equal(savedState(file()).label, "Saved")
  assert.equal(savedState(file({ output: null })).label, "Dashboard only")
  assert.equal(savedState(file({ delivery: null })).label, "Saving…")
  assert.equal(
    savedState(file({ delivery: { ...file().delivery, fileDeleted: { at: "2026-11-21", by: "x" } } })).label,
    "Deleted"
  )
  assert.equal(savedState(file({ delivery: { ...file().delivery, status: "failed" } })).label, "Email failed")
  assert.equal(
    savedState(file({ delivery: { ...file().delivery, status: "failed", driveItem: null } })).label,
    "Not saved"
  )
})

test("names the saved file as the drive named it, under its folder", () => {
  assert.equal(savedPath(file()), "Verbali/2026/Verbale CD 1.pdf")
  assert.equal(savedPath(file({ delivery: null })), "Verbali/2026/Verbale CD.pdf")
  assert.equal(savedPath(file({ output: { ...output, folderPath: "" } })), "Verbale CD 1.pdf")
  assert.equal(savedPath(file({ output: null })), null)
})

test("offers drive actions only for a copy still in the drive", () => {
  assert.equal(isInDrive(file()), true)
  assert.equal(isInDrive(file({ delivery: { ...file().delivery, fileDeleted: { at: "x", by: "y" } } })), false)
  assert.equal(isInDrive(file({ delivery: null })), false)
})

test("filters by when everyone signed", () => {
  const now = new Date("2026-12-05T12:00:00Z")
  assert.equal(inPeriod(file(), "30d", now), true)
  assert.equal(inPeriod(file({ completedAt: "2026-10-01T10:00:00Z" }), "30d", now), false)
  assert.equal(inPeriod(file({ completedAt: "2026-10-01T10:00:00Z" }), "year", now), true)
  assert.equal(inPeriod(file({ completedAt: "2025-12-01T10:00:00Z" }), "year", now), false)
  assert.equal(inPeriod(file({ completedAt: null }), "all", now), true)
  assert.equal(parsePeriod("30d"), "30d")
  assert.equal(parsePeriod("forever"), undefined)
})

test("searches title, path, drive and people, newest first, and counts files per drive", () => {
  assert.ok(searchText(file()).includes("verbali/2026"))
  assert.ok(searchText(file()).includes("segreteria"))
  assert.ok(searchText(file()).includes("mario rossi"))
  const older = file({ id: "r0", completedAt: "2026-01-01T00:00:00Z" })
  const archive = file({ id: "r2", output: { ...output, driveId: "arc" }, outputDriveLabel: "Archivio" })
  assert.deepEqual(
    [older, file()].sort(byCompletion).map((f) => f.id),
    ["r1", "r0"]
  )
  assert.deepEqual(driveOptions([file(), older, archive, file({ id: "r3", output: null })]), [
    { value: "seg", label: "OneDrive · Segreteria", count: 2 },
    { value: "arc", label: "Archivio", count: 1 },
  ])
})
