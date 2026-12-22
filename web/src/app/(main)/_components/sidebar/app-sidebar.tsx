"use client";

import Link from "next/link";

import { useShallow } from "zustand/react/shallow";

import { ArtHEHxLogo } from "@/components/arthehx-logo/ArtHEHxLogo";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { WorkingIndicator } from "@/components/working-indicator";
import { useAppVersion } from "@/hooks/use-app-version";
import { useCurrentUser } from "@/hooks/use-current-user";
import { sidebarItems } from "@/navigation/sidebar/sidebar-items";
import { usePreferencesStore } from "@/stores/preferences/preferences-provider";

import { CompanySwitcher } from "./company-switcher";
import { NavMain } from "./nav-main";
import { NavUser } from "./nav-user";

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  const currentUser = useCurrentUser();
  const { sidebarVariant, sidebarCollapsible, isSynced } = usePreferencesStore(
    useShallow((s) => ({
      sidebarVariant: s.sidebarVariant,
      sidebarCollapsible: s.sidebarCollapsible,
      isSynced: s.isSynced,
    })),
  );

  const variant = isSynced ? sidebarVariant : props.variant;
  const collapsible = isSynced ? sidebarCollapsible : props.collapsible;
  const { label, revision, title } = useAppVersion();
  const { state, isMobile } = useSidebar();
  const iconsOnly = state === "collapsed" && !isMobile;

  return (
    <Sidebar {...props} variant={variant} collapsible={collapsible}>
      <SidebarHeader>
        {/* The brand row keeps the wordmark compact so the working icon can sit
            to its right without shortening the version text. */}
        <SidebarMenu className="-mx-2 w-auto group-data-[collapsible=icon]:mx-0">
          <SidebarMenuItem>
            <div className="relative flex min-w-0 items-center justify-center gap-2 group-data-[collapsible=icon]:block">
              <SidebarMenuButton asChild className="h-auto w-auto min-w-0 items-center p-0 py-1">
                <Link prefetch={false} href="/function/tasks" className="w-auto min-w-0 items-center">
                  {/* Collapsed to icons, the wordmark keeps only its initial. */}
                  <span className="relative hidden font-semibold text-base group-data-[collapsible=icon]:block">A</span>
                  <span className="flex w-[200px] min-w-0 flex-col items-center gap-0.5 group-data-[collapsible=icon]:hidden">
                    <ArtHEHxLogo variant={4} alwaysAnimate className="w-full" />
                    <span className="flex min-w-0 items-center justify-center gap-1.5 leading-tight">
                      {/* The running version sits under the brand at all times:
                          the first thing to read when reporting a problem. */}
                      <span className="shrink-0 font-mono text-[10px] text-muted-foreground leading-none" title={title}>
                        {label}
                      </span>
                    </span>
                    {revision && (
                      <span className="truncate text-center font-mono text-[10px] text-muted-foreground leading-tight">
                        {revision}
                      </span>
                    )}
                  </span>
                </Link>
              </SidebarMenuButton>
              {iconsOnly ? (
                <WorkingIndicator collapsed />
              ) : (
                <span className="mt-3 flex shrink-0 self-start">
                  <WorkingIndicator />
                </span>
              )}
            </div>
          </SidebarMenuItem>
        </SidebarMenu>
        <CompanySwitcher />
      </SidebarHeader>
      <SidebarContent>
        <NavMain items={sidebarItems} />
        {/* <NavDocuments items={data.documents} /> */}
        {/* <NavSecondary items={data.navSecondary} className="mt-auto" /> */}
      </SidebarContent>
      <SidebarFooter>
        <NavUser user={currentUser} />
      </SidebarFooter>
    </Sidebar>
  );
}
