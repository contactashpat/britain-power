-- Exports split by the pipeline they leave through. Null for readings taken before this was recorded.
alter table gas_flow_reading
  add column export_ireland      double precision,
  add column export_belgium      double precision,
  add column export_netherlands  double precision;
