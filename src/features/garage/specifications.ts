type SpecificationSource = {
  color: string | null;
  horsepower: number | null;
  zero_to_hundred: number | null;
  transmission: string | null;
  drivetrain: string | null;
  tuning_stage: string | null;
};

type Translate = (key: string, values?: Record<string, string>) => string;

export function vehicleSpecifications(vehicle: SpecificationSource, t: Translate, locale: string) {
  const rows: { label: string; value: string }[] = [];
  const power = Number(vehicle.horsepower);
  const seconds = Number(vehicle.zero_to_hundred);
  if (Number.isFinite(power) && power > 0) {
    rows.push({ label: 'Power', value: power.toLocaleString(locale) + ' ' + t('HP') });
  }
  if (Number.isFinite(seconds) && seconds > 0) {
    rows.push({ label: '0–100 km/h', value: t('{value} s', { value: seconds.toLocaleString(locale) }) });
  }
  for (const [label, raw] of [
    ['Color', vehicle.color], ['Transmission', vehicle.transmission],
    ['Drivetrain', vehicle.drivetrain], ['Tuning', vehicle.tuning_stage],
  ] as const) {
    const value = raw?.trim();
    if (value) rows.push({ label, value: t(value) });
  }
  return rows;
}
