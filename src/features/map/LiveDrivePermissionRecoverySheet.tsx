import { useLanguage } from '@/src/i18n/language';
import { Linking, Platform } from 'react-native';

import { NoxaConfirmationSheet } from '@/src/components/ui';

type Props = {
  visible: boolean;
  message: string;
  onCancel: () => void;
};

export function LiveDrivePermissionRecoverySheet({
  visible,
  message,
  onCancel,
}: Props) {
  const { t } = useLanguage();
  const isAndroid = Platform.OS === 'android';

  return (
    <NoxaConfirmationSheet
      body={t(message)}
      cancelTitle={t("Stay in Ghost")}
      confirmTitle={t("Open Settings")}
      eyebrow={t("BACKGROUND LOCATION")}
      footnote={
        isAndroid
          ? t("In Location permission, choose “Allow all the time”, then return to NOXA. Public will retry automatically.")
          : t("Set Location to “Always” and keep Precise Location enabled, then return to NOXA. Public will retry automatically.")
      }
      icon="settings-outline"
      onCancel={onCancel}
      onConfirm={() => {
        void Linking.openSettings();
      }}
      title={t("Stay visible while driving")}
      visible={visible}
    />
  );
}
