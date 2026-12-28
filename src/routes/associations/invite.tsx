import { createFileRoute, Link, useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { useEffect, useState } from "react"
import { z } from "zod"

import { AppMark } from "@/components/app-mark"
import { Button } from "@/components/ui/button"
import { statusLabel } from "@/features/association-portal/portal-ui"
import { getPortalInvitation, acceptPortalInvitation } from "@/features/association-portal/portal.functions"
import { getDashboardAccess } from "@/features/auth/auth.functions"
import { signInRedirect } from "@/lib/sign-in"

export const Route = createFileRoute("/associations/invite")({
  validateSearch: z.object({
    invite: z
      .string()
      .optional()
      .transform((value) => {
        const parsed = z.uuid().safeParse(value)
        return parsed.success ? parsed.data : undefined
      }),
  }),
  loaderDeps: ({ search }) => search,
  loader: async ({ deps, location }) => {
    if (!deps.invite) return { invite: null, account: "" }
    const access = await getDashboardAccess()
    // Sign-in returns to the opaque handle, which is usable only with this browser’s cookie.
    if (access.status === "unauthenticated") throw signInRedirect(location.href)
    return {
      invite: await getPortalInvitation({ data: { invite: deps.invite } }),
      account: access.user.email || access.user.name,
    }
  },
  head: () => ({
    meta: [{ title: "Invito associazione — PoliNetwork" }, { name: "referrer", content: "no-referrer" }],
  }),
  component: Invitation,
})
function Invitation() {
  const { invite, account } = Route.useLoaderData()
  const { invite: handle } = Route.useSearch()
  const accept = useServerFn(acceptPortalInvitation)
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const [acceptedId, setAcceptedId] = useState<string | null>(null)
  const [unavailable, setUnavailable] = useState(false)
  const [staging, setStaging] = useState(false)
  useEffect(() => {
    const token = new URLSearchParams(window.location.hash.slice(1)).get("token")
    if (!token) return
    window.history.replaceState(window.history.state, "", window.location.pathname)
    setStaging(true)
    void fetch(window.location.pathname, { method: "POST", body: token })
      .then(async (response) => {
        if (!response.ok) throw new Error("Invitation exchange failed")
        const result = await response.json()
        const { location } = z
          .object({ location: z.string().regex(/^\/associations\/invite(?:\?invite=[a-f0-9-]+)?$/) })
          .parse(result)
        window.location.replace(location)
      })
      .catch((error) => {
        console.error(error)
        setUnavailable(true)
        setStaging(false)
      })
  }, [])
  async function confirm() {
    if (!handle || pending) return
    setPending(true)
    setError("")
    let id: string
    try {
      const result = await accept({ data: { invite: handle } })
      if (result.status === "unavailable") {
        setUnavailable(true)
        setPending(false)
        return
      }
      id = result.id
    } catch (error) {
      console.error(error)
      setError(error instanceof Error ? error.message : "Impossibile accettare l’invito")
      setPending(false)
      return
    }
    setAcceptedId(id)
    // Replace the spent invitation before invalidating loaders. A navigation/reload error must never invite a second acceptance.
    try {
      await router.navigate({ to: "/dashboard/associations/$id", params: { id }, replace: true })
      await router.invalidate({ sync: true })
    } catch (error) {
      console.error(error)
      setError("Invito accettato. Apri la richiesta dal collegamento qui sotto.")
    }
  }
  return (
    <main className="min-h-dvh bg-background p-6">
      <AppMark />
      <section className="mx-auto mt-16 max-w-lg space-y-5 rounded-xl border bg-card p-6">
        {staging ? (
          <p role="status">Verifica dell’invito…</p>
        ) : !invite || (unavailable && !acceptedId) ? (
          <>
            <h1 className="text-2xl font-semibold">Invito non disponibile</h1>
            <p>Chiedi a chi ti ha invitato di inviarti un nuovo collegamento.</p>
            <Link to="/dashboard/associations" className="text-sm underline">
              Vai alle tue associazioni
            </Link>
          </>
        ) : (
          <>
            <h1 className="text-2xl font-semibold">Rappresenta {invite.associationName}</h1>
            <p>
              Ruolo proposto: {statusLabel[invite.role]}. Accettando colleghi questa richiesta al tuo account personale.
              Se l’invito arriva da un responsabile e usi l’account invitato, di solito l’accesso si attiva subito; se
              l’associazione ha già 10 referenti o PoliNetwork ha chiesto integrazioni, e negli altri casi, PoliNetwork
              verifica la richiesta.
            </p>
            <p className="text-sm text-muted-foreground">
              Account: {account}. Scade il {new Date(invite.expiresAt).toLocaleDateString("it-IT")}.
            </p>
            {error && <p role="alert">{error}</p>}
            {acceptedId ? (
              <Link to="/dashboard/associations/$id" params={{ id: acceptedId }} className="underline">
                Apri la richiesta accettata
              </Link>
            ) : (
              <Button disabled={pending} onClick={() => void confirm()}>
                Accetta con questo account
              </Button>
            )}
            {(!pending || acceptedId) && (
              <Link to="/dashboard/associations" className="block text-sm underline">
                Vai alle tue associazioni
              </Link>
            )}
          </>
        )}
      </section>
    </main>
  )
}
