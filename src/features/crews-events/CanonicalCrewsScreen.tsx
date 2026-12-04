import { useLanguage } from '@/src/i18n/language';
import { useReducedMotion } from 'react-native-reanimated';
import { NoxaMotionPressable } from '@/src/components/ui/NoxaMotionPressable';
import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  NoxaButton,
  NoxaDetailReveal,
  NoxaPressableSurface,
  NoxaRootHeader,
  NoxaScreen,
  NoxaSegmentedControl,
  NoxaSurface,
} from "@/src/components/ui";
import { useResponsive } from "@/src/hooks/useResponsive";
import {
  CanonicalArtwork,
  CanonicalAvatarStack,
  CanonicalPill,
  CanonicalPrimaryButton,
  CanonicalSectionHeader,
  initials,
  type CanonicalProfile,
} from "@/src/features/crews-events/CanonicalPrimitives";
import { getCurrentSessionUser, supabase } from "@/src/lib/supabase";
import { geometry, colors, radius, spacing, typography } from "@/src/theme";

type CrewRole = "owner" | "admin" | "member";
type JoinPolicy = "open" | "approval" | "invite_only";
type CrewFilter = "mine" | "discover";

type CrewRow = {
  id: string;
  owner_id: string;
  name: string;
  description: string | null;
  city: string | null;
  logo_url: string | null;
  cover_image_url: string | null;
  is_public: boolean;
  join_policy: JoinPolicy;
  created_at: string;
  profiles?:
    | { display_name: string | null; username: string | null }
    | { display_name: string | null; username: string | null }[]
    | null;
};

type CrewMemberRow = {
  crew_id: string;
  user_id: string;
  role: CrewRole;
};

type JoinRequestRow = {
  id: string;
  crew_id: string;
  user_id: string;
  status: string;
};

type CrewEvent = {
  id: string;
  crew_id: string | null;
  title: string;
  location_name: string;
  starts_at: string;
  cover_image_url: string | null;
};

type Crew = CrewRow & {
  ownerName: string;
  memberCount: number | null;
  currentUserRole: CrewRole | null;
  isCurrentUserMember: boolean;
  pendingJoinRequestId: string | null;
  relationshipKnown: boolean;
};

function getOwnerName(row: CrewRow) {
  const relation = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
  return relation?.display_name || relation?.username || "NOXA driver";
}

