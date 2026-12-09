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
