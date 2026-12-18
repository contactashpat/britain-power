create extension if not exists timescaledb;

-- One row per fuel per reading. The primary key makes writes idempotent:
-- recording the same reading twice leaves one copy.
create table generation_reading (
  measured_at timestamptz      not null,
  fuel        text             not null,
  mw          double precision not null,
  primary key (measured_at, fuel)
);
select create_hypertable('generation_reading', 'measured_at');

-- Positive mw is importing into Britain, negative is exporting.
create table interconnector_reading (
  measured_at     timestamptz      not null,
  interconnector  text             not null,
  mw              double precision not null,
  primary key (measured_at, interconnector)
);
select create_hypertable('interconnector_reading', 'measured_at');
