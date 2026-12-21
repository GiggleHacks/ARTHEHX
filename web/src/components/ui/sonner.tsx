"use client"

import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from "lucide-react"

import { usePreferencesStore } from "@/stores/preferences/preferences-provider"

const Toaster = ({ ...props }: ToasterProps) => {
  const theme = usePreferencesStore((s) => s.resolvedThemeMode)

  return (
    <Sonner
      theme={theme}
      className="toaster group"
      icons={{
        success: (
          <CircleCheckIcon className="size-4" />
        ),
        info: (
          <InfoIcon className="size-4" />
        ),
        warning: (
          <TriangleAlertIcon className="size-4" />
        ),
        error: (
          <OctagonXIcon className="size-4" />
        ),
        loading: (
          <Loader2Icon className="size-4 animate-spin" />
        ),
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: "cn-toast",
        },
      }}
      // The approval alert opens top-right, under the header, so it never sits on
      // the chat composer; toasts stay bottom-right (and clear the build stamp).
      position="bottom-right"
      offset={{ bottom: "1.5rem", right: "0.75rem" }}
      mobileOffset={{ bottom: "6.5rem" }}
      // Every toast can be closed by hand (X) and none lingers forever: scope
      // and approval messages carry task context and auto-dismiss as usual.
      closeButton
      duration={6000}
      {...props}
    />
  )
}

export { Toaster }
