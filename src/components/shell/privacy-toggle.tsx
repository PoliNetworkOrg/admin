import { Eye, EyeOff } from "lucide-react"

import { Hint } from "@/components/primitives/hint"
import { usePrivacy } from "@/components/primitives/sensitive"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

/**
 * Privacy mode's switch. On, it is the one solid accent mark of the bar and says so, so it can't be forgotten; a phone
 * has room for the icon alone.
 */
export function PrivacyToggle({ className }: { className?: string }) {
  const { privacy, togglePrivacy } = usePrivacy()
  const Icon = privacy ? EyeOff : Eye
  return (
    <Hint label={privacy ? "Show personal data and totals" : "Hide personal data and totals"}>
      <Button
        variant="ghost"
        aria-label="Privacy mode"
        aria-pressed={privacy}
        onClick={togglePrivacy}
        className={cn(
          className,
          privacy &&
            "bg-(--pn-accent-solid) text-(--pn-accent-solid-fg) hover:bg-(--pn-accent-solid-hover) hover:text-(--pn-accent-solid-fg) shell:w-auto shell:gap-2 shell:px-3"
        )}
      >
        <Icon aria-hidden strokeWidth={1.75} className="size-5" />
        {privacy ? <span className="text-[13px] font-semibold max-shell:hidden">Privacy on</span> : null}
      </Button>
    </Hint>
  )
}
