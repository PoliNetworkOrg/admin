import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"

import { AREA_LABEL, actionLabel, areaLabel } from "../src/features/audit-log/audit-labels.ts"

test("the association portal and its events have their own area labels", () => {
  assert.equal(AREA_LABEL.associationPortal, "Associations")
  assert.equal(AREA_LABEL.associationEvents, "Association events")
  assert.equal(areaLabel("associationPortal.create"), "Associations")
  assert.equal(areaLabel("associationEvents.move"), "Association events")
  assert.equal(actionLabel("associationEvents.move"), "Moved event with a merge")
})

test("an area the installed backend types don't list reads as its name", () => {
  assert.equal(areaLabel("newArea.doThing"), "newArea")
  assert.equal(areaLabel("tg.grants.create"), "Telegram")
})

test("every area the audit log filters by has a label", () => {
  const source = readFileSync(new URL("../src/features/audit-log/audit-log.functions.ts", import.meta.url), "utf8")
  const list = source.match(/export const AUDIT_AREAS = everyMember<[^(]*>\(\)\(\[([^\]]*)\]\)/)
  assert.ok(list, "AUDIT_AREAS not found")
  const areas = [...list[1].matchAll(/"([^"]+)"/g)].map((match) => match[1])
  assert.ok(areas.includes("associationPortal") && areas.includes("associationEvents"))
  for (const area of areas) assert.ok(Object.hasOwn(AREA_LABEL, area), `${area} has no label in AREA_LABEL`)
})

test("ending, restoring and deleting a socio's account name what they change", () => {
  assert.equal(actionLabel("soci.members.end"), "Ended membership")
  assert.equal(actionLabel("soci.members.restore"), "Restored membership")
  assert.equal(actionLabel("soci.accounts.delete"), "Deleted Microsoft 365 account")
})
