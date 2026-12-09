import type { VehicleCatalogMake } from "./vehicleCatalog";

// Curated Greek-market coverage, not an exhaustive production-history database.
// New-registration priority: https://recharger.gr/brands?from=2026-01&to=2026-10
// Greek model availability: https://www.gazzetta.gr/gmotion/2561645/kineziki-epelasi-stin-ellada-oles-oi-markes-kai-ta-montela-poy-diatithentai-simera
// KGM: https://www.kgm.com.gr/ ; Chery: https://www.chery.gr/
// Used-market coverage: Daihatsu, Daewoo and SsangYong listings on car.gr.
// Year ranges are initial model/market ranges, not independently verified VIN histories.
// Keep KGM and SsangYong separate for the badge on legacy vehicles.
export const vehicleCatalogPhase5: VehicleCatalogMake[] = [
  { id: "chery", name: "Chery", models: [
    { id: "tiggo-4", name: "Tiggo 4", yearRanges: [{ from: 2017, to: null }] },
    { id: "tiggo-7", name: "Tiggo 7", yearRanges: [{ from: 2016, to: null }] },
    { id: "tiggo-8", name: "Tiggo 8", yearRanges: [{ from: 2018, to: null }] },
  ] },
  { id: "omoda", name: "Omoda", models: [
    { id: "5", name: "Omoda 5", yearRanges: [{ from: 2022, to: null }] },
    { id: "5-ev", name: "Omoda 5 EV", yearRanges: [{ from: 2024, to: null }] },
    { id: "9", name: "Omoda 9", yearRanges: [{ from: 2023, to: null }] },
  ] },
  { id: "aion", name: "Aion (GAC)", models: [
    { id: "v", name: "Aion V", yearRanges: [{ from: 2020, to: null }] },
    { id: "ut", name: "Aion UT", yearRanges: [{ from: 2025, to: null }] },
  ] },
  { id: "changan", name: "Changan", models: [
    { id: "deepal-s05", name: "Deepal S05", yearRanges: [{ from: 2024, to: null }] },
    { id: "deepal-s07", name: "Deepal S07", yearRanges: [{ from: 2023, to: null }] },
  ] },
  { id: "geely", name: "Geely", models: [
    { id: "ex5", name: "EX5 / E5", yearRanges: [{ from: 2024, to: null }] },
    { id: "starray", name: "Starray", yearRanges: [{ from: 2023, to: null }] },
  ] },
  { id: "leapmotor", name: "Leapmotor", models: [
    { id: "t03", name: "T03", yearRanges: [{ from: 2020, to: null }] },
    { id: "c10", name: "C10", yearRanges: [{ from: 2024, to: null }] },
    { id: "b10", name: "B10", yearRanges: [{ from: 2025, to: null }] },
  ] },
  { id: "jaecoo", name: "Jaecoo", models: [
    { id: "7", name: "Jaecoo 7", yearRanges: [{ from: 2023, to: null }] },
    { id: "5", name: "Jaecoo 5", yearRanges: [{ from: 2025, to: null }] },
  ] },
  { id: "zeekr", name: "Zeekr", models: [
    { id: "001", name: "001", yearRanges: [{ from: 2021, to: null }] },
    { id: "x", name: "X", yearRanges: [{ from: 2023, to: null }] },
    { id: "7x", name: "7X", yearRanges: [{ from: 2024, to: null }] },
  ] },
  { id: "xpeng", name: "XPeng", models: [
    { id: "g6", name: "G6", yearRanges: [{ from: 2023, to: null }] },
    { id: "g9", name: "G9", yearRanges: [{ from: 2022, to: null }] },
  ] },
  { id: "kgm", name: "KGM", models: [
    { id: "tivoli", name: "Tivoli", yearRanges: [{ from: 2023, to: null }] },
    { id: "korando", name: "Korando", yearRanges: [{ from: 2023, to: null }] },
    { id: "torres", name: "Torres", yearRanges: [{ from: 2023, to: null }] },
    { id: "torres-evx", name: "Torres EVX", yearRanges: [{ from: 2023, to: null }] },
    { id: "actyon", name: "Actyon", yearRanges: [{ from: 2024, to: null }] },
    { id: "rexton", name: "Rexton", yearRanges: [{ from: 2023, to: null }] },
    { id: "musso", name: "Musso", yearRanges: [{ from: 2023, to: null }] },
  ] },
  { id: "lynk-co", name: "Lynk & Co", models: [
    { id: "01", name: "01", yearRanges: [{ from: 2017, to: null }] },
    { id: "02", name: "02 (EV)", yearRanges: [{ from: 2024, to: null }] },
  ] },
  { id: "nio", name: "NIO", models: [
    { id: "et5", name: "ET5", yearRanges: [{ from: 2022, to: null }] },
    { id: "et5-touring", name: "ET5 Touring", yearRanges: [{ from: 2023, to: null }] },
    { id: "el6", name: "EL6", yearRanges: [{ from: 2023, to: null }] },
    { id: "el8", name: "EL8", yearRanges: [{ from: 2024, to: null }] },
  ] },
  { id: "dfsk", name: "DFSK", models: [
    { id: "500", name: "500", yearRanges: [{ from: 2020, to: null }] },
    { id: "600", name: "600", yearRanges: [{ from: 2022, to: null }] },
    { id: "e5", name: "E5", yearRanges: [{ from: 2023, to: null }] },
  ] },
  { id: "dongfeng", name: "Dongfeng", models: [
    { id: "box", name: "Box", yearRanges: [{ from: 2023, to: null }] },
  ] },
  { id: "yudo", name: "Yudo", models: [
    { id: "3", name: "Yudo 3", yearRanges: [{ from: 2023, to: null }] },
  ] },
  { id: "swm", name: "SWM", models: [
    { id: "g01", name: "G01", yearRanges: [{ from: 2018, to: null }] },
    { id: "g01f", name: "G01F", yearRanges: [{ from: 2019, to: null }] },
  ] },
  { id: "voyah", name: "Voyah", models: [
    { id: "free", name: "Free", yearRanges: [{ from: 2021, to: null }] },
    { id: "dream", name: "Dream", yearRanges: [{ from: 2022, to: null }] },
  ] },
  { id: "daihatsu", name: "Daihatsu", models: [
    { id: "terios", name: "Terios", yearRanges: [{ from: 1997, to: 2017 }] },
    { id: "sirion", name: "Sirion", yearRanges: [{ from: 1998, to: 2011 }] },
    { id: "cuore", name: "Cuore", yearRanges: [{ from: 1980, to: 2012 }] },
    { id: "materia", name: "Materia", yearRanges: [{ from: 2006, to: 2013 }] },
    { id: "copen", name: "Copen", yearRanges: [{ from: 2002, to: 2012 }] },
    { id: "feroza", name: "Feroza", yearRanges: [{ from: 1989, to: 1998 }] },
  ] },
  { id: "daewoo", name: "Daewoo", models: [
    { id: "matiz", name: "Matiz", yearRanges: [{ from: 1998, to: 2005 }] },
    { id: "lanos", name: "Lanos", yearRanges: [{ from: 1997, to: 2005 }] },
    { id: "nubira", name: "Nubira", yearRanges: [{ from: 1997, to: 2004 }] },
    { id: "kalos", name: "Kalos", yearRanges: [{ from: 2002, to: 2005 }] },
    { id: "lacetti", name: "Lacetti", yearRanges: [{ from: 2002, to: 2005 }] },
  ] },
  { id: "ssangyong", name: "SsangYong", models: [
    { id: "korando", name: "Korando", yearRanges: [{ from: 1983, to: 2023 }] },
    { id: "rexton", name: "Rexton", yearRanges: [{ from: 2001, to: 2023 }] },
    { id: "kyron", name: "Kyron", yearRanges: [{ from: 2005, to: 2014 }] },
    { id: "actyon", name: "Actyon", yearRanges: [{ from: 2005, to: 2018 }] },
    { id: "rodius", name: "Rodius", yearRanges: [{ from: 2004, to: 2019 }] },
    { id: "tivoli", name: "Tivoli", yearRanges: [{ from: 2015, to: 2023 }] },
    { id: "musso", name: "Musso", yearRanges: [{ from: 1993, to: 2005 }] },
    { id: "torres", name: "Torres", yearRanges: [{ from: 2022, to: 2023 }] },
  ] },
];
