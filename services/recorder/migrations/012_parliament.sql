-- Seats held by each party in the House of Commons, one set a day, so a
-- by-election or a defection shows up as a change between two days.
create table parliament_seats (
  as_of         date    not null,
  party_id      integer not null,
  name          text    not null,
  abbreviation  text    not null,
  colour        text,
  seats         integer not null,
  role          text    not null,
  primary key (as_of, party_id)
);

-- Votes in the Commons. A vote never changes once counted, bar corrections.
create table parliament_division (
  id       integer     primary key,
  held_at  timestamptz not null,
  title    text        not null,
  ayes     integer     not null,
  noes     integer     not null
);
create index on parliament_division (held_at desc);

-- Bills, each row overwritten as the bill moves on.
create table parliament_bill (
  id                 integer     primary key,
  title              text        not null,
  current_house      text        not null,
  originating_house  text        not null,
  stage              text,
  is_act             boolean     not null,
  updated_at         timestamptz not null,
  next_sitting       date
);
create index on parliament_bill (updated_at desc);

-- The most-signed open petitions, and the Commons' coming business. Each
-- list is replaced whole every time it is read.
create table parliament_petition (
  id                    integer primary key,
  action                text    not null,
  signatures            integer not null,
  closes_on             date,
  government_responded  boolean not null,
  debate_on             date
);

create table parliament_business (
  id          integer primary key,
  date        date    not null,
  start_time  text,
  place       text    not null,
  kind        text    not null,
  title       text    not null,
  sort_order  integer not null
);

create table parliament_report (
  list         text        primary key,
  observed_at  timestamptz not null
);
