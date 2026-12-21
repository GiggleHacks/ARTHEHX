"use client";

import * as React from "react";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { ChevronDown, ChevronRight, Star } from "lucide-react";

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from "@/components/ui/context-menu";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { t } from "@/i18n";
import { api } from "@/lib/api";
import { getLocalStorageValue, setLocalStorageValue } from "@/lib/local-storage.client";
import { setVisibleInterval } from "@/lib/polling";
import { cn } from "@/lib/utils";
import type {
  NavBadge,
  NavGroup,
  NavMainItem,
  NavMainLinkItem,
  NavMainParentItem,
} from "@/navigation/sidebar/sidebar-items";

interface NavMainProps {
  readonly items: readonly NavGroup[];
}
interface NavItemProps {
  readonly item: NavMainItem;
  readonly isItemActive: (item: NavMainItem) => boolean;
  readonly isSubItemActive: (url: string) => boolean;
  readonly isSubmenuOpen: (item: NavMainParentItem) => boolean;
  readonly isStarred: boolean;
  readonly onToggleStar: (id: string) => void;
}

interface NavLinkItemProps {
  readonly item: NavMainLinkItem;
  readonly isActive: boolean;
  readonly showIconFallback: boolean;
}

interface NavLinkIconProps {
  readonly item: NavMainLinkItem;
  readonly showFallback: boolean;
}

interface NavDropdownItemProps {
  readonly item: NavMainParentItem;
  readonly isActive: boolean;
  readonly isSubItemActive: (url: string) => boolean;
}

interface NavCollapsibleItemProps {
  readonly item: NavMainParentItem;
  readonly isActive: boolean;
  readonly defaultOpen: boolean;
  readonly isSubItemActive: (url: string) => boolean;
}

function CollapsedIconFallback({ title }: { title: string }) {
  return (
    <span className="flex size-4 shrink-0 items-center justify-center rounded-xs font-medium text-[10px] outline">
      {title.slice(0, 1)}
    </span>
  );
}

function hasSubItems(item: NavMainItem): item is NavMainParentItem {
  return Boolean(item.subItems?.length);
}

// Sidebar categories the user folded, by group id, kept across reloads.
const CLOSED_GROUPS_KEY = "artex-sidebar-closed-groups";
// Right-click Star: ids of the nav entries pinned to the top, in starred order.
const FAVORITES_KEY = "artex-sidebar-favorites";

function useFavorites() {
  const [favorites, setFavorites] = React.useState<ReadonlyArray<string>>([]);
  React.useEffect(() => {
    try {
      const ids = JSON.parse(getLocalStorageValue(FAVORITES_KEY) ?? "[]");
      if (Array.isArray(ids)) setFavorites(ids.filter((id): id is string => typeof id === "string"));
    } catch {
      // A malformed value just leaves nothing starred.
    }
  }, []);
  const toggle = React.useCallback((id: string) => {
    setFavorites((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [id, ...prev];
      setLocalStorageValue(FAVORITES_KEY, JSON.stringify(next));
      return next;
    });
  }, []);
  return { favorites, toggle };
}

function useClosedGroups() {
  const [closed, setClosed] = React.useState<ReadonlySet<number>>(() => new Set());
  // Read after mount: the static export renders every group open, and reading
  // storage during render would make hydration disagree with that markup.
  React.useEffect(() => {
    try {
      const ids = JSON.parse(getLocalStorageValue(CLOSED_GROUPS_KEY) ?? "[]");
      if (Array.isArray(ids)) setClosed(new Set(ids.filter((id): id is number => typeof id === "number")));
    } catch {
      // A malformed value just leaves every group open.
    }
  }, []);
  const toggle = React.useCallback((id: number, open: boolean) => {
    setClosed((prev) => {
      const next = new Set(prev);
      if (open) next.delete(id);
      else next.add(id);
      setLocalStorageValue(CLOSED_GROUPS_KEY, JSON.stringify([...next]));
      return next;
    });
  }, []);
  return { closed, toggle };
}

