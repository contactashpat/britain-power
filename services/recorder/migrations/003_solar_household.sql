-- Both half-hourly, so small enough to stay as ordinary tables.

-- Estimated solar output. A period is rewritten as the estimate is revised.
create table solar_reading (
  period_start timestamptz      primary key,
  mw           double precision not null
);

create table household_price_reading (
  period_start  timestamptz      primary key,
  pence_per_kwh double precision not null
);
