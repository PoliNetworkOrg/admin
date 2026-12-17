import { createFileRoute, redirect } from "@tanstack/react-router"
import { z } from "zod"

import { TableSkeleton } from "@/components/primitives"
import { PageBar, PageContent } from "@/components/shell"
import { getEsignSignedFiles } from "@/features/esign/esign.functions"
import { EsignFilesPage } from "@/features/esign/files-page"
import { parsePeriod } from "@/features/esign/signed-files"
import { hasPermission } from "@/server/permissions"

export const Route = createFileRoute("/dashboard/esign/files")({
  validateSearch: z.object({
    scope: z.enum(["mine", "all"]).optional(),
    period: z.string().optional().transform(parsePeriod),
    drive: z.string().optional(),
  }),
  beforeLoad: ({ context }) => {
    if (!hasPermission(context.permissions, "esign:sign")) throw redirect({ to: "/unauthorized" })
  },
  // Period and drive filter in the page, so changing them doesn't reload.
  loaderDeps: ({ search }) => ({ scope: search.scope ?? "mine" }),
  // Without the manage permission everyone only sees their own files.
  loader: async ({ deps, context }) => {
    const scope: "all" | "mine" =
      deps.scope === "all" && hasPermission(context.permissions, "esign:requests:manage") ? "all" : "mine"
    return { scope, ...(await getEsignSignedFiles({ data: { scope } })) }
  },
  pendingComponent: () => (
    <>
      <PageBar />
      <PageContent>
        <TableSkeleton columns={4} label="Loading signed files…" />
      </PageContent>
    </>
  ),
  component: FilesRoute,
})

function FilesRoute() {
  const { files, scope } = Route.useLoaderData()
  const { period, drive } = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <EsignFilesPage
      files={files}
      scope={scope}
      period={period ?? "all"}
      drive={drive ?? null}
      onSearchChange={(change) =>
        void navigate({
          search: (previous) => {
            const next = { ...previous }
            if (change.scope) next.scope = change.scope
            // The defaults leave the address.
            if (change.period) next.period = change.period === "all" ? undefined : change.period
            if (change.drive !== undefined) next.drive = change.drive ?? undefined
            return next
          },
          replace: true,
        })
      }
    />
  )
}
