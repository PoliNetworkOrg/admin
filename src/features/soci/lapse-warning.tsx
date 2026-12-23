import { Link } from "@tanstack/react-router"

import { InlineAlert, Sensitive } from "@/components/primitives"
import { formatDay } from "@/features/people/people-format"
import { pluralize } from "@/lib/format"

import { socioName } from "./soci-format"
import type { LapsePreview } from "./types"

export function LapseWarning({ preview }: { preview: LapsePreview }) {
  if (!preview.enabled || !preview.members.length) return null
  return (
    <InlineAlert tone="warning">
      <details>
        <summary className="cursor-pointer">
          {pluralize(preview.members.length, "socio")} would lapse in the preview for {formatDay(preview.evaluatedOn)}{" "}
          if their fees remain unpaid.
        </summary>
        <ul className="mt-2 list-inside list-disc">
          {preview.members.map((s) => (
            <li key={s.number}>
              <Link to="/dashboard/people/soci/$number" params={{ number: String(s.number) }} className="underline">
                <Sensitive>{socioName(s)}</Sensitive>
              </Link>
              {" · "}
              <Sensitive>{s.mailbox}</Sensitive>
              {" · end date: "}
              {formatDay(s.endedOn)}
            </li>
          ))}
        </ul>
      </details>
    </InlineAlert>
  )
}
