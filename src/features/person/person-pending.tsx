import { PersonSkeleton } from "@/components/primitives"
import { PageContent } from "@/components/shell"

import { PersonBar } from "./person-page"
import type { PersonOrigin } from "./person-view"

export function PersonPending({ origin }: { origin: Pick<PersonOrigin, "kind"> }) {
  return (
    <>
      <PersonBar origin={origin} />
      <PageContent width="record">
        <PersonSkeleton />
      </PageContent>
    </>
  )
}
