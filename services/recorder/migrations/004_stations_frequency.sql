-- Only the newest plan per station is kept: the page shows "right now".
create table station_output (
  station_id  text             primary key,
  measured_at timestamptz      not null,
  mw          double precision not null
);

-- A sample every 15 seconds.
create table frequency_reading (
  measured_at timestamptz      not null,
  hz          double precision not null,
  primary key (measured_at)
);
select create_hypertable('frequency_reading', 'measured_at');
