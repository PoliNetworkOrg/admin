import { createFileRoute } from "@tanstack/react-router"

export const Route = createFileRoute("/api/live")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { openLive } = await import("@/features/live/live.server")
        return openLive(request)
      },
    },
  },
})
