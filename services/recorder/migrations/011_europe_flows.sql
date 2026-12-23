-- Electricity crossing a border, in megawatts, as `country` measured it:
-- positive is coming in from `neighbour`. Every border is in here twice,
-- once from each side.
create table europe_flow (
  country      text             not null,
  neighbour    text             not null,
  measured_at  timestamptz      not null,
  import_mw    double precision not null,
  primary key (country, neighbour, measured_at)
);
select create_hypertable('europe_flow', 'measured_at');
