import { stickerId } from '@/src/features/social/links';
import { useLanguage } from '@/src/i18n/language';
import { NoxaMotionPressable } from '@/src/components/ui/NoxaMotionPressable';
import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import Animated, {
  Easing,
  ReduceMotion,
  SlideInLeft,
  SlideInRight,
  SlideOutLeft,
  SlideOutRight,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { NoxaScreen } from '@/src/components/ui';
import {
  createQuickConnectSession,
  formatQuickConnectCode,
  quickConnectQrPayload,
  quickConnectValueFromPayload,
  redeemQuickConnect,
  resolveQuickConnect,
  type QuickConnectFriend,
  type QuickConnectPreview,
  type QuickConnectSession,
} from '@/src/features/quick-connect/api';
import { getCurrentSessionUser, supabase } from '@/src/lib/supabase';
import { geometry, animations, colors, radius, spacing, typography } from '@/src/theme';

type Mode = 'share' | 'connect';
type QuickConnectTransitionDirection = 'forward' | 'back';

const QUICK_CONNECT_STAGE_CURVE = Easing.bezier(0.22, 1, 0.36, 1);
const QUICK_CONNECT_FORWARD_ENTER = SlideInRight
  .duration(animations.sheet)
  .easing(QUICK_CONNECT_STAGE_CURVE)
  .reduceMotion(ReduceMotion.System);
const QUICK_CONNECT_FORWARD_EXIT = SlideOutLeft
  .duration(animations.base)
  .easing(QUICK_CONNECT_STAGE_CURVE)
  .reduceMotion(ReduceMotion.System);
const QUICK_CONNECT_BACK_ENTER = SlideInLeft
  .duration(animations.sheet)
  .easing(QUICK_CONNECT_STAGE_CURVE)
  .reduceMotion(ReduceMotion.System);
const QUICK_CONNECT_BACK_EXIT = SlideOutRight
  .duration(animations.base)
  .easing(QUICK_CONNECT_STAGE_CURVE)
  .reduceMotion(ReduceMotion.System);

type CurrentProfile = {
  id: string;
  display_name: string;
  username: string | null;
  avatar_url: string | null;
};

function normalizeParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function initials(value: string) {
  return value
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase() || 'NX';
}

function formatUsername(value: string | null) {
  if (!value) return null;
  return value.startsWith('@') ? value : `@${value}`;
}

function formatCountdown(expiresAt: string | null, now: number) {
  if (!expiresAt) return '05:00';
  const remaining = Math.max(0, Date.parse(expiresAt) - now);
  const seconds = Math.ceil(remaining / 1000);
  const minutesPart = Math.floor(seconds / 60);
  const secondsPart = seconds % 60;
  return `${String(minutesPart).padStart(2, '0')}:${String(secondsPart).padStart(2, '0')}`;
}

function ProfileAvatar({
  name,
  uri,
  size = 54,
}: {
  name: string;
  uri: string | null;
  size?: number;
}) {
  return (
    <View
      style={[
        styles.avatar,
        { width: size, height: size, borderRadius: size / 2 },
      ]}>
      {uri ? (
        <Image
          source={{ uri }}
          contentFit="cover"
          style={{ width: size, height: size, borderRadius: size / 2 }}
        />
      ) : (
        <Text style={styles.avatarText}>{initials(name)}</Text>
      )}
    </View>
  );
}

export default function QuickConnectScreen() {
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{
    mode?: string | string[];
    value?: string | string[];
    returnTo?: string | string[];
  }>();

  const initialMode = normalizeParam(params.mode) === 'connect' ? 'connect' : 'share';
  const incomingValue = normalizeParam(params.value)?.trim() || null;
  const returnToDriveTogether =
    normalizeParam(params.returnTo) === 'drive-together';

  const [mode, setMode] = useState<Mode>(initialMode);
  const [stageTransitionDirection, setStageTransitionDirection] =
    useState<QuickConnectTransitionDirection>('forward');
  const [profile, setProfile] = useState<CurrentProfile | null>(null);
  const [session, setSession] = useState<QuickConnectSession | null>(null);
  const [sessionLoading, setSessionLoading] = useState(false);
  const [now, setNow] = useState(Date.now());

  const [permission, requestPermission] = useCameraPermissions();
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerLocked, setScannerLocked] = useState(false);

  const [codeInput, setCodeInput] = useState('');
  const [resolving, setResolving] = useState(false);
  const [preview, setPreview] = useState<QuickConnectPreview | null>(null);
  const [friend, setFriend] = useState<QuickConnectFriend | null>(null);
  const [redeeming, setRedeeming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const incomingHandledRef = useRef(false);
  const stageTransitionFrameRef = useRef<number | null>(null);

  const transitionStage = useCallback((
    direction: QuickConnectTransitionDirection,
    apply: () => void,
  ) => {
    if (stageTransitionFrameRef.current !== null) {
      cancelAnimationFrame(stageTransitionFrameRef.current);
      stageTransitionFrameRef.current = null;
    }
    setStageTransitionDirection(direction);
    stageTransitionFrameRef.current = requestAnimationFrame(() => {
      stageTransitionFrameRef.current = null;
      apply();
    });
  }, []);

  const loadProfile = useCallback(async () => {
    const user = await getCurrentSessionUser();
    if (!user) return;

    const { data, error: profileError } = await supabase
      .from('profiles')
      .select('id,display_name,username,avatar_url')
      .eq('id', user.id)
      .single();

    if (!profileError && data) setProfile(data as CurrentProfile);
  }, []);

  const refreshSession = useCallback(async () => {
    if (sessionLoading) return;
    setSessionLoading(true);
    setError(null);
    try {
      setSession(await createQuickConnectSession());
    } catch (sessionError) {
      setError(
        sessionError instanceof Error
          ? sessionError.message
          : 'Quick Connect code could not be created.',
      );
    } finally {
      setSessionLoading(false);
    }
  }, [sessionLoading]);

  const resolveValue = useCallback(async (rawValue: string) => {
    const value = quickConnectValueFromPayload(rawValue).trim();
    if (!value) return;

    setResolving(true);
    setError(null);
    setPreview(null);
    setFriend(null);
    try {
      const nextPreview = await resolveQuickConnect(value);
      if (!nextPreview) {
        throw new Error('This Quick Connect code is invalid or expired.');
      }
      transitionStage('forward', () => {
        setPreview(nextPreview);
        setScannerOpen(false);
        setScannerLocked(false);
        setMode('connect');
      });
    } catch (resolveError) {
      setError(
        resolveError instanceof Error
          ? resolveError.message
          : 'Quick Connect code could not be verified.',
      );
      setScannerLocked(false);
    } finally {
      setResolving(false);
    }
  }, [transitionStage]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  useEffect(() => {
    if (mode !== 'share' || session || sessionLoading) return;
    void refreshSession();
  }, [mode, refreshSession, session, sessionLoading]);

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!session || Date.parse(session.expiresAt) > now) return;
    setSession(null);
  }, [now, session]);

  useEffect(() => {
    if (!incomingValue || incomingHandledRef.current) return;
    incomingHandledRef.current = true;
    setMode('connect');
    void resolveValue(incomingValue);
  }, [incomingValue, resolveValue]);

  const formattedCode = session ? formatQuickConnectCode(session.code) : '';
  const qrValue = session ? quickConnectQrPayload(session.token) : '';
  const countdown = formatCountdown(session?.expiresAt ?? null, now);

  const canSubmitCode = useMemo(
    () => codeInput.replace(/[^A-Fa-f0-9]/g, '').length === 10,
    [codeInput],
  );

  const handleScan = useCallback((result: BarcodeScanningResult) => {
    if (scannerLocked || resolving) return;
    setScannerLocked(true);
    const vehicleId = stickerId(result.data);
    if (vehicleId) {
      setScannerOpen(false);
      setScannerLocked(false);
      router.push({ pathname: '/vehicle-details', params: { id: vehicleId } });
      return;
    }
    void resolveValue(result.data);
  }, [resolveValue, resolving, scannerLocked]);

  const openScanner = useCallback(async () => {
    setError(null);
    setPreview(null);
    setFriend(null);

    if (!permission?.granted) {
      const result = await requestPermission();
      if (!result.granted) {
        setError('Camera permission is required to scan a Quick Connect QR code.');
        return;
      }
    }

    setScannerLocked(false);
    transitionStage('forward', () => setScannerOpen(true));
  }, [permission?.granted, requestPermission, transitionStage]);

  const addFriend = useCallback(async () => {
    if (!preview || redeeming) return;
    if (preview.alreadyFriends) {
      router.replace({
        pathname: '/driver-profile/[id]',
        params: { id: preview.userId },
      });
      return;
    }

    setRedeeming(true);
    setError(null);
    try {
      const result = await redeemQuickConnect(preview.sessionId);
      transitionStage('forward', () => {
        setFriend(result);
        setPreview(null);
      });
    } catch (redeemError) {
      setError(
        redeemError instanceof Error
          ? redeemError.message
          : 'Friend could not be added.',
      );
    } finally {
      setRedeeming(false);
    }
  }, [preview, redeeming, transitionStage]);

  const shareCode = useCallback(async () => {
    if (!session) return;
    await Share.share({
      message: `NOXA Quick Connect: ${formatQuickConnectCode(session.code)}. Valid for 5 minutes.`,
    });
  }, [session]);

  const resetConnect = useCallback(() => {
    transitionStage('back', () => {
      setPreview(null);
      setFriend(null);
      setError(null);
      setCodeInput('');
      setScannerOpen(false);
      setScannerLocked(false);
    });
  }, [transitionStage]);

  useEffect(
    () => () => {
      if (stageTransitionFrameRef.current !== null) {
        cancelAnimationFrame(stageTransitionFrameRef.current);
        stageTransitionFrameRef.current = null;
      }
    },
    [],
  );

  const stageEntering =
    stageTransitionDirection === 'back'
      ? QUICK_CONNECT_BACK_ENTER
      : QUICK_CONNECT_FORWARD_ENTER;
  const stageExiting =
    stageTransitionDirection === 'back'
      ? QUICK_CONNECT_BACK_EXIT
      : QUICK_CONNECT_FORWARD_EXIT;

  const stageKey =
    mode === 'share'
      ? 'share'
      : friend
        ? 'success'
        : preview
          ? 'preview'
          : scannerOpen
            ? 'scanner'
            : 'connect';

  return (
    <NoxaScreen padded={false}>
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        <View style={styles.header}>
          <NoxaMotionPressable
            accessibilityLabel={t("Close Quick Connect")}
            accessibilityRole="button"
            onPress={() => router.back()}
            style={[styles.iconButton]}>
            <Ionicons name="chevron-back" size={22} color={colors.text} />
          </NoxaMotionPressable>
          <View style={styles.headerCopy}>
            <Text style={styles.eyebrow}>{t("NOXA SOCIAL")}</Text>
            <Text style={styles.title}>{t("QUICK CONNECT")}</Text>
          </View>
          <View style={styles.headerSpacer} />
        </View>

        <View style={styles.segment}>
          <NoxaMotionPressable
            accessibilityRole="button"
            accessibilityState={{ selected: mode === 'share' }}
            onPress={() => {
              if (mode === 'share') return;
              transitionStage('back', () => {
                setPreview(null);
                setFriend(null);
                setError(null);
                setCodeInput('');
                setScannerOpen(false);
                setScannerLocked(false);
                setMode('share');
              });
            }}
            style={[styles.segmentButton, mode === 'share' && styles.segmentButtonActive]}>
            <Ionicons
              name="qr-code-outline"
              size={17}
              color={mode === 'share' ? colors.text : colors.textMuted}
            />
            <Text style={[styles.segmentText, mode === 'share' && styles.segmentTextActive]}>
              {t("MY CODE")}
            </Text>
          </NoxaMotionPressable>
          <NoxaMotionPressable
            accessibilityRole="button"
            accessibilityState={{ selected: mode === 'connect' }}
            onPress={() => {
              if (mode === 'connect' && !preview && !friend && !scannerOpen) return;
              transitionStage('forward', () => {
                setPreview(null);
                setFriend(null);
                setError(null);
                setCodeInput('');
                setScannerOpen(false);
                setScannerLocked(false);
                setMode('connect');
              });
            }}
            style={[styles.segmentButton, mode === 'connect' && styles.segmentButtonActive]}>
            <Ionicons
              name="person-add-outline"
              size={17}
              color={mode === 'connect' ? colors.text : colors.textMuted}
            />
            <Text style={[styles.segmentText, mode === 'connect' && styles.segmentTextActive]}>
              {t("ADD DRIVER")}
            </Text>
          </NoxaMotionPressable>
        </View>

        <Animated.View
          entering={stageEntering}
          exiting={stageExiting}
          key={stageKey}
          style={styles.stage}>
          {mode === 'share' ? (
            <ScrollView
              contentContainerStyle={styles.content}
              showsVerticalScrollIndicator={false}>
              <View style={styles.shareIntro}>
                <Text style={styles.sectionEyebrow}>{t("ONE-TIME HANDSHAKE")}</Text>
                <Text style={styles.heroTitle}>{t("Show this to the driver next to you.")}</Text>
                <Text style={styles.heroBody}>
                  {t("The code expires in five minutes and works once. No location is shared.")}
                </Text>
              </View>

              <View style={styles.identityRow}>
                <ProfileAvatar
                  name={profile?.display_name ?? t("NOXA Driver")}
                  uri={profile?.avatar_url ?? null}
                  size={48}
                />
                <View style={styles.identityCopy}>
                  <Text numberOfLines={1} style={styles.identityName}>
                    {profile?.display_name ?? t("NOXA Driver")}
                  </Text>
                  {formatUsername(profile?.username ?? null) ? (
                    <Text style={styles.identityMeta}>
                      {formatUsername(profile?.username ?? null)}
                    </Text>
                  ) : (
                    <Text style={styles.identityMeta}>{t("Your NOXA profile")}</Text>
                  )}
                </View>
                <View style={styles.timerPill}>
                  <Ionicons name="time-outline" size={14} color={colors.primaryHover} />
                  <Text style={styles.timerText}>{countdown}</Text>
                </View>
              </View>

              <View style={styles.qrCard}>
                {session && qrValue ? (
                  <View style={styles.qrSurface}>
                    <QRCode
                      value={qrValue}
                      size={212}
                      backgroundColor="#FFFFFF"
                      color="#09090C"
                      quietZone={10}
                    />
                  </View>
                ) : sessionLoading ? (
                  <ActivityIndicator color={colors.primary} size="large" />
                ) : (
                  <Ionicons name="qr-code-outline" size={72} color={colors.textQuiet} />
                )}

                <Text style={styles.codeLabel}>{t("QUICK CONNECT CODE")}</Text>
                <Text selectable style={styles.codeValue}>
                  {formattedCode || '---- ---- --'}
                </Text>
              </View>

              {error ? <Text style={styles.error}>{t(error)}</Text> : null}

              <View style={styles.actionRow}>
                <NoxaMotionPressable accessibilityRole="button" accessibilityState={{ disabled: Boolean(sessionLoading) }} accessibilityLabel={t("Refresh your connect code")}
                  disabled={sessionLoading}
                  onPress={() => {
                    setSession(null);
                    void refreshSession();
                  }}
                  style={[
                    styles.secondaryButton,
                    sessionLoading && styles.disabled,
                  ]}>
                  <Ionicons name="refresh" size={18} color={colors.text} />
                  <Text style={styles.secondaryButtonText}>{t("NEW CODE")}</Text>
                </NoxaMotionPressable>
                <NoxaMotionPressable accessibilityRole="button" accessibilityState={{ disabled: Boolean(!session) }}
                  disabled={!session}
                  onPress={() => void shareCode()}
                  style={[
                    styles.primaryButton,
                    !session && styles.disabled,
                  ]}>
                  <Ionicons name="share-outline" size={18} color={colors.text} />
                  <Text style={styles.primaryButtonText}>{t("SHARE")}</Text>
                </NoxaMotionPressable>
              </View>
            </ScrollView>
          ) : (
            <View style={styles.connectContent}>
              {friend ? (
                <View style={styles.successState}>
                  <View style={styles.successIcon}>
                    <Ionicons name="checkmark" size={30} color={colors.text} />
                  </View>
                  <Text style={styles.sectionEyebrow}>{t("CONNECTED")}</Text>
                  <Text style={styles.heroTitle}>{t("{name} is now your friend.", { name: friend.displayName })}</Text>
                  <Text style={styles.heroBody}>
                    {t("They are immediately available in Drive Together.")}
                  </Text>
                  <View style={styles.previewCard}>
                    <ProfileAvatar
                      name={friend.displayName}
                      uri={friend.avatarUrl}
                      size={58}
                    />
                    <View style={styles.identityCopy}>
                      <Text style={styles.previewName}>{friend.displayName}</Text>
                      {friend.username ? (
                        <Text style={styles.previewMeta}>{formatUsername(friend.username)}</Text>
                      ) : null}
                    </View>
                  </View>
                  <NoxaMotionPressable accessibilityRole="button"
                    onPress={() => {
                      if (returnToDriveTogether) {
                        router.back();
                        return;
                      }
                      router.replace({
                        pathname: '/driver-profile/[id]',
                        params: { id: friend.userId },
                      });
                    }}
                    style={[styles.primaryWideButton]}>
                    <Text style={styles.primaryButtonText}>
                      {returnToDriveTogether ? t("BACK TO DRIVE TOGETHER") : t("OPEN PROFILE")}
                    </Text>
                    <Ionicons
                      name={returnToDriveTogether ? 'car-sport-outline' : 'arrow-forward'}
                      size={18}
                      color={colors.text}
                    />
                  </NoxaMotionPressable>
                  <NoxaMotionPressable accessibilityRole="button"
                    onPress={resetConnect}
                    style={[styles.textButton]}>
                    <Text style={styles.textButtonText}>{t("ADD ANOTHER DRIVER")}</Text>
                  </NoxaMotionPressable>
                </View>
              ) : preview ? (
                <View style={styles.previewState}>
                  <Text style={styles.sectionEyebrow}>{t("CONFIRM DRIVER")}</Text>
                  <Text style={styles.heroTitle}>{t("Add this person to your NOXA friends?")}</Text>
                  <View style={styles.previewCard}>
                    <ProfileAvatar
                      name={preview.displayName}
                      uri={preview.avatarUrl}
                      size={64}
                    />
                    <View style={styles.identityCopy}>
                      <Text style={styles.previewName}>{preview.displayName}</Text>
                      {preview.username ? (
                        <Text style={styles.previewMeta}>{formatUsername(preview.username)}</Text>
                      ) : (
                        <Text style={styles.previewMeta}>{t("NOXA driver")}</Text>
                      )}
                      <Text style={styles.previewStatus}>
                        {preview.alreadyFriends ? t("Already friends") : t("Ready to connect")}
                      </Text>
                    </View>
                  </View>

                  {error ? <Text style={styles.error}>{t(error)}</Text> : null}

                  <NoxaMotionPressable accessibilityRole="button" accessibilityState={{ disabled: redeeming, busy: redeeming }} accessibilityLabel={preview.alreadyFriends ? t("Open profile") : t("Add friend")}
                    disabled={redeeming}
                    onPress={() => void addFriend()}
                    style={[
                      styles.primaryWideButton,
                      redeeming && styles.disabled,
                    ]}>
                    {redeeming ? (
                      <ActivityIndicator color={colors.text} />
                    ) : (
                      <>
                        <Ionicons
                          name={preview.alreadyFriends ? 'person-circle-outline' : 'person-add'}
                          size={18}
                          color={colors.text}
                        />
                        <Text style={styles.primaryButtonText}>
                          {preview.alreadyFriends ? t("OPEN PROFILE") : t("ADD FRIEND")}
                        </Text>
                      </>
                    )}
                  </NoxaMotionPressable>
                  <NoxaMotionPressable accessibilityRole="button"
                    onPress={resetConnect}
                    style={[styles.textButton]}>
                    <Text style={styles.textButtonText}>{t("USE ANOTHER CODE")}</Text>
                  </NoxaMotionPressable>
                </View>
              ) : scannerOpen ? (
                <View style={styles.scannerState}>
                  <View style={styles.scannerHeader}>
                    <View>
                      <Text style={styles.sectionEyebrow}>{t("SCAN QR")}</Text>
                      <Text style={styles.scannerTitle}>{t("Point at a NOXA code.")}</Text>
                    </View>
                    <NoxaMotionPressable accessibilityRole="button"
                      accessibilityLabel={t("Close scanner")}
                      onPress={() => {
                        transitionStage('back', () => {
                          setScannerOpen(false);
                          setScannerLocked(false);
                        });
                      }}
                      style={styles.iconButton}>
                      <Ionicons name="close" size={20} color={colors.text} />
                    </NoxaMotionPressable>
                  </View>
                  <View style={styles.cameraCard}>
                    <CameraView
                      barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                      onBarcodeScanned={scannerLocked ? undefined : handleScan}
                      style={StyleSheet.absoluteFill}
                    />
                    <View pointerEvents="none" style={styles.scanOverlay}>
                      <View style={styles.scanFrame} />
                    </View>
                    {resolving ? (
                      <View style={styles.cameraLoading}>
                        <ActivityIndicator color={colors.text} size="large" />
                      </View>
                    ) : null}
                  </View>
                  {error ? <Text style={styles.error}>{t(error)}</Text> : null}
                </View>
              ) : (
                <ScrollView
                  keyboardShouldPersistTaps="handled"
                  contentContainerStyle={styles.content}
                  showsVerticalScrollIndicator={false}>
                  <View style={styles.shareIntro}>
                    <Text style={styles.sectionEyebrow}>{t("IN-PERSON CONNECT")}</Text>
                    <Text style={styles.heroTitle}>{t("Scan a driver. Add once. Drive later.")}</Text>
                    <Text style={styles.heroBody}>
                      {t("Scan their temporary QR or enter the code shown on their phone.")}
                    </Text>
                  </View>

                  <NoxaMotionPressable accessibilityRole="button"
                    onPress={() => void openScanner()}
                    style={[styles.scanButton]}>
                    <View style={styles.scanIcon}>
                      <Ionicons name="scan-outline" size={28} color={colors.text} />
                    </View>
                    <View style={styles.scanCopy}>
                      <Text style={styles.scanTitle}>{t("SCAN QR CODE")}</Text>
                      <Text style={styles.scanMeta}>{t("Fastest when both phones are together")}</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={19} color={colors.textQuiet} />
                  </NoxaMotionPressable>

                  <View style={styles.dividerRow}>
                    <View style={styles.divider} />
                    <Text style={styles.dividerText}>{t("OR ENTER CODE")}</Text>
                    <View style={styles.divider} />
                  </View>

                  <View style={styles.codeEntry}>
                    <TextInput
                      autoCapitalize="characters"
                      autoCorrect={false}
                      maxLength={12}
                      onChangeText={(value) => setCodeInput(formatQuickConnectCode(value))}
                      onSubmitEditing={() => {
                        if (canSubmitCode) void resolveValue(codeInput);
                      }}
                      placeholder="AB12-CD34-EF"
                      placeholderTextColor={colors.textQuiet}
                      returnKeyType="go"
                      selectionColor={colors.primary}
                      style={styles.codeInput}
                      value={codeInput}
                    />
                    <NoxaMotionPressable accessibilityRole="button" accessibilityState={{ disabled: !canSubmitCode || resolving, busy: resolving }} accessibilityLabel={t("Find driver from code")}
                      disabled={!canSubmitCode || resolving}
                      onPress={() => void resolveValue(codeInput)}
                      style={[
                        styles.codeGoButton,
                        (!canSubmitCode || resolving) && styles.disabled,
                      ]}>
                      {resolving ? (
                        <ActivityIndicator color={colors.text} size="small" />
                      ) : (
                        <Ionicons name="arrow-forward" size={20} color={colors.text} />
                      )}
                    </NoxaMotionPressable>
                  </View>

                  {error ? <Text style={styles.error}>{t(error)}</Text> : null}

                  <View style={styles.privacyCard}>
                    <Ionicons name="shield-checkmark-outline" size={20} color={colors.textMuted} />
                    <Text style={styles.privacyText}>
                      {t("Quick Connect does not expose your location, phone number or email.")}
                    </Text>
                  </View>
                </ScrollView>
              )}
            </View>
          )}
        </Animated.View>
      </View>
    </NoxaScreen>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    minHeight: 70,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  iconButton: {
    width: geometry.controlHeight.compact,
    height: geometry.controlHeight.compact,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
  },
  headerCopy: {
    flex: 1,
    alignItems: 'center',
  },
  headerSpacer: {
    width: 38,
  },
  eyebrow: {
    color: colors.textAccent,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1.4,
  },
  title: {
    color: colors.text,
    fontFamily: typography.fontFamily.display,
    fontSize: 20,
    lineHeight: 24,
    fontWeight: '900',
    letterSpacing: -0.3,
  },
  segment: {
    flexDirection: 'row',
    marginHorizontal: spacing.md,
    padding: 4,
    borderRadius: radius.button,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  segmentButton: {
    flex: 1,
    minHeight: geometry.controlHeight.compact,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderRadius: radius.button,
  },
  segmentButtonActive: {
    backgroundColor: colors.surfaceRaised,
  },
  segmentText: {
    color: colors.textMuted,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  segmentTextActive: {
    color: colors.text,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.lg,
    paddingBottom: 52,
    gap: spacing.lg,
  },
  stage: {
    flex: 1,
    minHeight: 0,
  },
  connectContent: {
    flex: 1,
    paddingTop: spacing.lg,
  },
  shareIntro: {
    gap: spacing.xs,
  },
  sectionEyebrow: {
    color: colors.textAccent,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.35,
  },
  heroTitle: {
    color: colors.text,
    fontFamily: typography.fontFamily.display,
    fontSize: 28,
    lineHeight: 31,
    fontWeight: '900',
    letterSpacing: -0.55,
  },
  heroBody: {
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 19,
  },
  identityRow: {
    minHeight: 70,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
  },
  avatar: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceRaised,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
  },
  avatarText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '900',
  },
  identityCopy: {
    flex: 1,
    minWidth: 0,
  },
  identityName: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '900',
  },
  identityMeta: {
    marginTop: 2,
    color: colors.textMuted,
    fontSize: 11,
  },
  timerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySubtle,
  },
  timerText: {
    color: colors.text,
    fontSize: 11,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  qrCard: {
    minHeight: 340,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    padding: spacing.lg,
    borderRadius: radius.hero,
    backgroundColor: '#111116',
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  qrSurface: {
    padding: 10,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
  },
  codeLabel: {
    marginTop: spacing.xs,
    color: colors.textQuiet,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
  codeValue: {
    color: colors.text,
    fontFamily: typography.fontFamily.display,
    fontSize: 24,
    fontWeight: '900',
    letterSpacing: 2.4,
  },
  actionRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  primaryButton: {
    minHeight: 48,
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderRadius: radius.button,
    backgroundColor: colors.primary,
  },
  secondaryButton: {
    minHeight: 48,
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderRadius: radius.button,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
  },
  primaryButtonText: {
    color: colors.text,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  secondaryButtonText: {
    color: colors.text,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  scannerState: {
    flex: 1,
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.lg,
  },
  scannerHeader: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  scannerTitle: {
    marginTop: 3,
    color: colors.text,
    fontSize: 17,
    fontWeight: '900',
  },
  cameraCard: {
    flex: 1,
    minHeight: 360,
    overflow: 'hidden',
    borderRadius: radius.hero,
    backgroundColor: '#000',
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  scanOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.18)',
  },
  scanFrame: {
    width: 235,
    height: 235,
    borderRadius: 26,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.92)',
  },
  cameraLoading: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.38)',
  },
  scanButton: {
    minHeight: 92,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    borderRadius: radius.hero,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  scanIcon: {
    width: 54,
    height: 54,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18,
    backgroundColor: colors.primary,
  },
  scanCopy: {
    flex: 1,
  },
  scanTitle: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '900',
  },
  scanMeta: {
    marginTop: 4,
    color: colors.textMuted,
    fontSize: 11,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  divider: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.borderStrong,
  },
  dividerText: {
    color: colors.textQuiet,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  codeEntry: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingLeft: spacing.md,
    paddingRight: 7,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  codeInput: {
    flex: 1,
    color: colors.text,
    fontFamily: typography.fontFamily.display,
    fontSize: 19,
    fontWeight: '900',
    letterSpacing: 1.8,
  },
  codeGoButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.button,
    backgroundColor: colors.primary,
  },
  previewState: {
    flex: 1,
    gap: spacing.lg,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.xl,
  },
  successState: {
    flex: 1,
    alignItems: 'stretch',
    justifyContent: 'center',
    gap: spacing.lg,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.xl,
  },
  successIcon: {
    width: 62,
    height: 62,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 31,
    backgroundColor: colors.primary,
  },
  previewCard: {
    minHeight: 92,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.hero,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  previewName: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '900',
  },
  previewMeta: {
    marginTop: 3,
    color: colors.textMuted,
    fontSize: 12,
  },
  previewStatus: {
    marginTop: 6,
    color: colors.textAccent,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  primaryWideButton: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: radius.button,
    backgroundColor: colors.primary,
  },
  textButton: {
    alignSelf: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  textButtonText: {
    color: colors.textMuted,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  privacyCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: 'rgba(255,255,255,0.025)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  privacyText: {
    flex: 1,
    color: colors.textMuted,
    fontSize: 11,
    lineHeight: 16,
  },
  error: {
    color: colors.textAccent,
    fontSize: 11.5,
    lineHeight: 16,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.78,
  },
  disabled: {
    opacity: 0.42,
  },
});
