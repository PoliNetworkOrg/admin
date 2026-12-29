import { CircleCheck, CircleX, Info, LoaderCircle, TriangleAlert } from "lucide-react"
import { useEffect, useState } from "react"
import { Toaster as Sonner, type ToasterProps } from "sonner"

import { useBelowShell } from "@/lib/use-below-shell"

const icons = {
  success: <CircleCheck className="size-4" />,
  info: <Info className="size-4" />,
  warning: <TriangleAlert className="size-4" />,
  error: <CircleX className="size-4" />,
  loading: <LoaderCircle className="size-4 animate-spin" />,
}

/**
 * The app's one Toaster: three visible, untinted `app-toast` surfaces, bottom-right. Below the shell breakpoint they
 * go to the top, since dialogs are bottom sheets there and a toast would cover the next one's buttons.
 */
const Toaster = ({ ...props }: ToasterProps) => {
  const [theme, setTheme] = useState<"light" | "dark">("light")
  const belowShell = useBelowShell()

  useEffect(() => {
    const syncTheme = () => setTheme(document.documentElement.classList.contains("dark") ? "dark" : "light")
    syncTheme()
    const observer = new MutationObserver(syncTheme)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] })
    return () => observer.disconnect()
  }, [])

  return (
    <Sonner
      theme={theme}
      position={belowShell ? "top-center" : "bottom-right"}
      offset={24}
      mobileOffset={{ top: "calc(env(safe-area-inset-top) + 16px)" }}
      visibleToasts={3}
      duration={4000}
      icons={icons}
      className="toaster group"
      toastOptions={{ classNames: { toast: "app-toast" }, closeButtonAriaLabel: "Chiudi la notifica" }}
      {...props}
    />
  )
}

export { Toaster }
