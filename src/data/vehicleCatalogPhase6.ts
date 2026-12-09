import type { VehicleCatalogMake } from "./vehicleCatalog";

// Recognizable international, enthusiast and legacy marques; not a Greek sales ranking.
// Greek registration context: https://recharger.gr/brands?from=2026-01&to=2026-10
// Local Chinese marques: https://www.gazzetta.gr/gmotion/2458898/apokleietai-na-tis-breis-oles-20-kinezikes-markes-aytokiniton-stin-ellada
// Used vehicles: https://www.car.gr/cars/
// Proton history: https://www.proton.com/corporate/milestones
// Initial approximate model-year ranges; not VIN verification. No existing IDs changed.
export const vehicleCatalogPhase6: VehicleCatalogMake[] = [
  { id: "lada", name: "Lada", models: [
    { id: "niva", name: "Niva", yearRanges: [{"from":1977,"to":null}] },
    { id: "2105", name: "2105", yearRanges: [{"from":1980,"to":2010}] },
    { id: "2107", name: "2107", yearRanges: [{"from":1982,"to":2014}] },
    { id: "samara", name: "Samara", yearRanges: [{"from":1984,"to":2013}] },
    { id: "granta", name: "Granta", yearRanges: [{"from":2011,"to":null}] },
    { id: "vesta", name: "Vesta", yearRanges: [{"from":2015,"to":null}] },
  ] },
  { id: "rover", name: "Rover", models: [
    { id: "25", name: "25", yearRanges: [{"from":1999,"to":2005}] },
    { id: "45", name: "45", yearRanges: [{"from":1999,"to":2005}] },
    { id: "75", name: "75", yearRanges: [{"from":1998,"to":2005}] },
    { id: "200", name: "200", yearRanges: [{"from":1984,"to":1999}] },
    { id: "400", name: "400", yearRanges: [{"from":1990,"to":1999}] },
    { id: "600", name: "600", yearRanges: [{"from":1993,"to":1999}] },
  ] },
  { id: "isuzu", name: "Isuzu", models: [
    { id: "d-max", name: "D-Max", yearRanges: [{"from":2002,"to":null}] },
    { id: "mu-x", name: "MU-X", yearRanges: [{"from":2013,"to":null}] },
    { id: "trooper", name: "Trooper", yearRanges: [{"from":1981,"to":2002}] },
  ] },
  { id: "aston-martin", name: "Aston Martin", models: [
    { id: "db9", name: "DB9", yearRanges: [{"from":2004,"to":2016}] },
    { id: "db11", name: "DB11", yearRanges: [{"from":2016,"to":2023}] },
    { id: "db12", name: "DB12", yearRanges: [{"from":2023,"to":null}] },
    { id: "vantage", name: "Vantage", yearRanges: [{"from":2005,"to":null}] },
    { id: "dbx", name: "DBX", yearRanges: [{"from":2020,"to":null}] },
    { id: "dbs-superleggera", name: "DBS Superleggera", yearRanges: [{"from":2018,"to":2023}] },
  ] },
  { id: "mclaren", name: "McLaren", models: [
    { id: "mp4-12c", name: "MP4-12C", yearRanges: [{"from":2011,"to":2014}] },
    { id: "570s", name: "570S", yearRanges: [{"from":2015,"to":2021}] },
    { id: "720s", name: "720S", yearRanges: [{"from":2017,"to":2023}] },
    { id: "750s", name: "750S", yearRanges: [{"from":2023,"to":null}] },
    { id: "artura", name: "Artura", yearRanges: [{"from":2021,"to":null}] },
    { id: "gt", name: "GT", yearRanges: [{"from":2019,"to":2023}] },
  ] },
  { id: "rolls-royce", name: "Rolls-Royce", models: [
    { id: "phantom", name: "Phantom", yearRanges: [{"from":2003,"to":null}] },
    { id: "ghost", name: "Ghost", yearRanges: [{"from":2009,"to":null}] },
    { id: "wraith", name: "Wraith", yearRanges: [{"from":2013,"to":2023}] },
    { id: "dawn", name: "Dawn", yearRanges: [{"from":2015,"to":2023}] },
    { id: "cullinan", name: "Cullinan", yearRanges: [{"from":2018,"to":null}] },
    { id: "spectre", name: "Spectre", yearRanges: [{"from":2023,"to":null}] },
  ] },
  { id: "cadillac", name: "Cadillac", models: [
    { id: "cts", name: "CTS", yearRanges: [{"from":2002,"to":2019}] },
    { id: "ats", name: "ATS", yearRanges: [{"from":2012,"to":2019}] },
    { id: "escalade", name: "Escalade", yearRanges: [{"from":1998,"to":null}] },
    { id: "xt5", name: "XT5", yearRanges: [{"from":2016,"to":null}] },
    { id: "ct5", name: "CT5", yearRanges: [{"from":2019,"to":null}] },
    { id: "lyriq", name: "LYRIQ", yearRanges: [{"from":2022,"to":null}] },
  ] },
  { id: "buick", name: "Buick", models: [
    { id: "regal", name: "Regal", yearRanges: [{"from":1973,"to":null}] },
    { id: "encore", name: "Encore", yearRanges: [{"from":2012,"to":2022}] },
    { id: "envision", name: "Envision", yearRanges: [{"from":2014,"to":null}] },
    { id: "enclave", name: "Enclave", yearRanges: [{"from":2007,"to":null}] },
    { id: "skylark", name: "Skylark", yearRanges: [{"from":1961,"to":1998}] },
  ] },
  { id: "gmc", name: "GMC", models: [
    { id: "sierra", name: "Sierra", yearRanges: [{"from":1998,"to":null}] },
    { id: "yukon", name: "Yukon", yearRanges: [{"from":1991,"to":null}] },
    { id: "terrain", name: "Terrain", yearRanges: [{"from":2009,"to":null}] },
    { id: "acadia", name: "Acadia", yearRanges: [{"from":2006,"to":null}] },
    { id: "hummer-ev", name: "Hummer EV", yearRanges: [{"from":2021,"to":null}] },
  ] },
  { id: "hummer", name: "Hummer", models: [
    { id: "h1", name: "H1", yearRanges: [{"from":1992,"to":2006}] },
    { id: "h2", name: "H2", yearRanges: [{"from":2002,"to":2009}] },
    { id: "h3", name: "H3", yearRanges: [{"from":2005,"to":2010}] },
  ] },
  { id: "lincoln", name: "Lincoln", models: [
    { id: "town-car", name: "Town Car", yearRanges: [{"from":1980,"to":2011}] },
    { id: "navigator", name: "Navigator", yearRanges: [{"from":1997,"to":null}] },
    { id: "aviator", name: "Aviator", yearRanges: [{"from":2002,"to":2005},{"from":2019,"to":null}] },
    { id: "mkz", name: "MKZ", yearRanges: [{"from":2006,"to":2020}] },
    { id: "nautilus", name: "Nautilus", yearRanges: [{"from":2018,"to":null}] },
  ] },
  { id: "acura", name: "Acura", models: [
    { id: "integra", name: "Integra", yearRanges: [{"from":1986,"to":2001},{"from":2022,"to":null}] },
    { id: "nsx", name: "NSX", yearRanges: [{"from":1990,"to":2005},{"from":2016,"to":2022}] },
    { id: "tlx", name: "TLX", yearRanges: [{"from":2014,"to":2025}] },
    { id: "rdx", name: "RDX", yearRanges: [{"from":2006,"to":null}] },
    { id: "mdx", name: "MDX", yearRanges: [{"from":2000,"to":null}] },
  ] },
  { id: "pontiac", name: "Pontiac", models: [
    { id: "firebird", name: "Firebird", yearRanges: [{"from":1967,"to":2002}] },
    { id: "gto", name: "GTO", yearRanges: [{"from":1964,"to":1974},{"from":2004,"to":2006}] },
    { id: "solstice", name: "Solstice", yearRanges: [{"from":2005,"to":2009}] },
    { id: "grand-prix", name: "Grand Prix", yearRanges: [{"from":1962,"to":2008}] },
    { id: "vibe", name: "Vibe", yearRanges: [{"from":2002,"to":2010}] },
  ] },
  { id: "alpine", name: "Alpine", models: [
    { id: "a110", name: "A110", yearRanges: [{"from":1962,"to":1977},{"from":2017,"to":null}] },
    { id: "a290", name: "A290", yearRanges: [{"from":2024,"to":null}] },
    { id: "a310", name: "A310", yearRanges: [{"from":1971,"to":1985}] },
  ] },
  { id: "ineos", name: "INEOS", models: [
    { id: "grenadier", name: "Grenadier", yearRanges: [{"from":2022,"to":null}] },
    { id: "quartermaster", name: "Quartermaster", yearRanges: [{"from":2023,"to":null}] },
  ] },
  { id: "seres", name: "Seres", models: [
    { id: "3", name: "Seres 3", yearRanges: [{"from":2020,"to":null}] },
    { id: "5", name: "Seres 5", yearRanges: [{"from":2022,"to":null}] },
  ] },
  { id: "maxus", name: "Maxus", models: [
    { id: "mifa-9", name: "MIFA 9", yearRanges: [{"from":2022,"to":null}] },
    { id: "t90-ev", name: "T90 EV", yearRanges: [{"from":2022,"to":null}] },
    { id: "t60", name: "T60", yearRanges: [{"from":2016,"to":null}] },
    { id: "euniq-5", name: "EUNIQ 5", yearRanges: [{"from":2020,"to":null}] },
  ] },
  { id: "baic", name: "BAIC", models: [
    { id: "x35", name: "X35", yearRanges: [{"from":2016,"to":null}] },
    { id: "x55", name: "X55", yearRanges: [{"from":2016,"to":null}] },
    { id: "bj40", name: "BJ40", yearRanges: [{"from":2013,"to":null}] },
  ] },
  { id: "ram", name: "Ram", models: [
    { id: "1500", name: "1500", yearRanges: [{"from":2010,"to":null}] },
    { id: "2500", name: "2500", yearRanges: [{"from":2010,"to":null}] },
    { id: "3500", name: "3500", yearRanges: [{"from":2010,"to":null}] },
    { id: "promaster-city", name: "ProMaster City", yearRanges: [{"from":2014,"to":2022}] },
  ] },
  { id: "proton", name: "Proton", models: [
    { id: "saga", name: "Saga", yearRanges: [{"from":1985,"to":null}] },
    { id: "wira", name: "Wira", yearRanges: [{"from":1993,"to":2009}] },
    { id: "satria", name: "Satria", yearRanges: [{"from":1994,"to":2005}] },
    { id: "x50", name: "X50", yearRanges: [{"from":2020,"to":null}] },
    { id: "x70", name: "X70", yearRanges: [{"from":2018,"to":null}] },
  ] },
];
