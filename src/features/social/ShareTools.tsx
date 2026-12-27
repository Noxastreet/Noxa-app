import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Sharing from 'expo-sharing';
import { useRef, useState } from 'react';
import { Alert, Modal, PixelRatio, Platform, ScrollView, Share, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { captureRef, releaseCapture } from 'react-native-view-shot';

import { NoxaButton, NoxaIconButton, NoxaSheet } from '@/src/components/ui';
import { colors, spacing, typography } from '@/src/theme';
import { linkFor } from './links';
import { useSocialWords } from './words';

export function useImageShare() {
  const words = useSocialWords();
  const canvas = useRef<View>(null);
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  async function shareImage(title: string, width: number, height: number) {
    if (lock.current || !canvas.current) return;
    lock.current = true;
    setBusy(true);
    let uri: string | undefined;
    try {
      if (!(await Sharing.isAvailableAsync())) throw new Error();
      // iOS uses points with device scale. Android takes the output size in pixels.
      const scale = Platform.OS === 'ios' ? PixelRatio.get() : 1;
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      if (!canvas.current) return;
      uri = await captureRef(canvas.current, { result: 'tmpfile', format: 'png', width: width / scale, height: height / scale });
      const url = uri.startsWith('/') ? 'file://' + uri : uri;
      await Sharing.shareAsync(url, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: title });
    } catch {
      Alert.alert('NOXA', words.failed);
    } finally {
      if (uri) {
        const image = uri;
        // A receiving Android app may read the temporary URI just after the chooser closes.
        setTimeout(() => releaseCapture(image), Platform.OS === 'android' ? 120000 : 1000);
      }
      lock.current = false;
      setBusy(false);
    }
  }
  return { canvas, busy, shareImage };
}

function SharePanel({ url, sticker = false }: { url: string; sticker?: boolean }) {
  const words = useSocialWords();
  const [visible, setVisible] = useState(false);
  const [copied, setCopied] = useState(false);
  const { canvas, busy, shareImage } = useImageShare();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const size = Math.min(280, Math.floor(useWindowDimensions().width * 0.7));
  const open = () => { setCopied(false); setVisible(true); };
  const close = () => { if (!busy) setVisible(false); };
  const title = sticker ? words.sticker : words.invite;
  return (
    <>
      {sticker ? (
        <NoxaButton variant="secondary" title={title} onPress={open}
          leadingIcon={<Ionicons name="qr-code-outline" size={20} color={colors.text} />} />
      ) : <NoxaIconButton icon="share-outline" accessibilityLabel={title} onPress={open} variant="ghost" />}
      {visible ? <Modal visible transparent animationType={reduce ? 'none' : 'fade'} onRequestClose={close}>
        <ScrollView style={styles.overlay} contentContainerStyle={[styles.modal, { paddingTop: insets.top }]}>
          <NoxaSheet style={{ paddingBottom: spacing.lg + insets.bottom }} title={title}
            subtitle={sticker ? words.stickerHint : words.inviteHint}>
            {sticker ? (
              <View ref={canvas} collapsable={false} style={[styles.paper, { width: size, height: size }]}>
                <QRCode value={url} size={size} quietZone={Math.ceil(size * 0.12)}
                  backgroundColor={colors.white} color={colors.black} ecl="Q" />
              </View>
            ) : null}
            <NoxaButton fullWidth loading={busy} title={sticker ? words.print : words.share}
              onPress={() => {
                if (sticker) void shareImage(title, 1440, 1440);
                else void Share.share({ message: title + '\n' + url }).catch(() => Alert.alert('NOXA', words.failed));
              }} />
            <NoxaButton fullWidth variant="secondary" title={copied ? words.copied : words.link}
              onPress={() => void Clipboard.setStringAsync(url).then(ok => {
                if (ok) setCopied(true);
                else Alert.alert('NOXA', words.failed);
              }).catch(() => Alert.alert('NOXA', words.failed))} />
            <NoxaButton fullWidth variant="ghost" title={words.close} onPress={close} />
          </NoxaSheet>
        </ScrollView>
      </Modal> : null}
    </>
  );
}

export function InviteShare({ id }: { id: string }) {
  const url = linkFor('drive', id);
  return url ? <SharePanel url={url} /> : null;
}

export function VehicleSticker({ id, isPublic }: { id: string; isPublic: boolean }) {
  const words = useSocialWords();
  const url = linkFor('vehicle', id);
  if (!isPublic || !url) return <Text style={styles.hint}>{words.publicOnly}</Text>;
  return <SharePanel key={id} url={url} sticker />;
}

const styles = StyleSheet.create({
  overlay: { backgroundColor: colors.scrim },
  modal: { flexGrow: 1, justifyContent: 'flex-end' },
  paper: { backgroundColor: colors.white, alignSelf: 'center', justifyContent: 'center', alignItems: 'center' },
  hint: { ...typography.v2.body, color: colors.textQuiet },
});
