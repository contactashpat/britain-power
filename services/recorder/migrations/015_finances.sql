-- Measures of the public finances, for the UK. A period is the first day of
-- a month. Money that flows is held as the total over the twelve months
-- ending with that month, in billions of pounds. Past figures are revised,
-- so a period's value is overwritten when a new account arrives.
create table finances_point (
  indicator  text             not null,
  period     date             not null,
  value      double precision not null,
  primary key (indicator, period)
);

create table finances_indicator (
  indicator        text primary key,
  frequency        text not null default 'monthly',
  released_on      date,
  next_release_on  date
);
