-- Fase H+ — geocerca POD + marca de stock aplicado en entrega
-- Prerrequisito: 021_delivery_pod.sql, 023_route_stop_dest.sql
-- Idempotente.

alter table public.route_stops
  add column if not exists stock_applied_at timestamptz;

alter table public.route_stops
  add column if not exists arrival_meters numeric(10, 1);

comment on column public.route_stops.stock_applied_at is
  'Cuándo se descontó inventario por esta entrega (o se marcó como ya cubierto por picking).';
comment on column public.route_stops.arrival_meters is
  'Distancia GPS del repartidor al destino al cerrar la parada (metros).';

-- Radio de entrega alineado con presencia de visitas (~100 m) + holgura GPS.
create or replace function public.delivery_geofence_radius_m()
returns numeric
language sql
immutable
as $$
  select 120::numeric;
$$;

revoke all on function public.delivery_geofence_radius_m() from public, anon;
grant execute on function public.delivery_geofence_radius_m() to authenticated, service_role;
