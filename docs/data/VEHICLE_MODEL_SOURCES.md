# Expanded vehicle models

This layer adds reviewed model/nameplate labels to existing NOXA makes. No new makes, existing make/model/generation IDs or legacy year data are changed.

## Data sources and attribution

* UK Department for Transport / Driver and Vehicle Licensing Agency, Vehicle licensing statistics, VEH0124 AM and NZ, year-end 2025, downloaded 9 December 2026: https://www.gov.uk/government/statistical-data-sets/vehicle-licensing-statistics-data-files
  * https://assets.publishing.service.gov.uk/media/69ef3c3a20a498c16734afd1/df_VEH0124_AM.csv
  * https://assets.publishing.service.gov.uk/media/69ef3c8520a498c16734afd2/df_VEH0124_NZ.csv
  * Contains public sector information licensed under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).
* U.S. Department of Energy and Environmental Protection Agency, Fuel Economy Data: https://www.fueleconomy.gov/feg/download.shtml ; downloaded from https://www.fueleconomy.gov/feg/epadata/vehicles.csv.zip on 9 December 2026.

## Method and limitations

Only reviewed missing nameplates are imported, not all raw registry strings or trim/engine variants. UK generic model names are normalized; observed manufacture years are collected from nonzero registry entries, including suppressed positive counts. EPA model-year observations are grouped by reviewed model-name prefix (longest matching prefix first). Observed years are compressed into contiguous ranges. Manufacturer/model labels may differ between markets. Years are **observations**, not verified global production windows; registry errors and missing model years are possible. No extrapolation to future years. The base catalog's years and generation IDs remain unchanged. The source does not establish an exhaustive worldwide catalogue. Additional historical and China-market models, alias review, accurate years, logos/images and physical device checks remain follow-up work. 

## Greece-market nameplates

The Greek industry association [SEAA registrations report, Jan–Oct 2026](https://seaa.gr/wp-content/uploads/2026/11/2026-10-seg-1.pdf) was used to prioritize missing labels, not to infer global production years. Catalog years are conservative selectable local vehicle years, not complete model-year or production histories.

* [Fiat Greece](https://www.fiat.gr/configurator/) lists **Grande Panda** separately from Panda, with Greek availability documented in the September 2025 price list.
* Opel documents [historic Frontera arrivals and late examples](https://www.media.stellantis.com/em-en/opel/press/trendsetter-and-bestseller-happy-30th-birthday-opel-frontera) (1991–2004) and the [modern Greek-market Frontera](https://www.media.stellantis.com/gr-el/opel/frontera-2024), shown in Greece in 2024 and selectable here for 2025–2026. The gap stays unselectable.
* [Toyota Hellas](https://www.toyota.gr/new-cars/toyota-c-hr-plus) lists **C-HR+** as a separate electric model; the existing C-HR ID stays unchanged.
* [MG Motor Greece](https://mgmotor.gr/model-mg-zs-max/) markets **ZS Max**, including a MY25 ZS Max Hybrid+ in its December 2025 Greek pricing. This is a market-specific picker label in the ZS family, not a claim that it is an unrelated platform. It does not replace existing ZS or ZS EV records.

## Generation coverage correction
- [Volkswagen Golf I](https://www.volkswagen-newsroom.com/en/golf-1-19741983-19467): add Mk1 (1974–1983), without changing existing generation IDs or Mk7 2020 estate availability ([Golf VII Variant](https://www.volkswagen-newsroom.com/en/golf-7-variant-20132020-20041)).
- [Opel Kadett and Astra history](https://www.media.stellantis.com/em-en/opel/press/opel-kadett-and-astra-90-years-as-defining-force-of-compact-class): Astra F/G/H/J/K/L main European generation periods, not exhaustive body style/market ranges. Model-level year ranges and all previous IDs remain unchanged. Owners may enter the exact make/model/year manually if their vehicle falls outside a curated generation or observed data.
