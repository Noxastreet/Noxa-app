import { VEHICLE_CATALOG_YEAR } from '@/src/data/vehicleCatalog';
import { getCatalogVehicleMake, getCatalogVehicleModel, supportedVehicleTypes } from '@/src/data/vehicleCatalogRegistry';
import { isValidVehiclePickerSelection } from './selectors';
import type { VehiclePickerSelection } from './types';

export function normalizeManualVehicleIdentity(brand: string, model: string, yearText: string) {
  const clean = (value: string) => value.trim().replace(/\s+/g, ' ');
  const b = clean(brand);
  const m = clean(model);
  const y = yearText.trim();
  if (!b || !m || b.length > 60 || m.length > 60 || /[\u0000-\u001f\u007f]/.test(b + m)
    || !/^\d{4}$/.test(y) || Number(y) < 1886 || Number(y) > VEHICLE_CATALOG_YEAR) return null;
  return { brand: b, model: m, year: Number(y) };
}

export function resolveVehiclePickerIdentity(selection: VehiclePickerSelection) {
  const { vehicleType, makeId, modelId, generationId, year, manualIdentity } = selection;
  if (!vehicleType || !supportedVehicleTypes.includes(vehicleType) || !year) return null;
  if (manualIdentity) {
    if (makeId || modelId || generationId) return null;
    const manual = normalizeManualVehicleIdentity(manualIdentity.brand, manualIdentity.model, String(year));
    return manual ? { ...manual, makeId: null, modelId: null, generationId: null, vehicleType } : null;
  }
  if (!makeId || !modelId || !isValidVehiclePickerSelection(vehicleType, makeId, modelId, generationId, year)) return null;
  const make = getCatalogVehicleMake(vehicleType, makeId);
  const model = getCatalogVehicleModel(vehicleType, makeId, modelId);
  if (!make || !model) return null;
  return { brand: make.name, model: model.name, year, makeId, modelId, generationId, vehicleType };
}
