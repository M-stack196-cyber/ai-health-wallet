// The signed-in layout. It only arranges the screen (navigation, top bar, content column); it does not load data,
// call the server or know anything about sessions. The caller passes in what to show and what to do.
//   Wide screens (900px and up): fixed left sidebar with grouped navigation, sticky top bar, scrolling content.
//   Phones and narrow windows:    top bar with a menu button (slide-in drawer) and a bottom tab bar.
// Only one navigation is rendered at a time, so every item exists once on the page.
import { useState, type ReactNode } from "react";
import {
  Pressable,
  ScrollView,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { Icon, type IconName } from "./Icon";
import { Pill, useStyles } from "./ui";
import {
  focusRing,
  fonts,
  radius,
  shadow,
  useTheme,
  type Theme,
} from "./theme";

export interface NavItem {
  key: string;
  label: string;
  icon: IconName;
}
export interface NavGroup {
  label: string;
  items: NavItem[];
}
const WIDE = 900;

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
  onPress,
}: {
  item: NavItem;
  active: boolean;
  onPress: () => void;
}) {
  const t = useTheme();
  const colour = active ? t.brandText : t.ink2;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={item.label}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={(state) => {
        const hovered = (state as { hovered?: boolean }).hovered;
        const focused = (state as { focused?: boolean }).focused;
        return [
          {
            flexDirection: "row" as const,
            alignItems: "center" as const,
            gap: 12,
            minHeight: 44,
            paddingHorizontal: 12,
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
      <Text
        style={{
          fontFamily: fonts.body,
          fontSize: 15,
          fontWeight: "600",
          color: colour,
        }}
      >
        {item.label}
      </Text>
    </Pressable>
  );
}

function Navigation({
  groups,
  active,
  onSelect,
  onLogout,
}: {
  groups: NavGroup[];
  active: string;
  onSelect: (key: string) => void;
  onLogout: () => void;
}) {
  const t = useTheme();
  const styles = useStyles();
  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingHorizontal: 8, paddingBottom: 18 }}>
        <Logo />
      </View>
      <ScrollView contentContainerStyle={{ gap: 12 }}>
        {groups.map((group) => (
          <View key={group.label} style={{ gap: 2 }}>
            <Text
              style={[
                styles.eyebrow,
                { paddingHorizontal: 12, paddingBottom: 4, fontSize: 11 },
              ]}
            >
              {group.label}
            </Text>
            {group.items.map((item) => (
              <NavLink
                key={item.key}
                item={item}
                active={item.key === active}
                onPress={() => onSelect(item.key)}
              />
            ))}
          </View>
        ))}
      </ScrollView>
      <View style={{ borderTopWidth: 1, borderColor: t.line, paddingTop: 12 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Log out"
          onPress={onLogout}
          style={(state) => [
            {
              flexDirection: "row" as const,
              alignItems: "center" as const,
              gap: 12,
              minHeight: 44,
              paddingHorizontal: 12,
              borderRadius: 10,
              backgroundColor: (state as { hovered?: boolean }).hovered
                ? t.surface2
                : "transparent",
            },
          ]}
        >
          <Icon name="logout" size={20} color={t.ink2} />
          <Text
            style={{
              fontFamily: fonts.body,
              fontSize: 15,
              fontWeight: "600",
              color: t.ink2,
            }}
          >
            Log out
          </Text>
        </Pressable>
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
          width: 44,
          height: 44,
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
  return (
    <View
      accessibilityRole="tablist"
      style={{
        flexDirection: "row",
        backgroundColor: t.surface,
        borderTopWidth: 1,
        borderColor: t.line,
        padding: 6,
        gap: 4,
      }}
    >
      {items.map((item) => {
        const on = item.key === active;
        return (
          <Pressable
            key={item.key}
            accessibilityRole="tab"
            accessibilityLabel={item.label}
            accessibilityState={{ selected: on }}
            onPress={() => onSelect(item.key)}
            style={{
              flex: 1,
              minHeight: 52,
              alignItems: "center",
              justifyContent: "center",
              gap: 2,
              borderRadius: 10,
              backgroundColor: on ? t.brandSoft : "transparent",
            }}
          >
            <Icon
              name={item.icon}
              size={20}
              color={on ? t.brandText : t.ink2}
            />
            <Text
              numberOfLines={1}
              style={{
                fontFamily: fonts.body,
                fontSize: 11,
                fontWeight: "700",
                color: on ? t.brandText : t.ink2,
              }}
            >
              {item.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function AppShell({
  groups,
  tabs,
  active,
  onSelect,
  onLogout,
  children,
}: {
  groups: NavGroup[];
  /** The few destinations shown in the phone tab bar. The drawer always lists all of them. */
  tabs: NavItem[];
  active: string;
  onSelect: (key: string) => void;
  onLogout: () => void;
  children: ReactNode;
}) {
  const t = useTheme();
  const wide = useWindowDimensions().width >= WIDE;
  const [open, setOpen] = useState(false);
  const current =
    groups.flatMap((g) => g.items).find((i) => i.key === active)?.label ??
    active;
  const choose = (key: string) => {
    setOpen(false);
    onSelect(key);
  };
  const sidebar = (
    <Navigation
      groups={groups}
      active={active}
      onSelect={choose}
      onLogout={onLogout}
    />
  );
  return (
    <View style={{ flex: 1, flexDirection: "row", backgroundColor: t.bg }}>
      {wide && (
        <View
          style={{
            width: 264,
            backgroundColor: t.surface,
            borderRightWidth: 1,
            borderColor: t.line,
            paddingTop: 20,
            paddingBottom: 16,
            paddingHorizontal: 16,
          }}
        >
          {sidebar}
        </View>
      )}
      <View style={{ flex: 1, minWidth: 0 }}>
        {/* Top bar: stays in place while the content below scrolls. */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
            minHeight: 64,
            paddingHorizontal: wide ? 28 : 12,
            backgroundColor: t.bg,
            borderBottomWidth: 1,
            borderColor: t.line,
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
          <Text
            style={{
              fontFamily: fonts.body,
              fontSize: 14,
              color: t.ink3,
              flexShrink: 1,
            }}
            numberOfLines={1}
          >
            HealthWallet /{" "}
            <Text style={{ fontWeight: "700", color: t.ink }}>{current}</Text>
          </Text>
          <View style={{ flex: 1 }} />
          <View style={{ alignSelf: "center" }}>
            <Pill tone="high">Development</Pill>
          </View>
        </View>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            padding: wide ? 28 : 16,
            paddingBottom: wide ? 40 : 24,
          }}
        >
          <View
            role="main"
            style={{
              width: "100%",
              maxWidth: 1240,
              alignSelf: "center",
              gap: 14,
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
            {sidebar}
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
