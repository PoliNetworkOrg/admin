import assert from "node:assert/strict"
import test from "node:test"

import { folderNameError } from "../src/features/esign/folder-name.ts"

void test("a new folder takes any name OneDrive accepts, trimmed", () => {
  assert.equal(folderNameError("Verbali 2026"), null)
  assert.equal(folderNameError("  Verbali 2026  ", ["Verbali 2025"]), null)
  assert.equal(folderNameError("v1.2 (bozza) – firmati"), null)
})

void test("a new folder needs a name OneDrive accepts", () => {
  assert.equal(folderNameError(""), "Name the folder.")
  assert.equal(folderNameError("   "), "Name the folder.")
  for (const name of ['a"b', "a*b", "a:b", "a<b", "a>b", "a?b", "a/b", "a\\b", "a|b"])
    assert.match(folderNameError(name) ?? "", /can't contain/, name)
  assert.equal(folderNameError("Firmati."), "A folder name can't end with a dot.")
  for (const name of ["CON", "nul", "com1", "LPT9", "desktop.ini", ".lock", "a_vti_b"])
    assert.equal(folderNameError(name), "OneDrive reserves this name.", name)
  assert.equal(folderNameError("x".repeat(251)), "The name is longer than 250 characters.")
  assert.equal(folderNameError("x".repeat(250)), null)
})

void test("a new folder's name differs from what is already in the folder by more than its case", () => {
  assert.equal(folderNameError("verbali", ["Verbali", "Contratti"]), 'There\'s already "verbali" here.')
  assert.equal(folderNameError("Verbali 2", ["Verbali", "Contratti"]), null)
})
