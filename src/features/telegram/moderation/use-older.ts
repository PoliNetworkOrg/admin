import { useState } from "react"

import { appToast } from "@/components/shell"

/** A page of a list: its rows, and where the older ones start. */
export type OlderPage<Row, Cursor> = { rows: Row[]; next: Cursor | null }

/**
 * The older pages appended to the newest one. `newest` is the loader's page: when it changes (another filter, a
 * reload) the list starts over from it, and an answer for the previous one is dropped.
 */
export function useOlder<Page, Row, Cursor>(
  newest: Page,
  read: (page: Page) => OlderPage<Row, Cursor>,
  load: (cursor: Cursor) => Promise<Page>
) {
  const first = read(newest)
  const [older, setOlder] = useState<OlderPage<Row, Cursor> & { after: Page }>({
    after: newest,
    rows: [],
    next: first.next,
  })
  const [loading, setLoading] = useState(false)
  if (older.after !== newest) setOlder({ after: newest, rows: [], next: first.next })

  async function loadOlder() {
    if (older.next === null) return
    setLoading(true)
    try {
      const page = read(await load(older.next))
      setOlder((current) =>
        current.after === newest ? { after: newest, rows: [...current.rows, ...page.rows], next: page.next } : current
      )
    } catch (error) {
      console.error(error)
      appToast.error("Couldn't load older entries. Try again.")
    } finally {
      setLoading(false)
    }
  }

  return { rows: [...first.rows, ...older.rows], more: older.next !== null, loading, loadOlder }
}
