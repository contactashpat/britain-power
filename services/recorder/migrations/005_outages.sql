-- The power cuts each operator has open now. An operator's rows are replaced
-- as a set each time it reports, so a restored cut disappears.
create table outage (
  operator             text        not null,
  id                   text        not null,
  kind                 text        not null,
  started_at           timestamptz,
  estimated_restore_at timestamptz,
  customers            integer     not null,
  area                 text,
  lon                  double precision,
  lat                  double precision,
  primary key (operator, id)
);

-- When each operator last reported, even if it reported no cuts at all.
create table outage_report (
  operator    text        primary key,
  observed_at timestamptz not null
);