export function NavMain({ items }: NavMainProps) {
  const { state, isMobile } = useSidebar();
  // Collapsed to icons, the labels are hidden, so every group shows its icons.
  const iconsOnly = state === "collapsed" && !isMobile;
  const { closed, toggle } = useClosedGroups();
  const { favorites, toggle: toggleFavorite } = useFavorites();
  const rawPath = usePathname();
  // Route segments contain Chinese, so the pathname may be percent-encoded; decode it before comparing against nav urls so highlighting hits.
  const path = (() => {
    try {
      return decodeURIComponent(rawPath);
    } catch {
      return rawPath;
    }
  })();

  const isItemActive = (item: NavMainItem) => {
    if (hasSubItems(item)) {
      return item.subItems.some((sub) => path.startsWith(sub.url));
    }

    return path === item.url;
  };

  const isSubItemActive = (url: string) => {
    return path === url;
  };

  const isSubmenuOpen = (item: NavMainParentItem) => {
    return item.subItems.some((sub) => path.startsWith(sub.url));
  };

  // Starred entries move to a Favorites group at the very top, newest star
  // first, and disappear from their original groups.
  const byId = new Map(items.flatMap((group) => group.items.map((item) => [item.id, item] as const)));
  const favoriteItems = favorites.map((id) => byId.get(id)).filter((item): item is NavMainItem => Boolean(item));
  const displayGroups: readonly NavGroup[] =
    favoriteItems.length > 0
      ? [
          { id: 0, label: t("Favorites"), items: favoriteItems },
          ...items.map((group) => ({
            ...group,
            items: group.items.filter((item) => !favorites.includes(item.id)),
          })),
        ]
      : items;

  return (
    <>
      {displayGroups.map((group, index) => {
        if (group.items.length === 0 && group.id !== 0) return null;
        const menu = (
          <SidebarGroupContent>
            <SidebarMenu>
              {group.items.map((item) => (
                <NavItem
                  key={item.id}
                  item={item}
                  isItemActive={isItemActive}
                  isSubItemActive={isSubItemActive}
                  isSubmenuOpen={isSubmenuOpen}
                  isStarred={favorites.includes(item.id)}
                  onToggleStar={toggleFavorite}
                />
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        );
        if (!group.label) {
          return <SidebarGroup key={group.id}>{menu}</SidebarGroup>;
        }
        // Collapsed to icons the shared label fades out, leaving an unlabelled wall
        // of icons; keep a separator and a short caption so the groups stay legible.
        if (iconsOnly) {
          return (
            <SidebarGroup key={group.id}>
              {index > 0 && <div aria-hidden className="bg-sidebar-border mx-2 my-1 h-px" />}
              <div
                aria-hidden
                title={group.label}
                className="text-sidebar-foreground/50 mt-1 mb-0.5 text-center text-[9px] leading-none"
              >
                {group.label.slice(0, 3)}
              </div>
              {menu}
            </SidebarGroup>
          );
        }
        return (
          <Collapsible
            key={group.id}
            open={!closed.has(group.id)}
            onOpenChange={(open) => toggle(group.id, open)}
            className="group/category"
          >
            <SidebarGroup>
              <SidebarGroupLabel
                asChild
                className="cursor-pointer hover:text-sidebar-foreground group-data-[collapsible=icon]:pointer-events-none"
              >
                <CollapsibleTrigger>
                  {group.label}
                  <ChevronDown className="ml-auto transition-transform duration-200 group-data-[state=closed]/category:-rotate-90" />
                </CollapsibleTrigger>
              </SidebarGroupLabel>
              <CollapsibleContent>{menu}</CollapsibleContent>
            </SidebarGroup>
          </Collapsible>
        );
      })}
    </>
  );
}

function NavItem({ item, isItemActive, isSubItemActive, isSubmenuOpen, isStarred, onToggleStar }: NavItemProps) {
  const { state, isMobile } = useSidebar();
  const isCollapsedDesktop = state === "collapsed" && !isMobile;

  let content: React.ReactNode;
  if (!hasSubItems(item)) {
    content = <NavLinkItem item={item} isActive={isItemActive(item)} showIconFallback={isCollapsedDesktop} />;
  } else if (isCollapsedDesktop) {
    content = <NavDropdownItem item={item} isActive={isItemActive(item)} isSubItemActive={isSubItemActive} />;
  } else {
    content = (
      <NavCollapsibleItem
        item={item}
        isActive={isItemActive(item)}
        defaultOpen={isSubmenuOpen(item)}
        isSubItemActive={isSubItemActive}
      />
    );
  }

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{content}</ContextMenuTrigger>
      <ContextMenuContent className="w-44">
        <ContextMenuItem onSelect={() => onToggleStar(item.id)}>
          <Star className={cn("size-3.5", isStarred && "fill-amber-400 text-amber-400")} />
          {isStarred ? t("Unstar") : t("Star")}
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}

// InterceptPendingBadge polls /api/intercept/pending every 5 s and shows a red
// count badge when there are unresolved approval requests.
function InterceptPendingBadge() {
  const [count, setCount] = React.useState(0);
  React.useEffect(() => {
    let live = true;
    async function poll() {
      try {
        const list = await api.interceptPending();
        if (live) setCount(list.length);
      } catch {
        /* ignore */
      }
    }
    void poll();
    const stopPolling = setVisibleInterval(poll, 5000);
    return () => {
      live = false;
      stopPolling();
    };
  }, []);
  if (count === 0) return null;
  return (
    <SidebarMenuBadge className="flex h-4.5 min-w-[18px] items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-semibold leading-none text-white shadow-sm ring-1 ring-amber-400/40">
      {count > 99 ? "99+" : count}
    </SidebarMenuBadge>
  );
}

// RunningChatsBadge shows a pulsing dot while any conversation has a turn in
// flight, so the rail says work is happening without opening the chat page.
function RunningChatsBadge() {
  const [count, setCount] = React.useState(0);
  React.useEffect(() => {
    let live = true;
    async function poll() {
      try {
        const list = await api.conversations();
        if (live) setCount(list.filter((c) => c.running).length);
      } catch {
        /* ignore */
      }
    }
    void poll();
    const stopPolling = setVisibleInterval(poll, 5000);
    return () => {
      live = false;
      stopPolling();
    };
  }, []);
  if (count === 0) return null;
  return (
    <SidebarMenuBadge
      className="flex h-4.5 min-w-[18px] items-center justify-center rounded-full bg-blue-500 px-1 text-[10px] font-semibold leading-none text-white shadow-sm"
      title={t("{count} running", { count })}
    >
      {count > 99 ? "99+" : count}
    </SidebarMenuBadge>
  );
}

// ConfigWarningsBadge surfaces the settings audit on the entry that owns the fix:
// a wrong-but-accepted LLM setting (retired model, unset effort, no output cap).
function ConfigWarningsBadge() {
  const [count, setCount] = React.useState(0);
  React.useEffect(() => {
    let live = true;
    async function poll() {
      try {
        const h = await api.llmHealth();
        if (live) setCount(h.warnings);
      } catch {
        /* ignore */
      }
    }
    void poll();
    const stopPolling = setVisibleInterval(poll, 20000);
    return () => {
      live = false;
      stopPolling();
    };
  }, []);
  if (count === 0) return null;
  return (
    <SidebarMenuBadge
      className="flex h-4.5 min-w-[18px] items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-semibold leading-none text-white shadow-sm ring-1 ring-amber-400/40"
      title={t("{count} settings warnings", { count })}
    >
      {count > 99 ? "99+" : count}
    </SidebarMenuBadge>
  );
}

// StartHereBadge floats a red "Start here" tag over the LLM entry while no
// provider is connected: the first thing a new console needs. It disappears as
// soon as one is configured, and shrinks to a dot when the sidebar is collapsed
// to icons.
function StartHereBadge() {
  const { state, isMobile } = useSidebar();
  const [configured, setConfigured] = React.useState<boolean | null>(null);
  React.useEffect(() => {
    let live = true;
    async function load() {
      try {
        const s = await api.stats();
        if (live) setConfigured(Boolean(s.llm_configured));
      } catch {
        /* ignore */
      }
    }
    void load();
    const stopPolling = setVisibleInterval(load, 15000);
    return () => {
      live = false;
      stopPolling();
    };
  }, []);
  if (configured !== false) return null;
  if (state === "collapsed" && !isMobile) {
    return (
      <span
        aria-hidden
        className="pointer-events-none absolute top-1 right-1 z-10 size-2 animate-pulse rounded-full bg-red-500 ring-2 ring-sidebar"
      />
    );
  }
  return (
    <span className="pointer-events-none absolute -top-2.5 left-2 z-20 animate-pulse rounded-full bg-red-500 px-1.5 py-0.5 font-semibold text-[10px] text-white leading-none shadow-sm ring-1 ring-background">
      {t("Start here")}
      {/* Caret pointing down at the LLM icon. */}
      <span className="absolute top-full left-2 size-1.5 -translate-y-1 rotate-45 bg-red-500" />
    </span>
  );
}

function NavLinkItem({ item, isActive, showIconFallback }: NavLinkItemProps) {
  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild aria-disabled={item.disabled} tooltip={item.title} isActive={isActive}>
        <Link
          prefetch={false}
          href={item.url}
          target={item.newTab ? "_blank" : undefined}
          rel={item.newTab ? "noreferrer" : undefined}
        >
          <NavLinkIcon item={item} showFallback={showIconFallback} />
          <span>{item.title}</span>
        </Link>
      </SidebarMenuButton>
      {item.id === "approvals" ? (
        <InterceptPendingBadge />
      ) : item.id === "chat" ? (
        <RunningChatsBadge />
      ) : item.id === "llm" ? (
        <ConfigWarningsBadge />
      ) : (
        <NavItemBadge badge={item.badge} />
      )}
      {item.id === "llm" && <StartHereBadge />}
    </SidebarMenuItem>
  );
}

function NavLinkIcon({ item, showFallback }: NavLinkIconProps) {
  const Icon = item.icon;

  if (Icon) {
    return <Icon />;
  }

  if (showFallback) {
    return <CollapsedIconFallback title={item.title} />;
  }

  return null;
}

function NavDropdownItem({ item, isActive, isSubItemActive }: NavDropdownItemProps) {
  const Icon = item.icon;

  return (
    <SidebarMenuItem>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <SidebarMenuButton tooltip={item.title} isActive={isActive} disabled={item.disabled}>
            {Icon ? <Icon /> : <CollapsedIconFallback title={item.title} />}
            <span>{item.title}</span>
          </SidebarMenuButton>
        </DropdownMenuTrigger>

        <DropdownMenuContent side="right" align="start" sideOffset={12} className="w-48">
          <DropdownMenuGroup>
            {item.subItems.map((subItem) => {
              const SubIcon = subItem.icon;

              return (
                <DropdownMenuItem key={subItem.id} asChild disabled={subItem.disabled}>
                  <Link
                    prefetch={false}
                    href={subItem.url}
                    target={subItem.newTab ? "_blank" : undefined}
                    rel={subItem.newTab ? "noreferrer" : undefined}
                    aria-current={isSubItemActive(subItem.url) ? "page" : undefined}
                    className="flex items-center gap-2"
                  >
                    {SubIcon && <SubIcon />}
                    <span>{subItem.title}</span>
                  </Link>
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </SidebarMenuItem>
  );
}

function NavCollapsibleItem({ item, isActive, defaultOpen, isSubItemActive }: NavCollapsibleItemProps) {
  const Icon = item.icon;

  return (
    <Collapsible asChild defaultOpen={defaultOpen} className="group/collapsible">
      <SidebarMenuItem>
        <CollapsibleTrigger asChild>
          <SidebarMenuButton tooltip={item.title} isActive={isActive} disabled={item.disabled}>
            {Icon && <Icon />}
            <span>{item.title}</span>
            <ChevronRight className="ml-auto transition-transform duration-200 group-data-[state=open]/collapsible:rotate-90" />
          </SidebarMenuButton>
        </CollapsibleTrigger>
        <NavItemBadge badge={item.badge} />

        <CollapsibleContent>
          <SidebarMenuSub>
            {item.subItems.map((subItem) => {
              const SubIcon = subItem.icon;

              return (
                <SidebarMenuSubItem key={subItem.id}>
                  <SidebarMenuSubButton
                    asChild
                    aria-disabled={subItem.disabled}
                    isActive={isSubItemActive(subItem.url)}
                  >
                    <Link
                      prefetch={false}
                      href={subItem.url}
                      target={subItem.newTab ? "_blank" : undefined}
                      rel={subItem.newTab ? "noreferrer" : undefined}
                    >
                      {SubIcon && <SubIcon />}
                      <span>{subItem.title}</span>
                    </Link>
                  </SidebarMenuSubButton>
                </SidebarMenuSubItem>
              );
            })}
          </SidebarMenuSub>
        </CollapsibleContent>
      </SidebarMenuItem>
    </Collapsible>
  );
}

function NavItemBadge({ badge }: { badge?: NavBadge }) {
  if (!badge) {
    return null;
  }

  return (
    <SidebarMenuBadge
      className={cn(
        "rounded-sm border capitalize",
        badge === "new" &&
          "border-green-600 text-green-600 peer-hover/menu-button:text-green-600 peer-data-active/menu-button:text-green-600",
        badge === "soon" && "border-muted-foreground text-muted-foreground",
      )}
    >
      {t(badge)}
    </SidebarMenuBadge>
  );
}
