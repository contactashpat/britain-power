-- The economy tables now hold more than one country. Everything recorded so
-- far is Britain's. A country is a two-letter ISO code.
alter table economy_point add column country text not null default 'GB';
alter table economy_point drop constraint economy_point_pkey;
alter table economy_point add primary key (country, indicator, period);

alter table economy_indicator add column country text not null default 'GB';
alter table economy_indicator drop constraint economy_indicator_pkey;
alter table economy_indicator add primary key (country, indicator);
