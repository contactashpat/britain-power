-- Half-hourly, so small enough to stay as ordinary tables.
create table price_reading (
  period_start timestamptz      primary key,
  gbp_per_mwh  double precision not null,
  volume_mwh   double precision not null
);

-- A period is written first as a forecast and again once measured.
create table carbon_reading (
  period_start           timestamptz      primary key,
  forecast_grams_per_kwh double precision not null,
  actual_grams_per_kwh   double precision,
  rating                 text             not null
);
