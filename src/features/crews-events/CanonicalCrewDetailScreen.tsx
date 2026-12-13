import { useLanguage } from '@/src/i18n/language';
import { NoxaMotionPressable } from '@/src/components/ui/NoxaMotionPressable';
import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useMemo, useState, type ReactNode } from "react";
import {
  Alert,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { NoxaAvatar, NoxaDetailReveal, NoxaIconButton, NoxaLoadingState, NoxaScreen, NoxaSegmentedControl, NoxaSurface, NoxaTopBar } from "@/src/components/ui";
import {
  EntityActionSheet,
  type EntityAction,
} from "@/src/features/crews-events/EntityActionSheet";
import {
  CanonicalArtwork,
  CanonicalAvatar,
  CanonicalAvatarStack,
  CanonicalPill,
  CanonicalPrimaryButton,
  initials,
  profileName,
  type CanonicalProfile,
} from "@/src/features/crews-events/CanonicalPrimitives";
import {
  chooseCoverAsset,
  removeEntityCoverObject,
  removeUploadedEntityCover,
  setEntityCover,
  uploadEntityCover,
} from "@/src/lib/entityCover";
import { publicErrorMessage } from "@/src/lib/publicError";
import { supabase } from "@/src/lib/supabase";
import { colors, radius, spacing, typography } from "@/src/theme";

type CrewRole = "owner" | "admin" | "member";
type JoinPolicy = "open" | "approval" | "invite_only";
type CrewTab = "activity" | "events" | "members" | "about";

type Crew = {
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
};

type Membership = {
  crew_id: string;
  user_id: string;
  role: CrewRole;
  joined_at: string | null;
};

type Member = Membership & {
  profile: CanonicalProfile | null;
};

type Vehicle = {
  id: string;
  owner_id: string;
  brand: string | null;
  model: string | null;
  year: number | null;
  cover_image_url: string | null;
};

type CrewEvent = {
  id: string;
  title: string;
  location_name: string;
  starts_at: string;
  cover_image_url: string | null;
};

type JoinRequest = {
  id: string;
  crew_id: string;
  user_id: string;
  status: string;
};

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function formatDrive(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

function formatEstablished(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    year: "numeric",
  })
    .format(new Date(value))
    .toUpperCase();
}

function vehicleName(vehicle: Vehicle) {
  return (
    [vehicle.year, vehicle.brand, vehicle.model].filter(Boolean).join(" ") ||
    "Member vehicle"
  );
}

function joinPolicyLabel(policy: JoinPolicy) {
  if (policy === "open") return "OPEN JOIN";
  if (policy === "approval") return "APPROVAL";
  return "INVITE ONLY";
}

function CrewLogo({ crew, size = 58 }: { crew: Crew; size?: number }) {
  return <NoxaAvatar imageUrl={crew.logo_url} initials={initials(crew.name)} size={size} />;
}

function CrewHeader({ onMore }: { onMore?: () => void }) {
  const { t } = useLanguage();
  return (
    <View style={styles.header}>
      <NoxaTopBar
        centered
        title={t("Crew")}
        left={<NoxaIconButton accessibilityLabel={t("Go back")} icon="chevron-back" onPress={() => router.back()} variant="ghost" />}
        right={onMore ? <NoxaIconButton accessibilityLabel={t("More crew actions")} icon="ellipsis-horizontal" onPress={onMore} variant="ghost" /> : undefined}
      />
    </View>
  );
}

function MembershipButton({
  crew,
  isMember,
  isOwner,
  request,
  busy,
  onJoin,
  onLeave,
  onCancelRequest,
}: {
  crew: Crew;
  isMember: boolean;
  isOwner: boolean;
  request: JoinRequest | null;
  busy: boolean;
  onJoin: () => void;
  onLeave: () => void;
  onCancelRequest: () => void;
}) {
  const { t } = useLanguage();
  if (isOwner) {
    return (
      <CanonicalPrimaryButton
        compact
        disabled
        icon="shield-checkmark-outline"
        label={t("OWNER")}
        variant="surface"
        onPress={() => undefined}
      />
    );
  }

  if (isMember) {
    return (
      <CanonicalPrimaryButton
        compact
        icon="checkmark"
        label={t("JOINED")}
        loading={busy}
        variant="surface"
        onPress={onLeave}
      />
    );
  }

  if (request) {
    return (
      <CanonicalPrimaryButton
        compact
        label={t("REQUESTED")}
        loading={busy}
        variant="surface"
        onPress={onCancelRequest}
      />
    );
  }

  if (!crew.is_public || crew.join_policy === "invite_only") {
    return (
      <CanonicalPrimaryButton
        compact
        disabled
        icon="lock-closed-outline"
        label={t("INVITE ONLY")}
        variant="surface"
        onPress={() => undefined}
      />
    );
  }

  return (
    <CanonicalPrimaryButton
      compact
      label={crew.join_policy === "approval" ? t("REQUEST") : t("JOIN")}
      loading={busy}
      onPress={onJoin}
    />
  );
}

