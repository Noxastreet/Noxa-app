import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { NoxaLoadingState } from '@/src/components/ui';
import { queueLink, sharedTarget } from '@/src/features/social/links';

export default function OpenSharedLink() {
  const { kind, id } = useLocalSearchParams();
  useEffect(() => {
    queueLink(sharedTarget(kind, id));
    router.replace('/(tabs)');
  }, [kind, id]);
  return <NoxaLoadingState label="NOXA" />;
}
