// The signed-in layout: navigation, top bar and content column.
//   Wide screens (900px and up): fixed left sidebar with grouped navigation, sticky top bar, scrolling content.
//   Phones and narrow windows:    top bar with a menu button (slide-in drawer) and a bottom tab bar.
// Only one navigation is rendered at a time, so every item exists once on the page.
// The layout reads three read-only things from WorkspaceData (record count, active share count, the patient's name and email);
// it never calls the server itself. What to do on a tap, a search or a log out is passed in by the caller.
import { useState, type ReactNode } from "react";
import {
  Pressable,
  ScrollView,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { grantState } from "@health-wallet/api";
import { Icon, type IconName } from "./Icon";
import { Field, Pill, useStyles } from "./ui";
import { initialsOf } from "./format";
import { useWorkspaceData } from "./WorkspaceData";
import {
  focusRing,
  fonts,
  radius,
  setThemePreference,
  shadow,
  touchTarget,
  useTheme,
  useThemePreference,
  type Theme,
  type ThemePreference,
} from "./theme";

export interface NavItem {
  key: string;
  label: string;
  icon: IconName;
  accessibilityLabel?: string;
}
export interface NavGroup {
  /** Small heading above the group. The first group (Home) has none. */
  label?: string;
  items: NavItem[];
}
const WIDE = 900;
const TABLET = 768;

export function Logo({ onDark = false }: { onDark?: boolean }) {
  const t = useTheme();
  const styles = useStyles();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <View
        style={{
          width: 34,
          height: 34,
          borderRadius: 10,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: onDark ? t.panelInk : t.brand,
        }}
      >
        {/* The plus sign is drawn from two bars, so the sign-in screen needs no svg. */}
        <View
          aria-hidden
          style={{
            width: 16,
            height: 16,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <View
            style={{
              position: "absolute",
              width: 16,
              height: 2.5,
              borderRadius: 2,
              backgroundColor: onDark ? t.panelBg : t.brandInk,
            }}
          />
          <View
            style={{
              position: "absolute",
              width: 2.5,
              height: 16,
              borderRadius: 2,
              backgroundColor: onDark ? t.panelBg : t.brandInk,
            }}
          />
        </View>
      </View>
      <Text style={[styles.brand, onDark && { color: t.panelInk }]}>
        healthwallet
      </Text>
    </View>
  );
}

function NavLink({
  item,
  active,
  badge,
  onPress,
  collapsed = false,
}: {
  item: NavItem;
  active: boolean;
  badge?: string;
  onPress: () => void;
  collapsed?: boolean;
}) {
  const t = useTheme();
  const colour = active ? t.brandText : t.ink2;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={item.accessibilityLabel ?? item.label}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={(state) => {
        const hovered = (state as { hovered?: boolean }).hovered;
        const focused = (state as { focused?: boolean }).focused;
        return [
          {
            flexDirection: "row" as const,
            alignItems: "center" as const,
            justifyContent: collapsed
              ? ("center" as const)
              : ("flex-start" as const),
            gap: 12,
            minHeight: touchTarget,
            paddingHorizontal: collapsed ? 8 : 12,
            borderRadius: 10,
            backgroundColor: active
              ? t.brandSoft
              : hovered
                ? t.surface2
                : "transparent",
          },
          focused && focusRing(t),
        ];
      }}
    >
      <Icon name={item.icon} size={20} color={colour} />
      {!collapsed && (
        <>
          <Text
            style={{
              flex: 1,
              fontFamily: fonts.body,
              fontSize: 15,
              fontWeight: "600",
              color: colour,
            }}
          >
            {item.label}
          </Text>
          {!!badge && (
            <View
              style={{
                paddingHorizontal: 7,
                paddingVertical: 1,
                borderRadius: 999,
                backgroundColor: active ? t.surface : t.surface3,
              }}
            >
              <Text
                style={{
                  fontFamily: fonts.body,
                  fontSize: 11,
                  fontWeight: "700",
                  color: t.ink2,
                }}
              >
                {badge}
              </Text>
            </View>
          )}
        </>
      )}
    </Pressable>
  );
}

function Navigation({
  groups,
  active,
  onSelect,
  onLogout,
  collapsed = false,
  onToggleCollapse,
}: {
  groups: NavGroup[];
  active: string;
  onSelect: (key: string) => void;
  onLogout: () => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}) {
  const t = useTheme();
  const styles = useStyles();
  const data = useWorkspaceData();
  // Live counts from the lists the app already loaded. A "+" means the server has more than the first page.
  const records = data.documentsReady
    ? data.documents.length + (data.documentsMore ? "+" : "")
    : undefined;
  const shares = data.grantsReady
    ? String(data.grants.filter((g) => grantState(g) === "Active").length)
    : undefined;
  const badges: Record<string, string | undefined> = {
    Records: records,
    Sharing: shares,
  };
  const name = data.profile?.full_name;
  return (
    <View style={{ flex: 1 }}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: collapsed ? "center" : "space-between",
          paddingHorizontal: collapsed ? 0 : 8,
          paddingBottom: 18,
        }}
      >
        {!collapsed && <Logo />}
        {!!onToggleCollapse && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              collapsed ? "Expand sidebar" : "Collapse sidebar"
            }
            onPress={onToggleCollapse}
            style={(state) => [
              {
                width: 40,
                height: 40,
                borderRadius: 10,
                alignItems: "center" as const,
                justifyContent: "center" as const,
                backgroundColor: (state as { hovered?: boolean }).hovered
                  ? t.surface2
                  : "transparent",
              },
            ]}
          >
            <Icon name="sidebar" size={18} color={t.ink2} />
          </Pressable>
        )}
      </View>
      <ScrollView contentContainerStyle={{ gap: 12 }}>
        {groups.map((group, index) => (
          <View key={group.label ?? "home" + index} style={{ gap: 2 }}>
            {!!group.label && !collapsed && (
              <Text
                style={[
                  styles.eyebrow,
                  { paddingHorizontal: 12, paddingBottom: 4, fontSize: 11 },
                ]}
              >
                {group.label}
              </Text>
            )}
            {group.items.map((item) => (
              <NavLink
                key={item.key}
                item={item}
                active={item.key === active}
                badge={badges[item.key]}
                collapsed={collapsed}
                onPress={() => onSelect(item.key)}
              />
            ))}
          </View>
        ))}
      </ScrollView>
      <View style={{ gap: 12, paddingTop: 12 }}>
        {/* Privacy note. States only what the backend design provides: originals are stored privately and shared only by the patient's choice. */}
        {!collapsed && (
          <View
            style={{
              gap: 6,
              padding: 14,
              borderRadius: radius.md,
              backgroundColor: t.brandSoft,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Icon name="shield" size={18} color={t.brandText} />
              <Text style={{ fontFamily: fonts.body, fontSize: 14, fontWeight: "700", color: t.brandText }}>
                Private by design
              </Text>
            </View>
            <Text style={{ fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: t.ink2 }}>
              {data.documentsReady
                ? `${data.documents.length}${data.documentsMore ? "+" : ""} ${data.documents.length === 1 && !data.documentsMore ? "record" : "records"}. Only you decide who sees them.`
                : "Only you decide who sees your records."}
            </Text>
          </View>
        )}
        <View
          style={{
            flexDirection: collapsed ? "column" : "row",
            alignItems: "center",
            gap: 8,
            borderTopWidth: 1,
            borderColor: t.line,
            paddingTop: 12,
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open your profile"
            onPress={() => onSelect("Profile")}
            style={(state) => [
              {
                flex: collapsed ? 0 : 1,
                // Never let the collapsed (column) sidebar squash this button.
                flexShrink: 0,
                minHeight: touchTarget,
                minWidth: 0,
                flexDirection: "row" as const,
                alignItems: "center" as const,
                justifyContent: collapsed
                  ? ("center" as const)
                  : ("flex-start" as const),
                gap: 10,
                padding: 6,
                borderRadius: 10,
                backgroundColor: (state as { hovered?: boolean }).hovered
                  ? t.surface2
                  : "transparent",
              },
            ]}
          >
            <View
              style={{
                width: 38,
                height: 38,
                borderRadius: 19,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: t.brandSoft,
              }}
            >
              <Text
                style={{
                  fontFamily: fonts.body,
                  fontSize: 14,
                  fontWeight: "700",
                  color: t.brandText,
                }}
              >
                {name ? initialsOf(name) : "·"}
              </Text>
            </View>
            {!collapsed && (
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text
                  numberOfLines={1}
                  style={{
                    fontFamily: fonts.body,
                    fontSize: 14,
                    fontWeight: "700",
                    color: t.ink,
                  }}
                >
                  {name ?? "Your account"}
                </Text>
                <Text
                  numberOfLines={1}
                  style={{
                    fontFamily: fonts.body,
                    fontSize: 12.5,
                    color: t.ink3,
                  }}
                >
                  {data.profile?.email ?? ""}
                </Text>
              </View>
            )}
          </Pressable>
          <IconButton name="logout" label="Log out" onPress={onLogout} t={t} />
        </View>
      </View>
    </View>
  );
}

function IconButton({
  name,
  label,
  onPress,
  t,
}: {
  name: IconName;
  label: string;
  onPress: () => void;
  t: Theme;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={(state) => [
        {
          width: touchTarget,
          height: touchTarget,
          borderRadius: radius.md,
          alignItems: "center" as const,
          justifyContent: "center" as const,
          backgroundColor: (state as { hovered?: boolean }).hovered
            ? t.surface2
            : "transparent",
        },
      ]}
    >
      <Icon name={name} size={22} color={t.ink} />
    </Pressable>
  );
}

const NEXT_THEME: Record<ThemePreference, ThemePreference> = { system: "light", light: "dark", dark: "system" };
const THEME_NAME: Record<ThemePreference, string> = { system: "Match device", light: "Light", dark: "Dark" };
const THEME_ICON: Record<ThemePreference, IconName> = { system: "monitor", light: "sun", dark: "moon" };
/** One button that steps through Match device, Light and Dark. A Light or Dark choice is remembered in this browser (see theme.ts); Match device clears it. */
function ThemeButton() {
  const t = useTheme();
  const pref = useThemePreference();
  const next = NEXT_THEME[pref];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Theme: ${THEME_NAME[pref]}. Switch to ${THEME_NAME[next]}`}
      onPress={() => setThemePreference(next)}
      style={(state) => {
        const s = state as { hovered?: boolean; focused?: boolean };
        return [
          {
            width: touchTarget,
            height: touchTarget,
            borderRadius: radius.md,
            borderWidth: 1,
            borderColor: t.line,
            backgroundColor: s.hovered ? t.surface2 : t.surface,
            alignItems: "center" as const,
            justifyContent: "center" as const,
          },
          s.focused && focusRing(t),
        ];
      }}
    >
      <Icon name={THEME_ICON[pref]} size={20} color={t.ink} />
    </Pressable>
  );
}

function TabBar({
  items,
  active,
  onSelect,
}: {
  items: NavItem[];
  active: string;
  onSelect: (key: string) => void;
}) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  // On very narrow screens (< 360px), optimize horizontal padding so touch targets stay >= 44px
  const isNarrow = width < 360;

  return (
    <View
      accessibilityRole="tablist"
      style={{
        backgroundColor: t.surface,
        borderTopWidth: 1,
        borderColor: t.line,
        paddingTop: 6,
        paddingBottom: Math.max(insets.bottom, 6),
        paddingHorizontal: isNarrow ? 2 : 6,
        ...shadow(t, "sm"),
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        {items.map((item) => {
          const on = item.key === active;
          return (
            <Pressable
              key={item.key}
              accessibilityRole="tab"
              accessibilityLabel={item.accessibilityLabel ?? item.label}
              accessibilityState={{ selected: on }}
              onPress={() => onSelect(item.key)}
              style={(state) => {
                const s = state as { hovered?: boolean; pressed?: boolean; focused?: boolean };
                return [
                  {
                    flex: 1,
                    minHeight: touchTarget,
                    minWidth: touchTarget,
                    alignItems: "center" as const,
                    justifyContent: "center" as const,
                    paddingVertical: 4,
                    paddingHorizontal: isNarrow ? 1 : 4,
                    borderRadius: 10,
                    backgroundColor: on
                      ? t.brandSoft
                      : s.hovered || s.pressed
                        ? t.surface2
                        : "transparent",
                    transform: [{ scale: s.pressed ? 0.96 : 1 }],
                  },
                  s.focused && focusRing(t),
                ];
              }}
            >
              <Icon
                name={item.icon}
                size={isNarrow ? 19 : 20}
                color={on ? t.brandText : t.ink2}
              />
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
                style={{
                  fontFamily: fonts.body,
                  fontSize: isNarrow ? 10 : 11,
                  fontWeight: on ? "700" : "600",
                  color: on ? t.brandText : t.ink2,
                  marginTop: 2,
                  textAlign: "center",
                }}
              >
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function SearchBar({ onSearch, compact = false }: { onSearch: (query: string) => void; compact?: boolean }) {
  const [query, setQuery] = useState("");
  return (
    <View style={{ flex: 1, minWidth: 0, maxWidth: compact ? undefined : 440 }}>
      <Field
        label="Search records"
        hideLabel
        placeholder={compact ? "Search records, tests" : "Search records"}
        leadingIcon="search"
        value={query}
        onChange={setQuery}
        onEnter={() => {
          onSearch(query.trim());
          setQuery("");
        }}
      />
    </View>
  );
}

export function AppShell({
  groups,
  tabs,
  active,
  onSelect,
  onSearch,
  onLogout,
  children,
}: {
  groups: NavGroup[];
  /** The few destinations shown in the phone tab bar. The drawer always lists all of them. */
  tabs: NavItem[];
  active: string;
  onSelect: (key: string) => void;
  /** Called when the top search is submitted. */
  onSearch: (query: string) => void;
  onLogout: () => void;
  children: ReactNode;
}) {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const isDesktop = width >= WIDE;
  const isTablet = width >= TABLET && width < WIDE;
  const wide = isDesktop || isTablet;

  const [open, setOpen] = useState(false);
  const [userCollapsed, setUserCollapsed] = useState<boolean | null>(null);
  // Auto-collapse on tablet (768px-899px) by default while allowing manual toggle; expand on desktop (>=900px)
  const collapsed = userCollapsed !== null ? userCollapsed : isTablet;

  const current =
    groups.flatMap((g) => g.items).find((i) => i.key === active)?.label ??
    active;
  const choose = (key: string) => {
    setOpen(false);
    onSelect(key);
  };
  const renderSidebar = (collapsedMode = false) => (
    <Navigation
      groups={groups}
      active={active}
      onSelect={choose}
      onLogout={onLogout}
      collapsed={collapsedMode}
      onToggleCollapse={wide ? () => setUserCollapsed(!collapsed) : undefined}
    />
  );
  return (
    <View style={{ flex: 1, flexDirection: "row", backgroundColor: t.bg }}>
      {wide && (
        <View
          style={{
            width: collapsed ? 72 : isDesktop ? 264 : 240,
            backgroundColor: t.surface,
            borderRightWidth: 1,
            borderColor: t.line,
            paddingTop: 20,
            paddingBottom: 16,
            paddingHorizontal: collapsed ? 8 : 16,
          }}
        >
          {renderSidebar(collapsed)}
        </View>
      )}
      <View style={{ flex: 1, minWidth: 0 }}>
        {/* Top bar: stays in place while the content below scrolls. */}
        <View
          style={{
            paddingHorizontal: wide ? (width >= 1024 ? 28 : 20) : 14,
            paddingVertical: wide ? 10 : 8,
            backgroundColor: t.bg,
            borderBottomWidth: 1,
            borderColor: t.line,
          }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: wide ? 12 : 8,
              minHeight: touchTarget,
            }}
          >
            {!wide && (
              <IconButton
                name="menu"
                label="Open menu"
                onPress={() => setOpen(true)}
                t={t}
              />
            )}
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                flexShrink: 1,
                minWidth: 0,
              }}
            >
              {width >= 1100 && (
                <>
                  <Text
                    style={{
                      fontFamily: fonts.body,
                      fontSize: 14,
                      color: t.ink2,
                    }}
                    numberOfLines={1}
                  >
                    Patient workspace
                  </Text>
                  <Icon name="chevron" size={14} color={t.ink2} />
                </>
              )}
              <Text
                style={{
                  fontFamily: fonts.body,
                  fontSize: 14,
                  fontWeight: "700",
                  color: t.ink,
                }}
                numberOfLines={1}
              >
                {current}
              </Text>
            </View>
            <View style={{ flex: 1 }} />
            {wide && <SearchBar onSearch={onSearch} />}
            {!wide && (
              <IconButton name="search" label="Search records" onPress={() => onSearch("")} t={t} />
            )}
            <ThemeButton />
            {wide && (
              <View style={{ alignSelf: "center", flexShrink: 0 }}>
                <Pill tone="high">Development</Pill>
              </View>
            )}
          </View>
        </View>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            padding: wide ? (width >= 1024 ? 28 : 20) : 16,
            paddingTop: wide ? 20 : 14,
            paddingBottom: wide ? 40 : 24,
          }}
        >
          <View
            role="main"
            style={{
              width: "100%",
              maxWidth: width >= 1800 ? 1760 : 1360,
              alignSelf: "center",
              gap: 18,
            }}
          >
            {children}
          </View>
        </ScrollView>
        {!wide && <TabBar items={tabs} active={active} onSelect={choose} />}
      </View>
      {!wide && open && (
        <View
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            left: 0,
            right: 0,
            flexDirection: "row",
            zIndex: 50,
          }}
        >
          <View
            accessibilityViewIsModal
            style={{
              width: "86%",
              maxWidth: 300,
              backgroundColor: t.surface,
              paddingTop: 20,
              paddingBottom: 16,
              paddingHorizontal: 16,
              ...shadow(t, "lg"),
            }}
          >
            {renderSidebar(false)}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close menu"
            onPress={() => setOpen(false)}
            style={{ flex: 1, backgroundColor: t.scrim }}
          />
        </View>
      )}
    </View>
  );
}