function CrewHero({
  crew,
  owner,
  members,
  artworkUri,
  membershipButton,
}: {
  crew: Crew;
  owner: CanonicalProfile | null;
  members: Member[];
  artworkUri: string | null;
  membershipButton: ReactNode;
}) {
  const { t } = useLanguage();
  const profiles = members
    .map((member) => member.profile)
    .filter((profile): profile is CanonicalProfile => Boolean(profile));

  return (
    <NoxaSurface maskChildren style={styles.heroFrame}>
    <CanonicalArtwork
      uri={artworkUri}
      style={styles.hero}
      imageStyle={styles.heroImage}
      icon="people-outline"
    >
      <View style={styles.heroShadeTop} />
      <View style={styles.heroShadeBottom} />

      <View style={styles.heroTopRow}>
        <View style={styles.heroPills}>
          <CanonicalPill label={crew.is_public ? t("PUBLIC") : t("PRIVATE")} />
          <CanonicalPill
            label={members.length ? "ACTIVE" : "NEW"}
            tone="accent"
          />
        </View>
        <CanonicalAvatarStack
          profiles={profiles}
          total={members.length}
          max={3}
          size={27}
        />
      </View>

      <View style={styles.heroCopy}>
        <View style={styles.heroIdentity}>
          <CrewLogo crew={crew} />
          <View style={styles.heroNameBlock}>
            <Text numberOfLines={2} style={styles.heroTitle}>
              {crew.name.toUpperCase()}
            </Text>
            <Text numberOfLines={1} style={styles.heroMeta}>
              {(crew.city || "NOXA").toUpperCase()} · {members.length} {t("MEMBERS")}</Text>
          </View>
        </View>

        <View style={styles.heroFooter}>
          <View style={styles.founderBlock}>
            <Text style={styles.founderEyebrow}>{t("FOUNDED BY")}</Text>
            <Text numberOfLines={1} style={styles.founderName}>
              {profileName(owner)}
            </Text>
          </View>
          <View style={styles.membershipButton}>{membershipButton}</View>
        </View>
      </View>
    </CanonicalArtwork>
    </NoxaSurface>
  );
}

function TabBar({ value, onChange }: { value: CrewTab; onChange: (tab: CrewTab) => void }) {
  const { t } = useLanguage();
  return (
    <View style={styles.tabs}>
      <NoxaSegmentedControl
        accessibilityLabel={t("Crew sections")}
        value={value}
        onChange={onChange}
        options={[
          { value: 'activity', label: t('Activity') },
          { value: 'events', label: t('Events') },
          { value: 'members', label: t('Members') },
          { value: 'about', label: t('About') },
        ]}
      />
    </View>
  );
}

function SectionTitle({ title, meta }: { title: string; meta?: string }) {
  return (
    <View style={styles.sectionTitleRow}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {meta ? <Text style={styles.sectionMeta}>{meta}</Text> : null}
    </View>
  );
}

function EventRow({ event }: { event: CrewEvent }) {
  const { t } = useLanguage();
  return (
    <NoxaMotionPressable
      accessibilityLabel={`Open ${event.title}`}
      accessibilityRole="button"
      onPress={() =>
        router.push({ pathname: "/event-details", params: { id: event.id } })
      }
      style={styles.eventRow}
    >
      <CanonicalArtwork
        uri={event.cover_image_url}
        style={styles.eventArtwork}
        imageStyle={styles.eventArtworkImage}
        icon="flag-outline"
      >
        <View style={styles.eventShade} />
      </CanonicalArtwork>
      <View style={styles.eventCopy}>
        <Text style={styles.eventEyebrow}>{t("UPCOMING DRIVE")}</Text>
        <Text numberOfLines={1} style={styles.eventTitle}>
          {event.title.toUpperCase()}
        </Text>
        <Text numberOfLines={1} style={styles.eventMeta}>
          {formatDrive(event.starts_at)} · {event.location_name}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={19} color={colors.textQuiet} />
    </NoxaMotionPressable>
  );
}

