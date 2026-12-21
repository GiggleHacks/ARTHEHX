"use client";

import Link from "next/link";

import { useShallow } from "zustand/react/shallow";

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
import { APP_CONFIG } from "@/config/app-config";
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
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild className="h-auto items-start py-1.5">
              <Link prefetch={false} href="/function/tasks" className="items-start">
                {/* Collapsed to icons, the wordmark keeps only its initial. */}
                <span className="relative hidden font-semibold text-base group-data-[collapsible=icon]:block">
                  A{iconsOnly && <WorkingIndicator collapsed />}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5 group-data-[collapsible=icon]:hidden">
                  <span className="flex min-w-0 items-baseline gap-1.5 leading-tight">
                    <span className="truncate font-semibold text-base">{APP_CONFIG.name}</span>
                    {/* The running version sits right after the name at all times:
                        the first thing to read when reporting a problem. */}
                    <span className="shrink-0 font-mono text-[10px] text-muted-foreground leading-none" title={title}>
                      {label}
                    </span>
                    <WorkingIndicator />
                  </span>
                  {revision && (
                    <span className="truncate font-mono text-[10px] text-muted-foreground leading-tight">
                      {revision}
                    </span>
                  )}
                </span>
              </Link>
            </SidebarMenuButton>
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
