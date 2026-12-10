-- Checklist post 021 / 021b (ejecutar en SQL Editor)

-- 1) Columnas POD
select column_name, data_type
from information_schema.columns
where table_schema = 'public'
  and table_name = 'route_stops'
  and column_name in (
    'received_by_name',
    'received_by_doc',
    'received_by_relation',
    'collection_method',
    'collection_amount',
    'bounce_reason'
  )
order by column_name;

-- 2) Tabla evidencias
select to_regclass('public.route_stop_evidences') as route_stop_evidences;

-- 3) Helper
select public.route_stop_accessible('00000000-0000-0000-0000-000000000000'::uuid) as helper_ok;

-- 4) Bucket
select id, public, file_size_limit
from storage.buckets
where id = 'delivery-evidences';
