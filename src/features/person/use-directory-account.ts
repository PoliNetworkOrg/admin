import { useServerFn } from "@tanstack/react-start"
import { useMemo, useState } from "react"

import { useCan } from "@/components/shell"
import { useLoaded } from "@/features/people/people-hooks"

import { type Directory, directoryKey, type DirectoryKey, type PersonView } from "./person-view"
import { getDirectoryAccount } from "./person.functions"

function sameKey(a: DirectoryKey, b: DirectoryKey) {
  return "id" in a ? "id" in b && a.id === b.id : "mail" in b && a.mail === b.mail
}

/**
 * Reads the account once the page is open, since it takes the whole directory, and again when the page reads the person
 * again. Nothing is read when the page was opened from it. What it had stays shown meanwhile.
 */
export function useDirectoryAccount(view: PersonView): Directory {
  const canRead = useCan("azure:members:read")
  const read = useServerFn(getDirectoryAccount)
  const [attempt, setAttempt] = useState(0)
  const key = useMemo(() => (canRead && !view.member ? directoryKey(view) : null), [canRead, view])
  const load = useMemo(() => {
    // Each attempt is a new read.
    void attempt
    return key ? async () => ({ key, member: await read({ data: key }) }) : null
  }, [attempt, key, read])
  const { data, failed } = useLoaded(load, true)
  const retry = () => setAttempt(attempt + 1)
  if (view.member) return { status: "found", member: view.member, retry }
  if (!key) return { status: "skipped", retry }
  if (failed) return { status: "failed", retry }
  // An answer about another account, once this one was linked in its place, is no answer.
  if (!data || !sameKey(data.key, key)) return { status: "loading", retry }
  return data.member ? { status: "found", member: data.member, retry } : { status: "none", retry }
}