function ActivityTab({
  crew,
  events,
  members,
  vehicles,
}: {
  crew: Crew;
  events: CrewEvent[];
  members: Member[];
  vehicles: Vehicle[];
}) {
  const { t } = useLanguage();
  return (
    <View style={styles.tabContent}>
      {events[0] ? (
        <>
          <SectionTitle title={t("NEXT FROM THE CREW")} />
          <EventRow event={events[0]} />
        </>
      ) : null}

      <SectionTitle title={t("RECENT ACTIVITY")} />
      <View style={styles.activityCard}>
        {events[0] ? (
          <View style={styles.activityLine}>
            <View style={styles.activityIcon}>
              <Ionicons name="calendar-outline" size={17} color={colors.primaryHover} />
            </View>
            <View style={styles.activityCopy}>
              <Text style={styles.activityTitle}>{t("New crew event")}</Text>
              <Text numberOfLines={1} style={styles.activityMeta}>
                {events[0].title} · {formatDrive(events[0].starts_at)}
              </Text>
            </View>
          </View>
        ) : null}

        {members[0] ? (
          <View style={styles.activityLine}>
            <CanonicalAvatar profile={members[0].profile} size={36} />
            <View style={styles.activityCopy}>
              <Text style={styles.activityTitle}>{t("Member in the crew")}</Text>
              <Text numberOfLines={1} style={styles.activityMeta}>
                {profileName(members[0].profile)} · {members[0].role}
              </Text>
            </View>
          </View>
        ) : null}

        {!events.length && !members.length ? (
          <Text style={styles.emptyText}>{t("Crew activity will appear here.")}</Text>
        ) : null}
      </View>

      <SectionTitle title={t("CREW GARAGE")} meta={`${vehicles.length} CARS`} />
      <NoxaMotionPressable
        accessibilityLabel={t("Open crew garage")}
        accessibilityRole="button"
        onPress={() =>
          router.push({ pathname: "/crew-garage", params: { id: crew.id } })
        }
        style={styles.garageCard}
      >
        <CanonicalArtwork
          uri={vehicles[0]?.cover_image_url}
          style={styles.garageArtwork}
          imageStyle={styles.garageArtworkImage}
          icon="car-sport-outline"
        >
          <View style={styles.garageShade} />
          <View style={styles.garageCopy}>
            <Text style={styles.garageEyebrow}>{t("MEMBER CARS")}</Text>
            <Text style={styles.garageTitle}>{t("GARAGE")}</Text>
          </View>
          <View style={styles.garageArrow}>
            <Ionicons name="arrow-forward" size={18} color={colors.text} />
          </View>
        </CanonicalArtwork>
      </NoxaMotionPressable>

      {vehicles.length ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.vehicleList}
        >
          {vehicles.slice(0, 8).map((vehicle) => (
            <View key={vehicle.id} style={styles.vehicleCard}>
              <CanonicalArtwork
                uri={vehicle.cover_image_url}
                style={styles.vehicleArtwork}
                imageStyle={styles.vehicleArtworkImage}
                icon="car-sport-outline"
              />
              <Text numberOfLines={1} style={styles.vehicleTitle}>
                {vehicleName(vehicle)}
              </Text>
            </View>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}

function EventsTab({ events }: { events: CrewEvent[] }) {
  const { t } = useLanguage();
  return (
    <View style={styles.tabContent}>
      <SectionTitle title={t("CREW EVENTS")} meta={`${events.length} UPCOMING`} />
      {events.length ? (
        <View style={styles.listGap}>
          {events.map((event) => (
            <EventRow key={event.id} event={event} />
          ))}
        </View>
      ) : (
        <NoxaSurface style={styles.emptyCard}>
          <Ionicons name="calendar-outline" size={30} color={colors.primary} />
          <Text style={styles.emptyTitle}>{t("No upcoming events")}</Text>
          <Text style={styles.emptyText}>{t("The next crew drive will appear here.")}</Text>
        </NoxaSurface>
      )}
    </View>
  );
}

function MembersTab({ members, ownerId }: { members: Member[]; ownerId: string }) {
  const { t } = useLanguage();
  return (
    <View style={styles.tabContent}>
      <SectionTitle title={t("MEMBERS")} meta={`${members.length} TOTAL`} />
      {members.length ? (
        <NoxaSurface style={styles.memberList}>
          {members.map((member) => (
            <View key={member.user_id} style={styles.memberRow}>
              <CanonicalAvatar profile={member.profile} size={44} />
              <View style={styles.memberCopy}>
                <Text numberOfLines={1} style={styles.memberName}>
                  {profileName(member.profile)}
                </Text>
                <Text style={styles.memberRole}>{member.role.toUpperCase()}</Text>
              </View>
              {member.user_id === ownerId ? (
                <Ionicons
                  name="shield-checkmark"
                  size={19}
                  color={colors.primaryHover}
                />
              ) : null}
            </View>
          ))}
        </NoxaSurface>
      ) : (
        <NoxaSurface style={styles.emptyCard}>
          <Ionicons name="people-outline" size={30} color={colors.primary} />
          <Text style={styles.emptyTitle}>{t("No members yet")}</Text>
          <Text style={styles.emptyText}>{t("The first drivers will appear here.")}</Text>
        </NoxaSurface>
      )}
    </View>
  );
}

function AboutTab({ crew, owner }: { crew: Crew; owner: CanonicalProfile | null }) {
  const { t } = useLanguage();
  return (
    <View style={styles.tabContent}>
      <SectionTitle title={t("ABOUT THE CREW")} />
      <NoxaSurface style={styles.aboutCard}>
        <Text style={styles.aboutText}>
          {crew.description ||
            "This crew has not added its story yet. Respect the road, the people and the location."}
        </Text>
      </NoxaSurface>

      <SectionTitle title={t("CREW DETAILS")} />
      <NoxaSurface style={styles.factsCard}>
        {[
          ["FOUNDER", profileName(owner)],
          ["CITY", crew.city || "Not specified"],
          ["VISIBILITY", crew.is_public ? "Public" : "Private"],
          ["MEMBERSHIP", joinPolicyLabel(crew.join_policy)],
          ["ESTABLISHED", formatEstablished(crew.created_at)],
        ].map(([label, value]) => (
          <View key={label} style={styles.factRow}>
            <Text style={styles.factLabel}>{label}</Text>
            <Text numberOfLines={1} style={styles.factValue}>
              {value}
            </Text>
          </View>
        ))}
      </NoxaSurface>
    </View>
  );
}

export default function CanonicalCrewDetailScreen() {
  const { t } = useLanguage();
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const crewId = Array.isArray(params.id) ? params.id[0] : params.id || "";

  const [crew, setCrew] = useState<Crew | null>(null);
  const [owner, setOwner] = useState<CanonicalProfile | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [events, setEvents] = useState<CrewEvent[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [myMembership, setMyMembership] = useState<Membership | null>(null);
  const [joinRequest, setJoinRequest] = useState<JoinRequest | null>(null);
  const [activeTab, setActiveTab] = useState<CrewTab>("activity");
  const [actionsOpen, setActionsOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);

    if (!uuidPattern.test(crewId)) {
      setError("This crew link is invalid.");
      setLoading(false);
      return;
    }

    const { data: authData } = await supabase.auth.getUser();
    const userId = authData.user?.id ?? null;
    setCurrentUserId(userId);

    const [crewResult, memberResult, eventResult, requestResult] =
      await Promise.all([
        supabase
          .from("crews")
          .select(
            "id,owner_id,name,description,city,logo_url,cover_image_url,is_public,join_policy,created_at",
          )
          .eq("id", crewId)
          .maybeSingle(),
        supabase
          .from("crew_members")
          .select("crew_id,user_id,role,joined_at")
          .eq("crew_id", crewId)
          .order("joined_at", { ascending: true }),
        supabase
          .from("events")
          .select("id,title,location_name,starts_at,cover_image_url")
          .eq("crew_id", crewId)
          .eq("status", "scheduled")
          .gte("starts_at", new Date().toISOString())
          .order("starts_at", { ascending: true })
          .limit(8),
        userId
          ? supabase
              .from("crew_join_requests")
              .select("id,crew_id,user_id,status")
              .eq("crew_id", crewId)
              .eq("user_id", userId)
              .eq("status", "pending")
              .maybeSingle()
          : Promise.resolve({ data: null, error: null }),
      ]);

    if (crewResult.error || memberResult.error || eventResult.error) {
      setError(
        publicErrorMessage(
          crewResult.error || memberResult.error || eventResult.error,
          "Crew could not be loaded. Retry.",
        ),
      );
      setLoading(false);
      return;
    }

    if (!crewResult.data) {
      setError("Crew not found.");
      setLoading(false);
      return;
    }

    const nextCrew = crewResult.data as Crew;
    const membershipRows = (memberResult.data ?? []) as Membership[];
    const memberIds = membershipRows.map((membership) => membership.user_id);

    const [profilesResult, vehiclesResult, ownerResult] = await Promise.all([
      memberIds.length
        ? supabase
            .from("profiles")
            .select("id,display_name,username,avatar_url")
            .in("id", memberIds)
        : Promise.resolve({ data: [], error: null }),
      memberIds.length
        ? supabase
            .from("vehicles")
            .select("id,owner_id,brand,model,year,cover_image_url")
            .in("owner_id", memberIds)
            .eq("is_public", true)
            .limit(12)
        : Promise.resolve({ data: [], error: null }),
      supabase
        .from("profiles")
        .select("id,display_name,username,avatar_url")
        .eq("id", nextCrew.owner_id)
        .maybeSingle(),
    ]);

    const detailError =
      profilesResult.error || vehiclesResult.error || ownerResult.error;
    if (detailError)
      setError(
        publicErrorMessage(
          detailError,
          "Some crew details could not be loaded. Retry.",
        ),
      );

    const profileRows = (profilesResult.data ?? []) as CanonicalProfile[];
    const byId = new Map(profileRows.map((profile) => [profile.id, profile]));

    setCrew(nextCrew);
    setOwner((ownerResult.data as CanonicalProfile | null) ?? null);
    setMembers(
      membershipRows.map((membership) => ({
        ...membership,
        profile: byId.get(membership.user_id) ?? null,
      })),
    );
    setVehicles((vehiclesResult.data ?? []) as Vehicle[]);
    setEvents((eventResult.data ?? []) as CrewEvent[]);
    setMyMembership(
      membershipRows.find((membership) => membership.user_id === userId) ?? null,
    );
    setJoinRequest((requestResult.data as JoinRequest | null) ?? null);
    setLoading(false);
  }, [crewId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const isOwner = Boolean(crew && currentUserId === crew.owner_id);
  const isMember = myMembership !== null;
  const canManageCover = isOwner || myMembership?.role === "admin";

  const join = useCallback(async () => {
    if (!crew || !currentUserId || busy) return;
    setBusy(true);
    setError(null);

    const result =
      crew.join_policy === "approval"
        ? await supabase.from("crew_join_requests").insert({
            crew_id: crew.id,
            user_id: currentUserId,
            status: "pending",
          })
        : await supabase.from("crew_members").insert({
            crew_id: crew.id,
            user_id: currentUserId,
            role: "member",
          });

    if (result.error)
      setError(publicErrorMessage(result.error, "Crew could not be joined. Retry."));
    else await load();
    setBusy(false);
  }, [busy, crew, currentUserId, load]);

  const leave = useCallback(() => {
    if (!crew || !currentUserId || busy || isOwner) return;
    Alert.alert("Leave crew?", `Leave ${crew.name}?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Leave",
        style: "destructive",
        onPress: async () => {
          setBusy(true);
          const { error: leaveError } = await supabase
            .from("crew_members")
            .delete()
            .eq("crew_id", crew.id)
            .eq("user_id", currentUserId);
          if (leaveError)
            setError(publicErrorMessage(leaveError, "Crew could not be left. Retry."));
          else await load();
          setBusy(false);
        },
      },
    ]);
  }, [busy, crew, currentUserId, isOwner, load]);

  const cancelRequest = useCallback(async () => {
    if (!joinRequest || busy) return;
    setBusy(true);
    const { error: requestError } = await supabase
      .from("crew_join_requests")
      .delete()
      .eq("id", joinRequest.id);
    if (requestError)
      setError(publicErrorMessage(requestError, "Request could not be cancelled. Retry."));
    else await load();
    setBusy(false);
  }, [busy, joinRequest, load]);

  const shareCrew = useCallback(async () => {
    if (!crew) return;
    await Share.share({
      title: crew.name,
      message: `${crew.name} on NOXA${crew.city ? ` · ${crew.city}` : ""}`,
    });
  }, [crew]);

  const changeCover = useCallback(async () => {
    if (!crew || !canManageCover || busy) return;
    setBusy(true);
    try {
      const asset = await chooseCoverAsset();
      if (!asset) return;

      const uploaded = await uploadEntityCover(asset, "crew", crew.id);
      try {
        await setEntityCover("crew", crew.id, uploaded.publicUrl);
      } catch (coverError) {
        await removeUploadedEntityCover(uploaded.path);
        throw coverError;
      }

      await removeEntityCoverObject(crew.cover_image_url, "crew", crew.id);
      await load();
    } catch (coverError) {
      Alert.alert(
        "Cover not changed",
        publicErrorMessage(coverError, "Unable to change this cover."),
      );
    } finally {
      setBusy(false);
    }
  }, [busy, canManageCover, crew, load]);

  const removeCover = useCallback(async () => {
    if (!crew || !canManageCover || !crew.cover_image_url || busy) return;
    setBusy(true);
    try {
      const previous = crew.cover_image_url;
      await setEntityCover("crew", crew.id, null);
      await removeEntityCoverObject(previous, "crew", crew.id);
      await load();
    } catch (coverError) {
      Alert.alert(
        "Cover not removed",
        publicErrorMessage(coverError, "Unable to remove this cover."),
      );
    } finally {
      setBusy(false);
    }
  }, [busy, canManageCover, crew, load]);

  const menuActions = useMemo<EntityAction[]>(() => {
    if (!crew) return [];

    const actions: EntityAction[] = [];
    if (canManageCover) {
      actions.push({
        key: "cover",
        label: crew.cover_image_url ? "Change cover" : "Choose cover",
        icon: "image-outline",
        disabled: busy,
        onPress: () => void changeCover(),
      });
      if (crew.cover_image_url) {
        actions.push({
          key: "remove-cover",
          label: "Remove cover",
          icon: "trash-outline",
          destructive: true,
          disabled: busy,
          onPress: () => void removeCover(),
        });
      }
    }

    actions.push({
      key: "share",
      label: "Share crew",
      icon: "share-outline",
      onPress: () => void shareCrew(),
    });

    if (isMember && !isOwner) {
      actions.push({
        key: "leave",
        label: "Leave crew",
        icon: "exit-outline",
        destructive: true,
        disabled: busy,
        onPress: leave,
      });
    }

    return actions;
  }, [
    busy,
    canManageCover,
    changeCover,
    crew,
    isMember,
    isOwner,
    leave,
    removeCover,
    shareCrew,
  ]);

  const artworkUri = useMemo(
    () =>
      crew?.cover_image_url ||
      events.find((event) => event.cover_image_url)?.cover_image_url ||
      vehicles.find((vehicle) => vehicle.cover_image_url)?.cover_image_url ||
      null,
    [crew?.cover_image_url, events, vehicles],
  );

  if (loading) {
    return (
      <NoxaScreen>
        <CrewHeader />
        <View style={styles.state}>
          <NoxaLoadingState label={t("Entering crew…")} />
        </View>
      </NoxaScreen>
    );
  }

  if (!crew) {
    return (
      <NoxaScreen>
        <CrewHeader />
        <View style={styles.state}>
          <Ionicons name="people-outline" size={38} color={colors.primary} />
          <Text style={styles.stateTitle}>{t("Crew unavailable")}</Text>
          <Text style={styles.stateText}>
            {error || "This crew no longer exists."}
          </Text>
          <CanonicalPrimaryButton
            label={t("GO BACK")}
            variant="surface"
            onPress={() => router.back()}
          />
        </View>
      </NoxaScreen>
    );
  }

  const membershipButton = (
    <MembershipButton
      busy={busy}
      crew={crew}
      isMember={isMember}
      isOwner={isOwner}
      onCancelRequest={cancelRequest}
      onJoin={join}
      onLeave={leave}
      request={joinRequest}
    />
  );

  return (
    <NoxaScreen padded={false}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        <CrewHeader onMore={() => setActionsOpen(true)} />

        <NoxaDetailReveal style={styles.loadedContent}>
        <CrewHero
          artworkUri={artworkUri}
          crew={crew}
          members={members}
          membershipButton={membershipButton}
          owner={owner}
        />

        {error ? (
          <NoxaMotionPressable
            accessibilityLabel={t("Retry crew loading")}
            accessibilityRole="button"
            onPress={() => void load()}
            style={styles.errorBanner}
          >
            <Ionicons
              name="alert-circle-outline"
              size={16}
              color={colors.primaryHover}
            />
            <Text numberOfLines={2} style={styles.errorText}>
              {error}
            </Text>
          </NoxaMotionPressable>
        ) : null}

        <TabBar onChange={setActiveTab} value={activeTab} />

        <NoxaDetailReveal key={activeTab} style={styles.loadedContent}>
        {activeTab === "activity" ? (
          <ActivityTab
            crew={crew}
            events={events}
            members={members}
            vehicles={vehicles}
          />
        ) : null}
        {activeTab === "events" ? <EventsTab events={events} /> : null}
        {activeTab === "members" ? (
          <MembersTab members={members} ownerId={crew.owner_id} />
        ) : null}
        {activeTab === "about" ? <AboutTab crew={crew} owner={owner} /> : null}
        </NoxaDetailReveal>
        </NoxaDetailReveal>
      </ScrollView>

      <EntityActionSheet
        actions={menuActions}
        onClose={() => setActionsOpen(false)}
        title={crew.name}
        visible={actionsOpen}
      />
    </NoxaScreen>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: 104, gap: spacing.md },
  loadedContent: { gap: spacing.md },
  header: {
    minHeight: 64,
    paddingHorizontal: spacing.md,
  },
  headerButton: {
    width: 42,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
  },
  heroFrame: { marginHorizontal: spacing.md, overflow: 'hidden' },
  hero: {
    minHeight: 302,
    justifyContent: "flex-end",
    padding: spacing.md,
    paddingTop: 78,
    backgroundColor: colors.surface,
  },
  heroImage: { borderRadius: 0 },
  heroShadeTop: {
    ...StyleSheet.absoluteFillObject,
    bottom: "48%",
    backgroundColor: "rgba(0,0,0,0.12)",
  },
  heroShadeBottom: {
    ...StyleSheet.absoluteFillObject,
    top: "30%",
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
    gap: spacing.md,
  },
  heroPills: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
  heroCopy: { gap: spacing.md },
  heroIdentity: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  heroNameBlock: { flex: 1, minWidth: 0 },
  heroTitle: {
    color: colors.text,
    fontFamily: typography.fontFamily.display,
    fontSize: 29,
    lineHeight: 33,
    fontWeight: "900",
    letterSpacing: -0.45,
  },
  heroMeta: {
    color: colors.textMuted,
    fontSize: 10,
    lineHeight: 14,
    fontWeight: "700",
    letterSpacing: 0.25,
  },
  heroFooter: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  founderBlock: { flex: 1, minWidth: 0 },
  founderEyebrow: {
    color: colors.textQuiet,
    fontSize: 8,
    lineHeight: 10,
    fontWeight: "900",
    letterSpacing: 0.5,
  },
  founderName: {
    marginTop: 2,
    color: colors.text,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "700",
  },
  membershipButton: { alignSelf: "flex-end", minWidth: 106 },
  logoFallback: {
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surfaceRaised,
  },
  logoFallbackText: { color: colors.text, fontSize: 15, fontWeight: "900" },
  errorBanner: {
    minHeight: 48,
    marginHorizontal: spacing.md,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderAccent,
    backgroundColor: colors.primarySubtle,
  },
  errorText: { flex: 1, color: colors.text, fontSize: 12, lineHeight: 16 },
  tabs: {
    alignItems: "stretch",
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xxs,
  },
  tab: {
    flex: 1,
    minWidth: 0,
    minHeight: 40,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.xs,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  tabActive: {
    borderColor: colors.borderStrong,
    backgroundColor: colors.surfaceRaised,
  },
  tabText: {
    color: colors.textQuiet,
    fontSize: 9,
    lineHeight: 12,
    fontWeight: "900",
    letterSpacing: 0.25,
    textAlign: "center",
  },
  tabTextActive: { color: colors.text },
  tabContent: { paddingHorizontal: spacing.md, gap: spacing.md },
  sectionTitleRow: {
    minHeight: 24,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 13,
    lineHeight: 17,
    fontWeight: "900",
    letterSpacing: 0.25,
  },
  sectionMeta: {
    color: colors.textQuiet,
    fontSize: 9,
    lineHeight: 12,
    fontWeight: "800",
    letterSpacing: 0.35,
  },
  listGap: { gap: spacing.sm },
  eventRow: {
    minHeight: 92,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
  },
  eventArtwork: { width: 76, height: 68, borderRadius: radius.md },
  eventArtworkImage: { borderRadius: radius.md },
  eventShade: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.18)",
  },
  eventCopy: { flex: 1, minWidth: 0, gap: 2 },
  eventEyebrow: {
    color: colors.textAccent,
    fontSize: 8,
    lineHeight: 10,
    fontWeight: "900",
    letterSpacing: 0.45,
  },
  eventTitle: {
    color: colors.text,
    fontFamily: typography.fontFamily.display,
    fontSize: 17,
    lineHeight: 20,
    fontWeight: "900",
  },
  eventMeta: { color: colors.textMuted, fontSize: 10, lineHeight: 14 },
  activityCard: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  activityLine: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  activityIcon: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 18,
    backgroundColor: colors.primaryMuted,
  },
  activityCopy: { flex: 1, minWidth: 0 },
  activityTitle: { color: colors.text, fontSize: 12, lineHeight: 16, fontWeight: "800" },
  activityMeta: { color: colors.textMuted, fontSize: 10, lineHeight: 14 },
  garageCard: {
    height: 154,
    overflow: "hidden",
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  garageArtwork: {
    flex: 1,
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    padding: spacing.md,
  },
  garageArtworkImage: { borderRadius: radius.lg - 1 },
  garageShade: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.55)",
  },
  garageCopy: { gap: 1 },
  garageEyebrow: {
    color: colors.textMuted,
    fontSize: 8,
    lineHeight: 10,
    fontWeight: "900",
    letterSpacing: 0.45,
  },
  garageTitle: {
    color: colors.text,
    fontFamily: typography.fontFamily.display,
    fontSize: 24,
    lineHeight: 28,
    fontWeight: "900",
  },
  garageArrow: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 19,
    backgroundColor: "rgba(20,20,26,0.78)",
  },
  vehicleList: { gap: spacing.sm, paddingRight: spacing.md },
  vehicleCard: { width: 148, gap: spacing.xs },
  vehicleArtwork: { height: 94, borderRadius: radius.md },
  vehicleArtworkImage: { borderRadius: radius.md },
  vehicleTitle: { color: colors.text, fontSize: 10, lineHeight: 14, fontWeight: "700" },
  memberList: {
    overflow: "hidden",
    backgroundColor: 'transparent',
  },
  memberRow: {
    minHeight: 66,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  memberCopy: { flex: 1, minWidth: 0 },
  memberName: { color: colors.text, fontSize: 13, lineHeight: 17, fontWeight: "800" },
  memberRole: {
    color: colors.textQuiet,
    fontSize: 8,
    lineHeight: 11,
    fontWeight: "900",
    letterSpacing: 0.4,
  },
  aboutCard: {
    padding: spacing.md,
    backgroundColor: 'transparent',
  },
  aboutText: { color: colors.text, fontSize: 14, lineHeight: 21 },
  factsCard: {
    overflow: "hidden",
    backgroundColor: 'transparent',
  },
  factRow: {
    minHeight: 54,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  factLabel: {
    color: colors.textQuiet,
    fontSize: 9,
    lineHeight: 12,
    fontWeight: "900",
    letterSpacing: 0.45,
  },
  factValue: {
    flex: 1,
    color: colors.text,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "700",
    textAlign: "right",
  },
  emptyCard: {
    minHeight: 190,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    padding: spacing.xl,
    backgroundColor: 'transparent',
  },
  emptyTitle: {
    color: colors.text,
    fontFamily: typography.fontFamily.display,
    fontSize: 18,
    lineHeight: 22,
    fontWeight: "900",
  },
  emptyText: {
    color: colors.textMuted,
    fontSize: 11,
    lineHeight: 15,
    textAlign: "center",
  },
  state: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.md,
    padding: spacing.xl,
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
});