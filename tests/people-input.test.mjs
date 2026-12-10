import assert from "node:assert/strict"
import test from "node:test"

import {
  linkAccountInputSchema,
  newPersonInputSchema,
  personInputSchema,
  UNLINK_REASON,
  unlinkAccountInputSchema,
  updatePersonInputSchema,
} from "../src/features/people/people.validation.ts"
import { TEAMS } from "../src/features/people/types.ts"

void test("People IDs, reasons and emails have bounded inputs", () => {
  assert.equal(
    linkAccountInputSchema.safeParse({ personId: "P-0001", accountId: "x".repeat(129), reason: "Test" }).success,
    false
  )
  assert.equal(
    personInputSchema.pick({ contactEmail: true }).safeParse({ contactEmail: `${"a".repeat(250)}@example.org` })
      .success,
    false
  )
  // Auth takes a 500-character reason, and the backend prefixes it.
  const reason = "x".repeat(500 - UNLINK_REASON.length)
  assert.equal(unlinkAccountInputSchema.safeParse({ personId: "P-0001", reason }).success, true)
  assert.equal(unlinkAccountInputSchema.safeParse({ personId: "P-0001", reason: `${reason}x` }).success, false)
})

void test("a person needs only a name; contacts may be empty", () => {
  const empty = { contactEmail: "", phone: "" }
  assert.deepEqual(personInputSchema.parse({ firstName: " Giulia ", lastName: "Rossi", ...empty }), {
    firstName: "Giulia",
    lastName: "Rossi",
    ...empty,
  })
  assert.equal(personInputSchema.safeParse({ firstName: "", lastName: "Rossi", ...empty }).success, false)
})

void test("Add person's roles: a Capo Admin is an admin too, and each team appears once", () => {
  const person = { firstName: "Giulia", lastName: "Rossi", contactEmail: "", phone: "" }
  const valid = { ...person, admin: true, capoScope: "Informatica", teams: [{ team: "it", role: "member" }] }
  assert.equal(newPersonInputSchema.safeParse(valid).success, true)
  assert.equal(newPersonInputSchema.safeParse({ ...valid, admin: false }).success, false)
  assert.equal(
    newPersonInputSchema.safeParse({
      ...valid,
      teams: [
        { team: "it", role: "member" },
        { team: "it", role: "lead" },
      ],
    }).success,
    false
  )
  // Only the predetermined kinds: no other role can be named.
  assert.equal(newPersonInputSchema.safeParse({ ...valid, teams: [{ team: "board", role: "member" }] }).success, false)
  assert.equal(newPersonInputSchema.safeParse({ ...valid, teams: [{ team: "it", role: "owner" }] }).success, false)
})

void test("Telegram can't be typed: it comes only from the account linked in PoliNetwork Auth", () => {
  const input = { firstName: "Giulia", lastName: "Rossi", contactEmail: "", phone: "", telegramUsername: "@giulia_r" }
  assert.equal("telegramUsername" in personInputSchema.parse(input), false)
  assert.equal("telegramUsername" in updatePersonInputSchema.parse({ ...input, id: "P-0001" }), false)
})

void test("the Design team is called Design & Marketing", () => {
  assert.equal(TEAMS.design.name, "Design & Marketing")
})
