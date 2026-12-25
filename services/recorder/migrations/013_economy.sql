-- Measures of the economy. A period is a day for daily measures, and the
-- first day of the month or quarter for the rest. Statisticians revise past
-- figures, so a period's value is overwritten when a new account arrives.
create table economy_point (
  indicator  text             not null,
  period     date             not null,
  value      double precision not null,
  primary key (indicator, period)
);

create table economy_indicator (
  indicator        text primary key,
  frequency        text not null,
  released_on      date,
  next_release_on  date
);
