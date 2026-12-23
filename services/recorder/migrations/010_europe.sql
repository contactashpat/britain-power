-- Each country's generation by kind of source, in megawatts.
create table europe_generation (
  country      text             not null,
  measured_at  timestamptz      not null,
  nuclear      double precision not null,
  wind         double precision not null,
  solar        double precision not null,
  hydro        double precision not null,
  biomass      double precision not null,
  gas          double precision not null,
  coal         double precision not null,
  oil          double precision not null,
  other        double precision not null,
  net_import   double precision,
  primary key (country, measured_at)
);
select create_hypertable('europe_generation', 'measured_at');

-- Day-ahead wholesale prices, in euros a megawatt-hour.
create table europe_price (
  country       text             not null,
  period_start  timestamptz      not null,
  zone          text             not null,
  eur_per_mwh   double precision not null,
  primary key (country, period_start)
);
select create_hypertable('europe_price', 'period_start');
