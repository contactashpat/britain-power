-- Things worth a reader's attention, worked out by the highlights service.
-- One row per fact: noticing it again (a daily record that moves on, or a
-- revised figure) overwrites the row but keeps when it was first noticed.
create table highlight (
  id                text primary key,
  system            text             not null,
  country           text             not null,
  indicator         text             not null,
  frequency         text             not null,
  kind              text             not null,
  period            date             not null,
  value             double precision not null,
  compared_period   date,
  compared_value    double precision,
  history_from      date             not null,
  noticed_at        timestamptz      not null
);

create index highlight_noticed_at on highlight (noticed_at desc);