function formatDrive(value: string, locale: string) {
  return new Intl.DateTimeFormat(locale, {
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

function CrewLogo({ crew, size = 42 }: { crew: Crew; size?: number }) {
  if (crew.logo_url) {
    return (
      <Image
        source={{ uri: crew.logo_url }}
        style={{ width: size, height: size, borderRadius: size / 2 }}
      />
    );
  }

  return (
    <View
      style={[
        styles.logoFallback,
        { width: size, height: size, borderRadius: size / 2 },
      ]}
    >
      <Text style={styles.logoFallbackText}>{initials(crew.name)}</Text>
    </View>
  );
}

function actionLabel(crew: Crew) {
  if (!crew.relationshipKnown) return "VIEW CREW";
  if (crew.currentUserRole === "owner") return "OWNER";
  if (crew.isCurrentUserMember) return "JOINED";
  if (crew.pendingJoinRequestId) return "REQUESTED";
  if (!crew.is_public || crew.join_policy === "invite_only") return "INVITE ONLY";
  if (crew.join_policy === "approval") return "REQUEST";
  return "JOIN";
}

function CrewFilterControl({
  value,
  myCount,
  discoverCount,
  onChange,
}: {
  value: CrewFilter;
  myCount?: number;
  discoverCount?: number;
  onChange: (value: CrewFilter) => void;
}) {
  const { t } = useLanguage();
  return (
    <NoxaSegmentedControl
      accessibilityLabel={t("Crew view")}
      onChange={onChange}
      options={[
        { value: "mine", label: t("YOUR CREWS"), count: myCount },
        { value: "discover", label: t("DISCOVER"), count: discoverCount },
      ]}
      value={value}
    />
  );
}

function HeroCrew({
  crew,
  event,
  busy,
  onAction,
}: {
  crew: Crew;
  event: CrewEvent | null;
  busy: boolean;
  onAction: (crew: Crew) => void;
}) {
  const { t, locale } = useLanguage();
  const label = actionLabel(crew);
  const canAction = !["OWNER", "INVITE ONLY"].includes(label);
  const artworkUri = crew.cover_image_url || event?.cover_image_url || null;

  return (
    <NoxaPressableSurface
      accessibilityLabel={`Open ${crew.name}`}
      accessibilityRole="button"
      contentStyle={styles.heroCard}
      maskChildren
      onPress={() =>
        router.push({ pathname: "/crew/[id]", params: { id: crew.id } })
      }
      outsideFill={colors.background}>
      <CanonicalArtwork
        uri={artworkUri}
        style={styles.heroArtwork}
        imageStyle={styles.heroArtworkImage}
        icon="people-outline"
      >
        <View style={styles.heroShadeTop} />
        <View style={styles.heroShadeBottom} />

        <View style={styles.heroTopRow}>
          <CanonicalPill
            label={crew.isCurrentUserMember ? t("YOUR CREW") : t("DISCOVER")}
            tone={event ? "accent" : "neutral"}
          />
          <View style={styles.heroMenuButton}>
            <Ionicons name="ellipsis-horizontal" size={18} color={colors.text} />
          </View>
        </View>

        <View style={styles.heroCopy}>
          <View style={styles.heroIdentity}>
            <CrewLogo crew={crew} size={46} />
            <View style={styles.heroNameBlock}>
              <Text numberOfLines={1} style={styles.heroTitle}>
                {crew.name.toUpperCase()}
              </Text>
              <Text numberOfLines={1} style={styles.heroMeta}>
                {(crew.city || "NOXA").toUpperCase()}{crew.memberCount === null ? " · CREW" : " · " + t("{count} members", { count: String(crew.memberCount) })}
              </Text>
            </View>
          </View>

          {event ? (
            <Text numberOfLines={1} style={styles.heroSignal}>
              {t("NEXT:")} {event.title.toUpperCase()} · {formatDrive(event.starts_at, locale)}
            </Text>
          ) : null}

          <View style={styles.heroFooter}>
            <View style={styles.organizerBlock}>
              <Text style={styles.organizerEyebrow}>{t("ORGANIZER")}</Text>
              <Text numberOfLines={1} style={styles.organizerName}>
                {crew.ownerName}
              </Text>
            </View>
            <View style={styles.heroActionArea}>
              {crew.memberCount !== null ? <CanonicalAvatarStack total={crew.memberCount} max={3} size={27} /> : null}
              <CanonicalPrimaryButton
                compact
                disabled={!canAction || busy}
                loading={busy}
                label={t(label)}
                variant={crew.isCurrentUserMember ? "surface" : "accent"}
                onPress={() => onAction(crew)}
              />
            </View>
          </View>
        </View>
      </CanonicalArtwork>
    </NoxaPressableSurface>
  );
}

function CompactCrewCard({ crew, event }: { crew: Crew; event?: CrewEvent }) {
  const { t } = useLanguage();
  return (
    <NoxaPressableSurface
      accessibilityLabel={`Open ${crew.name}`}
      accessibilityRole="button"
      contentStyle={styles.compactCard}
      maskChildren
      onPress={() =>
        router.push({ pathname: "/crew/[id]", params: { id: crew.id } })
      }
      outsideFill={colors.background}>
      <CanonicalArtwork
        uri={crew.cover_image_url || event?.cover_image_url}
        style={styles.compactArtwork}
        imageStyle={styles.compactArtworkImage}
        icon="car-sport-outline"
      >
        <View style={styles.compactShade} />
        <View style={styles.compactTop}>
          <CanonicalPill
            label={crew.isCurrentUserMember ? t("YOURS") : t("DISCOVER")}
          />
          {crew.memberCount !== null ? <Text style={styles.compactMemberCount}>{crew.memberCount}</Text> : null}
        </View>
        <View style={styles.compactBottom}>
          <CrewLogo crew={crew} size={34} />
          <View style={styles.compactCopy}>
            <Text numberOfLines={1} style={styles.compactTitle}>
              {crew.name.toUpperCase()}
            </Text>
            <Text numberOfLines={1} style={styles.compactMeta}>
              {crew.city || "NOXA"} · {crew.ownerName}
            </Text>
          </View>
        </View>
      </CanonicalArtwork>
    </NoxaPressableSurface>
  );
}

function UpcomingDrive({ event, crew }: { event: CrewEvent; crew?: Crew }) {
  const { t, locale } = useLanguage();
  const date = new Date(event.starts_at);
  const day = new Intl.DateTimeFormat(locale, { day: "2-digit" }).format(date);
  const month = new Intl.DateTimeFormat(locale, { month: "short" })
    .format(date)
    .replace(".", "")
    .toUpperCase();

  return (
    <NoxaPressableSurface
      accessibilityLabel={`Open ${event.title}`}
      accessibilityRole="button"
      contentStyle={styles.driveCard}
      onPress={() =>
        router.push({ pathname: "/event-details", params: { id: event.id } })
      }>
      <View style={styles.dateTile}>
        <Text style={styles.dateDay}>{day}</Text>
        <Text style={styles.dateMonth}>{month}</Text>
      </View>
      <View style={styles.driveCopy}>
        <Text style={styles.driveEyebrow}>{t("UPCOMING FROM YOUR CREW")}</Text>
        <Text numberOfLines={1} style={styles.driveTitle}>
          {event.title.toUpperCase()}
        </Text>
        <Text numberOfLines={1} style={styles.driveMeta}>
          {formatDrive(event.starts_at, locale)} · {event.location_name}
        </Text>
        <Text numberOfLines={1} style={styles.driveSignal}>
          {crew ? t("Hosted by {name}", { name: crew.name }) : t("Crew members are invited")}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={colors.textQuiet} />
    </NoxaPressableSurface>
  );
}

function CreateCrewModal({
  visible,
  creating,
  onClose,
  onSubmit,
}: {
  visible: boolean;
  creating: boolean;
  onClose: () => void;
  onSubmit: (input: {
    name: string;
    city: string;
    description: string;
    isPublic: boolean;
    joinPolicy: JoinPolicy;
  }) => void;
}) {
  const { t } = useLanguage();
  const reduceMotion = useReducedMotion();
  const insets = useSafeAreaInsets();
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [description, setDescription] = useState("");
  const [isPublic, setIsPublic] = useState(true);
  const [joinPolicy, setJoinPolicy] = useState<JoinPolicy>("approval");

  const close = () => {
    if (creating) return;
    setName("");
    setCity("");
    setDescription("");
    setIsPublic(true);
    setJoinPolicy("approval");
    onClose();
  };

  return (
    <Modal
      animationType={reduceMotion ? "none" : "slide"}
      presentationStyle="fullScreen"
      visible={visible}
      onRequestClose={close}
    >
      <View style={styles.modalScreen}>
        <View
          style={[
            styles.modalHeader,
            { height: 58 + insets.top, paddingTop: insets.top },
          ]}
        >
          <NoxaMotionPressable
            accessibilityLabel={t("Close")}
            accessibilityRole="button"
            onPress={close}
            style={styles.iconButton}
          >
            <Ionicons name="chevron-back" size={22} color={colors.text} />
          </NoxaMotionPressable>
          <Text style={styles.modalTitle}>{t("CREATE CREW")}</Text>
          <View style={styles.iconButton} />
        </View>

        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.modalContent}
        >
          <CanonicalArtwork style={styles.previewCard} icon="people-outline">
            <View style={styles.previewShade} />
            <View style={styles.previewCopy}>
              <View style={styles.previewLogo}>
                <Text style={styles.previewLogoText}>
                  {initials(name || "NOXA")}
                </Text>
              </View>
              <View>
                <Text numberOfLines={1} style={styles.previewTitle}>
                  {(name || t("YOUR CREW")).toUpperCase()}
                </Text>
                <Text style={styles.previewMeta}>
                  {(city || t("YOUR CITY")).toUpperCase()}
                </Text>
              </View>
            </View>
          </CanonicalArtwork>

          <View style={styles.field}>
            <Text style={styles.fieldLabel}>{t("CREW NAME")}</Text>
            <TextInput
              autoCapitalize="words"
              maxLength={60}
              onChangeText={setName}
              placeholder="Apex Collective"
              placeholderTextColor={colors.textQuiet}
              selectionColor={colors.primary}
              style={styles.input}
              value={name}
            />
          </View>

          <View style={styles.field}>
            <Text style={styles.fieldLabel}>{t("CITY")}</Text>
            <TextInput
              autoCapitalize="words"
              maxLength={80}
              onChangeText={setCity}
              placeholder="Thessaloniki"
              placeholderTextColor={colors.textQuiet}
              selectionColor={colors.primary}
              style={styles.input}
              value={city}
            />
          </View>

          <View style={styles.field}>
            <Text style={styles.fieldLabel}>{t("DESCRIPTION")}</Text>
            <TextInput
              maxLength={500}
              multiline
              onChangeText={setDescription}
              placeholder={t("What brings your crew together?")}
              placeholderTextColor={colors.textQuiet}
              selectionColor={colors.primary}
              style={[styles.input, styles.textArea]}
              value={description}
            />
          </View>

          <View style={styles.field}>
            <Text style={styles.fieldLabel}>{t("ACCESS")}</Text>
            <View style={styles.optionRow}>
              {[
                { label: t("PUBLIC"), value: true },
                { label: t("PRIVATE"), value: false },
              ].map((option) => (
                <NoxaMotionPressable
                  key={option.label}
                  accessibilityRole="button"
                  accessibilityState={{ selected: option.value === isPublic }}
                  onPress={() => setIsPublic(option.value)}
                  style={[
                    styles.option,
                    option.value === isPublic && styles.optionActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.optionText,
                      option.value === isPublic && styles.optionTextActive,
                    ]}
                  >
                    {option.label}
                  </Text>
                </NoxaMotionPressable>
              ))}
            </View>
          </View>

          {isPublic ? (
            <View style={styles.field}>
              <Text style={styles.fieldLabel}>{t("JOIN POLICY")}</Text>
              <View style={styles.optionRow}>
                {[
                  { label: t("OPEN"), value: "open" as JoinPolicy },
                  { label: t("APPROVAL"), value: "approval" as JoinPolicy },
                  { label: t("INVITE"), value: "invite_only" as JoinPolicy },
                ].map((option) => (
                  <NoxaMotionPressable
                    key={option.value}
                    accessibilityRole="button"
                    accessibilityState={{ selected: option.value === joinPolicy }}
                    onPress={() => setJoinPolicy(option.value)}
                    style={[
                      styles.option,
                      option.value === joinPolicy && styles.optionActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.optionText,
                        option.value === joinPolicy && styles.optionTextActive,
                      ]}
                    >
                      {option.label}
                    </Text>
                  </NoxaMotionPressable>
                ))}
              </View>
            </View>
          ) : null}
        </ScrollView>

        <View
          style={[
            styles.modalFooter,
            { paddingBottom: Math.max(spacing.xl, insets.bottom) },
          ]}
        >
          <CanonicalPrimaryButton
            disabled={name.trim().length < 2 || creating}
            loading={creating}
            label={t("CREATE CREW")}
            onPress={() =>
              onSubmit({
                name,
                city,
                description,
                isPublic,
                joinPolicy: isPublic ? joinPolicy : "invite_only",
              })
            }
          />
        </View>
      </View>
    </Modal>
  );
}

export default function CanonicalCrewsScreen() {
  const { t } = useLanguage();
  const { gutter } = useResponsive();
  const [crews, setCrews] = useState<Crew[]>([]);
  const [events, setEvents] = useState<CrewEvent[]>([]);
  const [profiles, setProfiles] = useState<CanonicalProfile[]>([]);
  const [userId, setUserId] = useState<string | null>(null);
  const [filter, setFilter] = useState<CrewFilter>("discover");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyCrewId, setBusyCrewId] = useState<string | null>(null);
  const [createVisible, setCreateVisible] = useState(false);
  const [creating, setCreating] = useState(false);
  const hasLoadedRef = useRef(false);
  const loadVersionRef = useRef(0);
  const filterDecisionRef = useRef(false);

  const chooseFilter = useCallback((value: CrewFilter) => {
    filterDecisionRef.current = true;
    setFilter(value);
  }, []);

  const load = useCallback(async (showSpinner = true) => {
    const version = ++loadVersionRef.current;
    const isCurrent = () => loadVersionRef.current === version;
    if (showSpinner) setLoading(true);
    setError(null);

    const currentUserId = (await getCurrentSessionUser())?.id ?? null;
    if (!isCurrent()) return;
    setUserId(currentUserId);

    const crewsResult = await supabase
      .from("crews")
      .select(
        "id,owner_id,name,description,city,logo_url,cover_image_url,is_public,join_policy,created_at,profiles:owner_id(display_name,username)",
      )
      .order("created_at", { ascending: false });

    if (!isCurrent()) return;
    if (crewsResult.error) {
      setError(crewsResult.error.message);
      setLoading(false);
      setRefreshing(false);
      hasLoadedRef.current = true;
      return;
    }

    const rows = (crewsResult.data ?? []) as CrewRow[];
    const baseModels = rows.map((row) => ({
      ...row,
      ownerName: getOwnerName(row),
      memberCount: null,
      currentUserRole: null,
      isCurrentUserMember: false,
      pendingJoinRequestId: null,
      relationshipKnown: false,
    } satisfies Crew));

    setCrews(baseModels);
    setEvents([]);
    setProfiles([]);
    setFilter("discover");
    setLoading(false);
    setRefreshing(false);
    hasLoadedRef.current = true;

    if (rows.length === 0) return;

    const requestsQuery = currentUserId
      ? supabase
          .from("crew_join_requests")
          .select("id,crew_id,user_id,status")
          .eq("user_id", currentUserId)
          .eq("status", "pending")
      : Promise.resolve({ data: [], error: null });

    void Promise.all([
      supabase.from("crew_members").select("crew_id,user_id,role"),
      requestsQuery,
      supabase
        .from("events")
        .select("id,crew_id,title,location_name,starts_at,cover_image_url")
        .not("crew_id", "is", null)
        .eq("status", "scheduled")
        .gte("starts_at", new Date().toISOString())
        .order("starts_at", { ascending: true })
        .limit(8),
      supabase
        .from("profiles")
        .select("id,display_name,username,avatar_url")
        .limit(8),
    ]).then(([membersResult, requestsResult, eventsResult, profilesResult]) => {
      if (!isCurrent()) return;
      const memberRows = membersResult.error
        ? []
        : ((membersResult.data ?? []) as CrewMemberRow[]);
      const requestRows = requestsResult.error
        ? []
        : ((requestsResult.data ?? []) as JoinRequestRow[]);
      const memberCount = new Map<string, number>();
      const roleByCrew = new Map<string, CrewRole>();

      for (const member of memberRows) {
        memberCount.set(member.crew_id, (memberCount.get(member.crew_id) ?? 0) + 1);
        if (member.user_id === currentUserId) {
          roleByCrew.set(member.crew_id, member.role);
        }
      }

      const requestByCrew = new Map(
        requestRows.map((request) => [request.crew_id, request.id]),
      );
      const models = rows.map((row) => {
        const role = roleByCrew.get(row.id) ?? null;
        return {
          ...row,
          ownerName: getOwnerName(row),
          memberCount: membersResult.error ? null : memberCount.get(row.id) ?? 0,
          currentUserRole: role,
          isCurrentUserMember: role !== null,
          pendingJoinRequestId: requestByCrew.get(row.id) ?? null,
          relationshipKnown: !membersResult.error && !requestsResult.error,
        } satisfies Crew;
      });

      setCrews(models);
      if (!eventsResult.error) setEvents((eventsResult.data ?? []) as CrewEvent[]);
      if (!profilesResult.error) {
        setProfiles((profilesResult.data ?? []) as CanonicalProfile[]);
      }
      if (!filterDecisionRef.current && models.every((crew) => crew.relationshipKnown)) {
        filterDecisionRef.current = true;
        setFilter(models.some((crew) => crew.isCurrentUserMember) ? "mine" : "discover");
      }
    }).catch(() => { /* Keep the usable base crews when optional context is unavailable. */ });
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load(!hasLoadedRef.current);
      return () => { loadVersionRef.current += 1; };
    }, [load]),
  );

  const myCrews = crews.filter((crew) => crew.isCurrentUserMember);
  const discovery = crews.filter((crew) => !crew.isCurrentUserMember);
  const visibleCrews = filter === "mine" ? myCrews : discovery;
  const hero = visibleCrews[0] ?? null;
  const secondaryCrews = visibleCrews.slice(1, 5);
  const nextEvent =
    filter === "mine"
      ? events.find((event) => myCrews.some((crew) => crew.id === event.crew_id)) ?? null
      : null;
  const nextEventCrew = nextEvent
    ? crews.find((crew) => crew.id === nextEvent.crew_id)
    : undefined;

  const eventForCrew = useCallback(
    (crewId: string) => events.find((event) => event.crew_id === crewId),
    [events],
  );

  const handleAction = useCallback(
    async (crew: Crew) => {
      if (!userId || busyCrewId) return;
      if (!crew.relationshipKnown) {
        router.push({ pathname: "/crew/[id]", params: { id: crew.id } });
        return;
      }
      const label = actionLabel(crew);

      if (label === "JOINED") {
        Alert.alert(t("Leave crew?"), t("Leave {name}?", { name: crew.name }), [
          { text: t("Cancel"), style: "cancel" },
          {
            text: t("Leave"),
            style: "destructive",
            onPress: async () => {
              setBusyCrewId(crew.id);
              const { error: leaveError } = await supabase
                .from("crew_members")
                .delete()
                .eq("crew_id", crew.id)
                .eq("user_id", userId);
              if (leaveError) setError(leaveError.message);
              else await load(false);
              setBusyCrewId(null);
            },
          },
        ]);
        return;
      }

      setBusyCrewId(crew.id);
      setError(null);

      if (label === "REQUESTED" && crew.pendingJoinRequestId) {
        const { error: cancelError } = await supabase
          .from("crew_join_requests")
          .delete()
          .eq("id", crew.pendingJoinRequestId);
        if (cancelError) setError(cancelError.message);
      } else if (crew.join_policy === "approval") {
        const { error: requestError } = await supabase
          .from("crew_join_requests")
          .insert({ crew_id: crew.id, user_id: userId, status: "pending" });
        if (requestError) setError(requestError.message);
      } else if (crew.join_policy === "open" && crew.is_public) {
        const { error: joinError } = await supabase
          .from("crew_members")
          .insert({ crew_id: crew.id, user_id: userId, role: "member" });
        if (joinError) setError(joinError.message);
      }

      await load(false);
      setBusyCrewId(null);
    },
    [busyCrewId, load, t, userId],
  );

  const createCrew = useCallback(
    async (input: {
      name: string;
      city: string;
      description: string;
      isPublic: boolean;
      joinPolicy: JoinPolicy;
    }) => {
      if (!userId || creating) return;
      setCreating(true);
      setError(null);

      const { data, error: createError } = await supabase
        .from("crews")
        .insert({
          owner_id: userId,
          name: input.name.trim(),
          city: input.city.trim() || null,
          description: input.description.trim() || null,
          is_public: input.isPublic,
          join_policy: input.joinPolicy,
        })
        .select("id")
        .single();

      if (createError) {
        setError(createError.message);
        setCreating(false);
        return;
      }

      // Production Supabase creates the owner membership atomically in the
      // noxa_insert_crew_owner_membership_trigger attached to public.crews.
      setCreateVisible(false);
      setFilter("mine");
      await load(false);
      router.push({ pathname: "/crew/[id]", params: { id: data.id } });
      setCreating(false);
    },
    [creating, load, userId],
  );

  const content = useMemo(() => {
    if (loading) {
      return (
        <NoxaSurface style={styles.stateCard}>
          <ActivityIndicator color={colors.primary} />
          <Text style={styles.stateText}>{t("Loading crews…")}</Text>
        </NoxaSurface>
      );
    }

    if (!hero) {
      return (
        <NoxaSurface style={styles.stateCard}>
          <Ionicons name="people-outline" size={36} color={colors.primary} />
          <Text style={styles.stateTitle}>
            {filter === "mine" ? t("No crews yet") : t("No crews to discover yet")}
          </Text>
          <Text style={styles.stateText}>
            {filter === "mine"
              ? t("Create a crew or discover a community that matches your road.")
              : t("New public crews will appear here when drivers create them.")}
          </Text>
          <CanonicalPrimaryButton
            label={filter === "mine" ? t("CREATE CREW") : t("REFRESH")}
            variant={filter === "mine" ? "accent" : "surface"}
            onPress={() =>
              filter === "mine" ? setCreateVisible(true) : void load(false)
            }
          />
        </NoxaSurface>
      );
    }

    return (
      <>
        <HeroCrew
          busy={busyCrewId === hero.id}
          crew={hero}
          event={eventForCrew(hero.id) ?? null}
          onAction={handleAction}
        />

        {secondaryCrews.length ? (
          <>
            <CanonicalSectionHeader
              title={filter === "mine" ? t("MORE OF YOUR CREWS") : t("ACTIVE NEAR YOU")}
            />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.horizontalList}
            >
              {secondaryCrews.map((crew) => (
                <CompactCrewCard
                  key={crew.id}
                  crew={crew}
                  event={eventForCrew(crew.id)}
                />
              ))}
            </ScrollView>
          </>
        ) : null}

        {nextEvent ? (
          <UpcomingDrive event={nextEvent} crew={nextEventCrew} />
        ) : null}

        <View style={styles.peopleStrip}>
          <View style={styles.peopleCopy}>
            <Text style={styles.peopleEyebrow}>
              {filter === "mine" ? t("YOUR COMMUNITY") : t("COMMUNITY")}
            </Text>
            <Text style={styles.peopleText}>
              {filter === "mine"
                ? t("{count} crews connected to your garage", { count: String(myCrews.length) })
                : t("{count} public crews to discover", { count: String(discovery.length) })}
            </Text>
          </View>
          <CanonicalAvatarStack
            profiles={profiles}
            total={profiles.length}
            max={4}
            size={30}
          />
        </View>
      </>
    );
  }, [
    t,
    busyCrewId,
    discovery.length,
    eventForCrew,
    filter,
    handleAction,
    hero,
    load,
    loading,
    myCrews.length,
    nextEvent,
    nextEventCrew,
    profiles,
    secondaryCrews,
  ]);

  return (
    <NoxaScreen padded={false}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.content, { paddingHorizontal: gutter }]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={colors.primary}
            onRefresh={() => {
              setRefreshing(true);
              void load(false);
            }}
          />
        }
      >
        <NoxaRootHeader
          actions={
            <NoxaButton
              accessibilityLabel={t("Create crew")}
              leadingIcon={<Ionicons name="add" size={16} color={colors.text} />}
              onPress={() => setCreateVisible(true)}
              size="sm"
              title={t("CREATE")}
              variant="secondary"
            />
          }
          subtitle={t("Find your people. Drive together.")}
          title={t("CREWS")}
        />

        <CrewFilterControl
          discoverCount={!loading && crews.every((crew) => crew.relationshipKnown) ? discovery.length : undefined}
          myCount={!loading && crews.every((crew) => crew.relationshipKnown) ? myCrews.length : undefined}
          onChange={chooseFilter}
          value={filter}
        />

        {error ? (
          <NoxaPressableSurface
            accessibilityRole="button"
            contentStyle={styles.errorBanner}
            onPress={() => setError(null)}>
            <Ionicons
              name="alert-circle-outline"
              size={16}
              color={colors.primaryHover}
            />
            <Text numberOfLines={2} style={styles.errorText}>
              {error}
            </Text>
          </NoxaPressableSurface>
        ) : null}

        <NoxaDetailReveal key={`${filter}:${loading ? "loading" : hero ? "ready" : "empty"}`} style={styles.contentStage}>
          {content}
        </NoxaDetailReveal>
      </ScrollView>

      <CreateCrewModal
        creating={creating}
        onClose={() => setCreateVisible(false)}
        onSubmit={createCrew}
        visible={createVisible}
      />
    </NoxaScreen>
  );
}

