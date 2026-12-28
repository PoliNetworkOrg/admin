import { createRootRoute, HeadContent, Scripts } from "@tanstack/react-router"

import { isPrivacyOn } from "../components/primitives/sensitive"
import { Toaster } from "../components/ui/sonner"

import appCss from "../styles.css?url"

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "PoliNetwork Admin" },
      { name: "description", content: "PoliNetwork's internal operations console." },
    ],
    links: [{ rel: "stylesheet", href: appCss }],
  }),
  shellComponent: RootDocument,
})

function RootDocument({ children }: { children: React.ReactNode }) {
  return (
    // Privacy mode comes from a cookie, so the first HTML is already covered: no script, no flash of real values.
    <html lang="en" data-privacy={isPrivacyOn() ? "on" : undefined} suppressHydrationWarning>
      <head>
        <meta name="darkreader-lock" />
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var t=localStorage.getItem("polinetwork-theme");if(t==="dark"||(!t&&matchMedia("(prefers-color-scheme: dark)").matches)){document.documentElement.classList.add("dark");document.documentElement.style.colorScheme="dark"}if(localStorage.getItem("polinetwork-page-width")==="full"){document.documentElement.setAttribute("data-page-width","full")}}catch(e){console.error(e)}`,
          }}
        />
        <HeadContent />
      </head>
      <body>
        {children}
        <Toaster />
        <Scripts />
      </body>
    </html>
  )
}
