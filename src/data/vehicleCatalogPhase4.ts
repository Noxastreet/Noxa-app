import type { VehicleCatalogMake, VehicleYearRange } from "./vehicleCatalog";

const current = (from: number): VehicleYearRange => ({ from, to: null });

// Initial European-market expansion; launch years reflect EU availability,
// not an exhaustive global production history.
// Sources: BYD European DOLPHIN/SEAL announcement (2023), SEAL U launch (2024),
// MG Motor Europe ZS EV (2019), MG4 (2022), Polestar production announcements (2020–24).
export const vehicleCatalogPhase4: VehicleCatalogMake[] = [
  { id: "byd", name: "BYD", models: [
    { id: "atto-3", name: "ATTO 3", yearRanges: [current(2022)] },
    { id: "dolphin", name: "DOLPHIN", yearRanges: [current(2023)] },
    { id: "seal", name: "SEAL", yearRanges: [current(2023)] },
    { id: "seal-u", name: "SEAL U", yearRanges: [current(2024)] },
    { id: "han", name: "HAN", yearRanges: [current(2022)] },
    { id: "tang", name: "TANG", yearRanges: [current(2022)] },
  ] },
  { id: "mg", name: "MG", models: [
    { id: "zs-ev", name: "ZS EV", yearRanges: [current(2019)] },
    { id: "mg4", name: "MG4 Electric", yearRanges: [current(2022)] },
  ] },
  { id: "polestar", name: "Polestar", models: [
    { id: "2", name: "Polestar 2", yearRanges: [current(2020)] },
    { id: "3", name: "Polestar 3", yearRanges: [current(2024)] },
    { id: "4", name: "Polestar 4", yearRanges: [current(2024)] },
  ] },
];
