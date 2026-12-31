-- How far below its plan the control room has told each station to run.
alter table station_output add column turned_down_mw double precision not null default 0;
