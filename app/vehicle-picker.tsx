import { router } from 'expo-router';
import { useState } from 'react';

import { NoxaScreen } from '@/src/components/ui';
import {
  VehicleFinalizeFlow,
  VehiclePicker,
  type VehiclePickerSelection,
} from '@/src/features/garage/vehicle-picker';

function closePicker() {
  router.replace('/garage');
}

export default function VehiclePickerScreen() {
  const [draft, setDraft] = useState<VehiclePickerSelection | null>(null);
  const [selection, setSelection] = useState<VehiclePickerSelection | null>(null);

  return (
    <NoxaScreen padded={false}>
      {selection ? (
        <VehicleFinalizeFlow
          selection={selection}
          onBackToPicker={() => { setDraft(selection); setSelection(null); }}
          onSaved={() => router.replace('/garage')}
        />
      ) : (
        <VehiclePicker initialSelection={draft} onCancel={closePicker} onComplete={setSelection} />
      )}
    </NoxaScreen>
  );
}
