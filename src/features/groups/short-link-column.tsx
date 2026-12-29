import { CopyableText, type DataTableColumn, Sensitive, Unset } from "@/components/primitives"

import { joinCodeOf, type ShortLinksStatus } from "./short-links"

/** The join code of each group's short link; clicking it copies the whole link. No column while short links are off. */
export function shortLinkColumn<T extends { joinUrl: string | null }>(
  status: ShortLinksStatus | null,
  priority: number
): DataTableColumn<T>[] {
  if (!status?.enabled) return []
  return [
    {
      id: "joinCode",
      label: "Join code",
      mono: true,
      priority,
      width: 96,
      cell: ({ joinUrl }) =>
        joinUrl ? (
          <CopyableText value={joinUrl} what="Short link">
            <Sensitive>{joinCodeOf(joinUrl)}</Sensitive>
          </CopyableText>
        ) : (
          <Unset />
        ),
    },
  ]
}