const styles = StyleSheet.create({
  contentStage: { gap: spacing.lg },
  content: {
    paddingHorizontal: 0,
    paddingTop: spacing.lg,
    paddingBottom: 136,
    gap: spacing.lg,
  },
  topBar: {
    minHeight: 72,
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  heading: { flex: 1 },
  topActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  quickConnectButton: {
    width: 36,
    height: 36,
    marginTop: spacing.xxs,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.button,
    backgroundColor: colors.surface,
  },
  pageTitle: {
    color: colors.text,
    fontFamily: typography.fontFamily.display,
    fontSize: typography.h1,
    lineHeight: typography.lineHeight.h1,
    fontWeight: "900",
    letterSpacing: typography.letterSpacing.tight,
  },
  pageSubtitle: {
    color: colors.textMuted,
    fontSize: typography.caption,
    lineHeight: typography.lineHeight.caption,
  },
  createButton: {
    minHeight: 36,
    marginTop: spacing.xxs,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xxs,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.button,
    backgroundColor: colors.surface,
  },
  createText: {
    color: colors.text,
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 0.6,
  },
  filterControl: {
    flexDirection: "row",
    gap: spacing.xs,
    padding: spacing.xxs,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  filterButton: {
    minHeight: 42,
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    borderRadius: radius.button,
  },
  filterButtonActive: { backgroundColor: colors.surfaceRaised },
  filterText: {
    color: colors.textMuted,
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 0.45,
  },
  filterTextActive: { color: colors.text },
  filterCount: {
    minWidth: 22,
    height: 22,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.xxs,
    borderRadius: 11,
    backgroundColor: colors.surfacePressed,
  },
  filterCountActive: { backgroundColor: colors.primaryMuted },
  filterCountText: { color: colors.textQuiet, fontSize: 9, fontWeight: "900" },
  filterCountTextActive: { color: colors.text },
  errorBanner: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: "transparent",
  },
  errorText: { flex: 1, color: colors.text, fontSize: 12, lineHeight: 16 },
  stateCard: {
    minHeight: 260,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.md,
    padding: spacing.xl,
    backgroundColor: "transparent",
  },
  stateTitle: {
    color: colors.text,
    fontFamily: typography.fontFamily.display,
    fontSize: typography.h2,
    lineHeight: typography.lineHeight.h2,
    fontWeight: "900",
    textAlign: "center",
  },
  stateText: {
    color: colors.textMuted,
    fontSize: typography.body,
    lineHeight: typography.lineHeight.body,
    textAlign: "center",
  },
  heroCard: {
    overflow: "hidden",
    backgroundColor: "transparent",
  },
  heroArtwork: {
    minHeight: 278,
    justifyContent: "flex-end",
    padding: spacing.md,
    paddingTop: 80,
  },
  heroArtworkImage: {},
  heroShadeTop: {
    ...StyleSheet.absoluteFillObject,
    bottom: "48%",
    backgroundColor: "rgba(0,0,0,0.12)",
  },
  heroShadeBottom: {
    ...StyleSheet.absoluteFillObject,
    top: "34%",
    backgroundColor: "rgba(0,0,0,0.78)",
  },
  heroTopRow: {
    position: "absolute",
    top: spacing.md,
    left: spacing.md,
    right: spacing.md,
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  heroMenuButton: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 18,
    backgroundColor: "rgba(6,6,10,0.62)",
  },
  heroCopy: { gap: spacing.sm },
  heroIdentity: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  heroNameBlock: { flex: 1 },
  heroTitle: {
    color: colors.text,
    fontFamily: typography.fontFamily.display,
    fontSize: 27,
    lineHeight: 31,
    fontWeight: "900",
    letterSpacing: -0.4,
  },
  heroMeta: {
    color: colors.textMuted,
    fontSize: 10,
    lineHeight: 14,
    fontWeight: "700",
    letterSpacing: 0.2,
  },
  heroSignal: {
    color: colors.textAccent,
    fontSize: 10,
    lineHeight: 14,
    fontWeight: "800",
    letterSpacing: 0.2,
  },
  heroFooter: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  organizerBlock: { flex: 1, minWidth: 0 },
  organizerEyebrow: {
    color: colors.textQuiet,
    fontSize: 8,
    lineHeight: 10,
    fontWeight: "900",
    letterSpacing: 0.45,
  },
  organizerName: {
    marginTop: 2,
    color: colors.text,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "700",
  },
  heroActionArea: { alignItems: "flex-end", gap: spacing.xs },
  logoFallback: {
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surfaceRaised,
  },
  logoFallbackText: { color: colors.text, fontSize: 11, fontWeight: "900" },
  horizontalList: { gap: spacing.md, paddingRight: spacing.md },
  compactCard: {
    width: 190,
    height: 158,
    overflow: "hidden",
    backgroundColor: "transparent",
  },
  compactArtwork: {
    flex: 1,
    justifyContent: "space-between",
    padding: spacing.sm,
  },
  compactArtworkImage: {},
  compactShade: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.55)",
  },
  compactTop: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.xs,
  },
  compactMemberCount: {
    color: colors.text,
    fontSize: 11,
    lineHeight: 14,
    fontWeight: "900",
  },
  compactBottom: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  compactCopy: { flex: 1, minWidth: 0 },
  compactTitle: {
    color: colors.text,
    fontFamily: typography.fontFamily.display,
    fontSize: 16,
    lineHeight: 19,
    fontWeight: "900",
  },
  compactMeta: { color: colors.textMuted, fontSize: 9, lineHeight: 12 },
  driveCard: {
    minHeight: 126,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
    backgroundColor: "transparent",
  },
  dateTile: {
    width: 50,
    height: 62,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
    backgroundColor: colors.surfaceRaised,
  },
  dateDay: {
    color: colors.text,
    fontFamily: typography.fontFamily.display,
    fontSize: 23,
    lineHeight: 26,
    fontWeight: "900",
  },
  dateMonth: {
    color: colors.textAccent,
    fontSize: 8,
    lineHeight: 11,
    fontWeight: "900",
    letterSpacing: 0.35,
  },
  driveCopy: { flex: 1, gap: spacing.xxs },
  driveEyebrow: {
    color: colors.textAccent,
    fontSize: 9,
    lineHeight: 12,
    fontWeight: "900",
    letterSpacing: 0.5,
  },
  driveTitle: {
    color: colors.text,
    fontFamily: typography.fontFamily.display,
    fontSize: 18,
    lineHeight: 22,
    fontWeight: "900",
  },
  driveMeta: { color: colors.textMuted, fontSize: 11, lineHeight: 15 },
  driveSignal: { color: colors.textQuiet, fontSize: 10, lineHeight: 14 },
  peopleStrip: {
    minHeight: 78,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    paddingVertical: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  peopleCopy: { flex: 1 },
  peopleEyebrow: {
    color: colors.textMuted,
    fontSize: 9,
    lineHeight: 12,
    fontWeight: "900",
    letterSpacing: 0.6,
  },
  peopleText: {
    marginTop: spacing.xxs,
    maxWidth: 230,
    color: colors.text,
    fontSize: 12,
    lineHeight: 16,
  },
  modalScreen: { flex: 1, backgroundColor: colors.background },
  modalHeader: {
    height: 58,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  iconButton: {
    width: geometry.controlHeight.compact,
    height: geometry.controlHeight.compact,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
  },
  modalTitle: {
    color: colors.text,
    fontFamily: typography.fontFamily.display,
    fontSize: 20,
    lineHeight: 24,
    fontWeight: "900",
    letterSpacing: 0.4,
  },
  modalContent: { padding: spacing.lg, paddingBottom: 120, gap: spacing.lg },
  previewCard: {
    minHeight: 176,
    justifyContent: "flex-end",
    padding: spacing.md,
    borderRadius: radius.hero,
    borderWidth: 1,
    borderColor: colors.border,
  },
  previewShade: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.52)",
  },
  previewCopy: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  previewLogo: {
    width: 54,
    height: 54,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 27,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.primaryMuted,
  },
  previewLogoText: { color: colors.text, fontSize: 15, fontWeight: "900" },
  previewTitle: {
    maxWidth: 230,
    color: colors.text,
    fontFamily: typography.fontFamily.display,
    fontSize: 22,
    lineHeight: 26,
    fontWeight: "900",
  },
  previewMeta: {
    color: colors.textMuted,
    fontSize: 10,
    lineHeight: 14,
    fontWeight: "700",
    letterSpacing: 0.6,
  },
  field: { gap: spacing.xs },
  fieldLabel: {
    color: colors.textMuted,
    fontSize: 10,
    lineHeight: 14,
    fontWeight: "900",
    letterSpacing: 0.8,
  },
  input: {
    minHeight: 50,
    paddingHorizontal: spacing.md,
    borderRadius: radius.input,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    color: colors.text,
    fontSize: 15,
  },
  textArea: {
    minHeight: 120,
    paddingTop: spacing.md,
    textAlignVertical: "top",
  },
  optionRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
  option: {
    minHeight: geometry.controlHeight.compact,
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.md,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
  },
  optionActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryMuted,
  },
  optionText: {
    color: colors.textMuted,
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 0.5,
  },
  optionTextActive: { color: colors.text },
  modalFooter: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xl,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.glass,
  },
});
