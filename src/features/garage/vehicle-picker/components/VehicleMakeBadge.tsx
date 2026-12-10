import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { getVehicleMakeLogo } from '@/src/data/vehicleMakeArtwork';
import type { VehicleMakePickerItem } from '../types';
import { colors, radius } from '@/src/theme';

export function VehicleMakeBadge({ item }: { item: VehicleMakePickerItem }) {
  // A motorcycle may share a manufacturer name but not its exact emblem.
  const uri = item.vehicleType === 'car' ? getVehicleMakeLogo(item.makeId) : null;
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const initials = item.label.trim().split(/[\s-]+/).map(part => part[0] ?? '').join('').slice(0, 3).toUpperCase();
  const fallback = initials.length > 1 ? initials : item.label.slice(0, 3).toUpperCase();
  return <View accessible={false} importantForAccessibility="no-hide-descendants" style={styles.badge}>
    {uri && failedUri !== uri
      ? <Image source={{ uri }} style={styles.logo} resizeMode="contain" onError={() => setFailedUri(uri)} />
      : <Text numberOfLines={1} style={styles.text}>{fallback}</Text>}
  </View>;
}
const styles = StyleSheet.create({
  badge: { width: 36, height: 36, borderRadius: radius.md, backgroundColor: '#F3F4F6', alignItems: 'center', justifyContent: 'center' },
  logo: { width: 26, height: 26 },
  text: { fontSize: 10, fontWeight: '800', color: '#20242C' },
});
