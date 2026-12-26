-- Measures of health and the health service, for England. A period is a day
-- for daily measures, and the first day of the week or month for the rest.
-- Past figures are revised, so a period's value is overwritten when a new
-- account arrives.
create table health_point (
  indicator  text             not null,
  period     date             not null,
  value      double precision not null,
  primary key (indicator, period)
);

create table health_indicator (
  indicator  text primary key,
  frequency  text not null
);
