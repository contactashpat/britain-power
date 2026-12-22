-- One row per reading of the national gas network. Rates are in millions
-- of cubic metres a day; linepack is a volume in millions of cubic metres.
create table gas_flow_reading (
  measured_at     timestamptz      not null,
  supply          double precision not null,
  demand          double precision not null,
  linepack        double precision not null,
  local           double precision not null,
  power_stations  double precision not null,
  industry        double precision not null,
  storage         double precision not null,
  exports         double precision not null,
  primary key (measured_at)
);
select create_hypertable('gas_flow_reading', 'measured_at');

create table gas_entry_flow (
  measured_at timestamptz      not null,
  entry_id    text             not null,
  mcm_per_day double precision not null,
  primary key (measured_at, entry_id)
);
select create_hypertable('gas_entry_flow', 'measured_at');

-- The once-a-day figures. Only the newest of each is kept, in a single row.
create table gas_daily (
  only_row                  boolean          primary key default true check (only_row),
  observed_at               timestamptz      not null,
  price_gas_day             date,
  price_pence_per_kwh       double precision,
  storage_gas_day           date,
  storage_stock_kwh         double precision,
  storage_space_kwh         double precision,
  linepack_gas_day          date,
  linepack_opening          double precision,
  linepack_predicted_close  double precision,
  balancing_notice          boolean
);
