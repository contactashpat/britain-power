-- The weather at each place, every 15 minutes. Each row carries the place's
-- name and position, so the list of places lives only in the reader.
create table weather_reading (
  measured_at    timestamptz      not null,
  place_id       text             not null,
  name           text             not null,
  lon            double precision not null,
  lat            double precision not null,
  temperature_c  double precision not null,
  wind_mph       double precision not null,
  gust_mph       double precision,
  rain_mm        double precision not null,
  code           integer          not null,
  primary key (place_id, measured_at)
);
select create_hypertable('weather_reading', 'measured_at');

-- Severe weather warnings. The whole list is replaced each time it is read.
create table weather_warning (
  id      text primary key,
  level   text not null,
  title   text not null,
  detail  text,
  link    text
);

create table weather_warning_report (
  only_row    boolean     primary key default true check (only_row),
  observed_at timestamptz not null
);
