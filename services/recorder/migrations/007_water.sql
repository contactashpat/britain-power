-- Flood warnings in force. The whole list is replaced each time it is read.
create table flood_warning (
  id            text        primary key,
  severity      text        not null,
  area          text        not null,
  county        text,
  river_or_sea  text,
  raised_at     timestamptz,
  lon           double precision,
  lat           double precision
);

-- When the list was last read: the guard against an older list replacing a newer one.
create table flood_report (
  only_row    boolean     primary key default true check (only_row),
  observed_at timestamptz not null
);

-- Where rivers are measured and the range each usually stays within.
create table river_station (
  id            text             primary key,
  name          text             not null,
  river         text,
  lon           double precision not null,
  lat           double precision not null,
  typical_low   double precision not null,
  typical_high  double precision not null
);

-- Only the newest level per station is kept: the page shows "right now".
create table river_level (
  station_id  text             primary key,
  level       double precision not null,
  measured_at timestamptz      not null
);

-- One row per 15-minute window, summed up over all rain gauges.
create table rainfall_reading (
  measured_at timestamptz      not null,
  gauges      integer          not null,
  raining     integer          not null,
  mean_mm     double precision not null,
  max_mm      double precision not null,
  primary key (measured_at)
);
select create_hypertable('rainfall_reading', 'measured_at');
