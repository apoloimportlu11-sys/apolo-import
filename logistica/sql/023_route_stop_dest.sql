-- Destino planificado de cada parada (mapa/trazado antes del POD).
-- Prerrequisito: 005_routes_delivery.sql

alter table public.route_stops
  add column if not exists dest_lat double precision;

alter table public.route_stops
  add column if not exists dest_lng double precision;

comment on column public.route_stops.dest_lat is 'Latitud destino del local (planificada)';
comment on column public.route_stops.dest_lng is 'Longitud destino del local (planificada)';
