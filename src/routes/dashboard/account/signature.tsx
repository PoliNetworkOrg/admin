import { createFileRoute } from "@tanstack/react-router"

import { RecordSkeleton } from "@/components/primitives"
import { PageBar, PageContent } from "@/components/shell"
import { SignaturePage } from "@/features/signature/signature-page"
import { getMySignature } from "@/features/signature/signature.functions"

export const Route = createFileRoute("/dashboard/account/signature")({
  loader: () => getMySignature(),
  pendingComponent: () => (
    <>
      <PageBar />
      <PageContent>
        <RecordSkeleton label="Loading your signature…" />
      </PageContent>
    </>
  ),
  component: SignatureRoute,
})

function SignatureRoute() {
  return <SignaturePage data={Route.useLoaderData()} />
}
