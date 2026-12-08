-- Solo triggers de customers (1 resultado). Run y pegar CSV.
select tgname as trigger_name,
       pg_get_triggerdef(oid) as definition
from pg_trigger
where tgrelid = 'public.customers'::regclass
  and not tgisinternal
order by 1;
