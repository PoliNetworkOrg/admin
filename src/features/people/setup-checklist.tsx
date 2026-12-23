import { useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { Circle, CircleCheck, ExternalLink } from "lucide-react"
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react"

import { buttonMotion, SectionCard } from "@/components/primitives"
import { appToast } from "@/components/shell"
import { Button } from "@/components/ui/button"
import { type IdpLinks, linkMethodUrl } from "@/lib/idp-links"

import { updateMyChecklist } from "./people-self.functions"
import { Row, Rows } from "./people-ui"
import type { UpdateMyChecklistInput } from "./people.validation"
import { checklistState } from "./setup-checklist-state"
import type { MyChecklist, MyIdentity } from "./types"

/** My area: where PoliNetwork Auth sends the person back after linking. */
export const MY_AREA_PATH = "/dashboard/account/me"

/** The background "Account set up" marker: how many times it is tried per visit, and how much later each retry is. */
const MARKER_ATTEMPTS = 3
const MARKER_RETRY_MS = 5_000

type SetupChecklistProps = {
  /** The account is linked to a People record: "Account linked" is the first item, done. */
  linkedRecord: boolean
  identity: MyIdentity
  checklist: MyChecklist
  /** From `me.access`: the bot matches roles to this Telegram account. */
  telegramId: string | null
  links: IdpLinks
}

type Item = { key: string; done: boolean; title: string; text: string; actions?: ReactNode }

/**
 * My area's "Set up your account": what a Group Admin (or a socio) still has to do in PoliNetwork Auth, each step
 * through Auth's `/link` and back. Once every item that applies is done, the card shrinks to "Account set up", and goes
 * away a few days later. The account's choices ("Not a socio", the passkey item dismissed) are kept by the backend.
 */
export function SetupChecklist({ linkedRecord, identity, checklist, telegramId, links }: SetupChecklistProps) {
  const router = useRouter()
  const update = useServerFn(updateMyChecklist)
  // Optimistic: what the person chose shows at once, and reverts if it couldn't be saved.
  const [saved, setSaved] = useState(checklist)
  useEffect(() => setSaved(checklist), [checklist])
  const [passkeyOpened, setPasskeyOpened] = useState(false)
  const [pending, setPending] = useState<keyof UpdateMyChecklistInput | null>(null)

  const { telegramDone, apsDone, apsShown, passkeyShown, allDone, hidden } = checklistState(
    identity,
    saved,
    telegramId,
    Date.now()
  )

  // Every write goes through one queue, so a choice and the background marker never cross: each reads what the one
  // before it saved.
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const [inFlight, setInFlight] = useState(0)
  const send = useCallback(
    (input: UpdateMyChecklistInput) => {
      setInFlight((n) => n + 1)
      const run = queue.current.then(() => update({ data: input }))
      // The caller handles a failure; the queue only waits for it.
      queue.current = run.then(
        () => undefined,
        () => undefined
      )
      return run.finally(() => setInFlight((n) => n - 1))
    },
    [update]
  )

  // The first time everything is done starts the few days "Account set up" stays; undone (Telegram unlinked), it
  // starts again next time. A background marker, not something the person did: once nothing is in flight, it brings
  // the saved state in line with what the page shows, whether that changed outside the page (a link in Auth) or with
  // a choice made here. A failure is retried a few times, a little later each time, then left for the next visit.
  const failures = useRef(0)
  const retryAfter = useRef(0)
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    if (inFlight > 0 || allDone === (saved.doneSince !== null)) return
    if (failures.current >= MARKER_ATTEMPTS || Date.now() < retryAfter.current) return
    send({ done: allDone }).then(
      ({ doneSince }) => {
        failures.current = 0
        // Only the marker: a choice made meanwhile keeps its own value.
        setSaved((current) => ({ ...current, doneSince }))
      },
      (error) => {
        console.error(error)
        failures.current += 1
        const delay = MARKER_RETRY_MS * failures.current
        retryAfter.current = Date.now() + delay
        window.setTimeout(() => setRetry((n) => n + 1), delay)
      }
    )
  }, [allDone, saved.doneSince, inFlight, retry, send])

  async function choose(field: "notSocio" | "passkeyDismissed") {
    const previous = saved[field]
    setSaved((current) => ({ ...current, [field]: true }))
    setPending(field)
    try {
      setSaved(await send({ [field]: true }))
      failures.current = 0
    } catch (error) {
      console.error(error)
      // Only this choice: what the marker saved meanwhile stays.
      setSaved((current) => ({ ...current, [field]: previous }))
      appToast.error("Couldn't save your choice. Try again.")
      return
    } finally {
      setPending(null)
    }
    try {
      await router.invalidate({ sync: true })
    } catch (error) {
      console.error(error)
    }
  }

  if (hidden) return null
  if (allDone) {
    return (
      <SectionCard>
        <p className="flex items-center gap-2 text-sm font-medium">
          <CircleCheck aria-hidden strokeWidth={1.75} className="size-4 shrink-0 text-(--pn-success-fg)" />
          Account set up
        </p>
      </SectionCard>
    )
  }

  const items: Item[] = []
  if (linkedRecord)
    items.push({
      key: "account",
      done: true,
      title: "Account linked",
      text: "Your PoliNetwork account is linked to your volunteer record.",
    })
  items.push({
    key: "telegram",
    done: telegramDone,
    title: telegramDone ? "Telegram linked" : "Link Telegram",
    text: telegramDone
      ? "The bot knows your Telegram account, so your roles work there."
      : "The bot gives your roles' permissions to the Telegram account linked to your PoliNetwork account.",
    actions: telegramDone ? undefined : (
      <LinkButton href={linkMethodUrl(links, "telegram", MY_AREA_PATH)}>Link Telegram</LinkButton>
    ),
  })
  if (apsShown)
    items.push({
      key: "aps",
      done: apsDone,
      title: apsDone ? "PoliNetwork APS linked" : "Link PoliNetwork APS",
      text: apsDone
        ? "Your association account is linked, so your Socio card shows here if you're a socio."
        : "If you're a socio, link your PoliNetwork APS account so your Socio card shows here.",
      actions: apsDone ? undefined : (
        <>
          <Button
            variant="ghost"
            size="sm"
            className={buttonMotion}
            disabled={pending !== null}
            onClick={() => void choose("notSocio")}
          >
            Not a socio
          </Button>
          <LinkButton href={linkMethodUrl(links, "pn-entra", MY_AREA_PATH)}>Link PoliNetwork APS</LinkButton>
        </>
      ),
    })
  if (passkeyShown)
    items.push({
      key: "passkey",
      done: false,
      title: "Add a passkey",
      text: "Sign in faster with your fingerprint, face or screen lock. Add it in PoliNetwork Auth, then come back.",
      actions: (
        <>
          <Button
            variant="ghost"
            size="sm"
            className={buttonMotion}
            disabled={pending !== null}
            onClick={() => void choose("passkeyDismissed")}
          >
            {passkeyOpened ? "Done" : "Dismiss"}
          </Button>
          <Button
            variant="outline"
            size="sm"
            className={buttonMotion}
            nativeButton={false}
            render={<a href={links.accountUrl} target="_blank" rel="noreferrer" />}
            onClick={() => setPasskeyOpened(true)}
          >
            Add a passkey
            <ExternalLink aria-hidden data-icon="inline-end" />
          </Button>
        </>
      ),
    })

  const done = items.filter((item) => item.done).length
  return (
    <SectionCard title="Set up your account" description={`${done} of ${items.length} steps done`} padding="flush">
      <Rows>
        {items.map((item) => (
          <Row
            key={item.key}
            lead={
              item.done ? (
                <CircleCheck aria-label="Done" strokeWidth={1.75} className="mt-0.5 size-4 text-(--pn-success-fg)" />
              ) : (
                <Circle aria-label="To do" strokeWidth={1.75} className="mt-0.5 size-4 text-(--pn-fg-muted)" />
              )
            }
            title={item.title}
            meta={item.text}
            end={item.actions}
          />
        ))}
      </Rows>
    </SectionCard>
  )
}

/** A step in PoliNetwork Auth: a normal navigation (Auth refuses frames), which comes back here. */
function LinkButton({ href, children }: { href: string; children: string }) {
  return (
    <Button variant="outline" size="sm" className={buttonMotion} nativeButton={false} render={<a href={href} />}>
      {children}
    </Button>
  )
}
