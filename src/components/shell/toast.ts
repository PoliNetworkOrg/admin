import type { ReactNode } from "react"
import { type ExternalToast, toast } from "sonner"

import { sensitiveDetails } from "@/components/primitives/sensitive"

/**
 * `id` turns an earlier toast (a `loading` one) into this one; `duration: Infinity` keeps it until dismissed, so pair it
 * with `closeButton`: the only dismissal a keyboard can reach.
 */
type AppToastOptions = Pick<ExternalToast, "id" | "duration" | "closeButton">

/**
 * Toasts with these durations: success/info 4s, warning 6s, error 8s; loading stays until its `id` gets another
 * toast. They go to the one `Toaster` mounted in the root document. Copy follows the toast formula in docs/design.md:
 * "Group deleted.", "Couldn't delete the group." A message naming someone is written with `sensitive`; the emails,
 * usernames and identifiers of a plain string are hidden in privacy mode anyway, its counts never.
 */
export const appToast = {
  success: (message: ReactNode, options?: AppToastOptions) =>
    toast.success(sensitiveDetails(message), { duration: 4000, ...options }),
  info: (message: ReactNode, options?: AppToastOptions) =>
    toast.info(sensitiveDetails(message), { duration: 4000, ...options }),
  warning: (message: ReactNode, options?: AppToastOptions) =>
    toast.warning(sensitiveDetails(message), { duration: 6000, ...options }),
  error: (message: ReactNode, options?: AppToastOptions) =>
    toast.error(sensitiveDetails(message), { duration: 8000, ...options }),
  loading: (message: ReactNode) => toast.loading(sensitiveDetails(message)),
}
