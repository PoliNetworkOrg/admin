import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"

import { createMemoryHistory, createRootRoute, createRoute, createRouter } from "./client-router.mjs"

const ROUTES = ["people/$personId", "people/soci/$number", "azure/members/$memberId"]

void test("a person is read again whenever their page is opened, not when its tab changes", async () => {
  // The three routes keep the router's own rule, which the second half checks: `cause === "stay"` also covers going
  // from one person to another and back, so an override on it would show the first one as they were.
  for (const route of ROUTES) {
    const source = await readFile(new URL(`../src/routes/dashboard/${route}.tsx`, import.meta.url), "utf8")
    assert.doesNotMatch(source, /shouldReload|staleTime|loaderDeps/, route)
  }

  const reads = []
  const root = createRootRoute()
  const person = createRoute({
    getParentRoute: () => root,
    path: "/people/$personId",
    validateSearch: (search) => ({ tab: search.tab }),
    loader: ({ params }) => reads.push(params.personId),
  })
  const router = createRouter({
    routeTree: root.addChildren([person]),
    history: createMemoryHistory({ initialEntries: ["/people/a"] }),
    isServer: false,
  })
  const open = async (personId, tab) => {
    await router.navigate({ to: "/people/$personId", params: { personId }, search: { tab } })
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
  // As React's provider does in the browser.
  router.history.subscribe(router.load)
  await router.load()
  await open("a", "accounts")
  await open("a", "history")
  assert.deepEqual(reads, ["a"], "a tab is only an address")
  await open("b")
  await open("a")
  assert.deepEqual(reads, ["a", "b", "a"])
  await router.invalidate({ sync: true })
  assert.equal(reads.at(-1), "a")
  assert.ok(reads.length > 3, "a change reloads the page")
})
