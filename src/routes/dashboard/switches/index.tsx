import { createFileRoute, redirect } from "@tanstack/react-router"

import { SettingsListSkeleton } from "@/components/primitives"
import { PageBar, PageContent } from "@/components/shell"
import { SWITCHES_DESCRIPTION, SwitchesPage } from "@/features/switches/switches-page"
import { getSwitches } from "@/features/switches/switches.functions"
import { hasPermission } from "@/server/permissions"

export const Route = createFileRoute("/dashboard/switches/")({
  beforeLoad: ({ context }) => {
    if (!hasPermission(context.permissions, "audit:read")) throw redirect({ to: "/unauthorized" })
  },
  loader: () => getSwitches(),
  pendingComponent: () => (
    <>
      <PageBar description={SWITCHES_DESCRIPTION} />
      <PageContent>
        <div className="overflow-hidden rounded-(--pn-r-5) border border-(--pn-line) bg-(--pn-surface) px-5">
          <SettingsListSkeleton rows={4} label="Loading switches…" />
        </div>
      </PageContent>
    </>
  ),
  component: SwitchesRoute,
})

function SwitchesRoute() {
  return <SwitchesPage switches={Route.useLoaderData()} />
}
