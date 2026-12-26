import assert from "node:assert/strict"
import test from "node:test"

import { boxProblem, dropOnPage, placesProblem, readingOrder } from "../src/features/esign/placement.ts"
import { freePlaceOn } from "../src/features/esign/places.ts"

const A4 = { width: 595, height: 842 }
const box = (over = {}) => ({ page: 0, x: 0.1, y: 0.1, width: 0.3, height: 0.08, ...over })

void test("a box on a page, big enough and inside it, has no problem", () => {
  assert.equal(boxProblem(box(), 2), null)
  // Fractions come back from the backend rounded to 5 decimals.
  assert.equal(boxProblem(box({ x: 0.7, width: 0.300004 }), 2), null)
})

void test("the backend's rules: on a page of the document, at least 3% a side, wholly inside its page", () => {
  assert.equal(boxProblem(box({ page: 2 }), 2), "It isn't on a page.")
  assert.equal(boxProblem(box({ page: -1 }), 2), "It isn't on a page.")
  assert.equal(boxProblem(box({ page: 0.5 }), 2), "It isn't on a page.")
  assert.equal(boxProblem(box({ x: Number.NaN }), 2), "It isn't on a page.")
  assert.equal(boxProblem(box({ width: 0.02 }), 2), "It's too small.")
  assert.equal(boxProblem(box({ height: 1.2, y: 0 }), 2), "It's larger than its page.")
  assert.equal(boxProblem(box({ x: 0.8 }), 2), "It sticks out of its page.")
  assert.equal(boxProblem(box({ y: -0.01 }), 2), "It sticks out of its page.")
})

void test("a signer's places: 1 to 20, one a full signature, each box fine", () => {
  const signature = { ...box(), kind: "signature" }
  const mark = { ...box({ page: 1 }), kind: "mark" }
  assert.equal(placesProblem([signature, mark], 2), null)
  assert.equal(placesProblem([], 2), "Needs a box to sign in.")
  assert.equal(placesProblem([mark], 2), "Needs one full signature.")
  assert.equal(
    placesProblem(
      Array.from({ length: 21 }, () => signature),
      2
    ),
    "At most 20 boxes."
  )
  assert.equal(placesProblem([signature, { ...mark, page: 5 }], 2), "The box on page 6: it isn't on a page.")
})

void test("a box dropped on a page stays inside it, at least 3% a side", () => {
  assert.deepEqual(dropOnPage(1, 0.9, -0.2, 0.3, 0.1), { page: 1, x: 0.7, y: 0, width: 0.3, height: 0.1 })
  assert.deepEqual(dropOnPage(0, 0.2, 0.2, 0.01, 2), { page: 0, x: 0.2, y: 0, width: 0.03, height: 1 })
  assert.equal(boxProblem(dropOnPage(3, -1, 5, 0.4, 0.2), 4), null)
})

void test("boxes in reading order: page, then top to bottom, then left to right", () => {
  const order = readingOrder([
    { id: "c", ...box({ page: 1, y: 0.1 }) },
    { id: "b", ...box({ page: 0, y: 0.5, x: 0.5 }) },
    { id: "a", ...box({ page: 0, y: 0.5, x: 0.1 }) },
    { id: "0", ...box({ page: 0, y: 0.2 }) },
  ])
  assert.deepEqual(
    order.map((p) => p.id),
    ["0", "a", "b", "c"]
  )
})

void test("a spot added on the page in view lands there, on screen, clear of text and other boxes", () => {
  const pages = [A4, A4, A4]
  // A block of text across the top half of page 2.
  const anchors = Array.from({ length: 20 }, (_, line) => ({
    page: 1,
    text: "Riga di testo del verbale, con un contenuto qualsiasi per riempire lo spazio.",
    x: 0.1,
    y: 0.08 + line * 0.02,
    width: 0.8,
    height: 0.012,
  }))
  const taken = [{ page: 1, x: 0.35, y: 0.6, width: 0.32, height: 0.074 }]
  const view = { top: 0.4, bottom: 0.9 }
  const placed = freePlaceOn(anchors, pages, 1, taken, view)
  assert.equal(placed.page, 1)
  assert.equal(boxProblem(placed, pages.length), null)
  assert.ok(placed.y >= view.top && placed.y + placed.height <= view.bottom, "on screen")
  assert.ok(placed.y > 0.08 + 20 * 0.02, "below the text")
  const clear = (a, b) => a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y
  assert.ok(clear(placed, taken[0]), "clear of the other box")
  // The usual size, in points.
  assert.ok(Math.abs(placed.width * A4.width - 190) < 1e-6 && Math.abs(placed.height * A4.height - 62) < 1e-6)
})

void test("a spot added on a full page still lands on that page, inside it", () => {
  const anchors = Array.from({ length: 60 }, (_, line) => ({
    page: 0,
    text: "Testo che riempie tutta la pagina da cima a fondo, senza spazio libero per firmare.",
    x: 0.02,
    y: line / 60,
    width: 0.96,
    height: 0.012,
  }))
  const placed = freePlaceOn(anchors, [A4], 0, [], { top: 0.2, bottom: 0.5 })
  assert.equal(placed.page, 0)
  assert.equal(boxProblem(placed, 1), null)
  assert.ok(placed.y >= 0.2 && placed.y + placed.height <= 0.5)
})
