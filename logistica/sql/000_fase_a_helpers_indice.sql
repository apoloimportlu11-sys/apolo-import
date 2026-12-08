-- Solo índice de primaria única (1 resultado). Run y pegar CSV.
select indexname, indexdef
from pg_indexes
where schemaname = 'public'
  and tablename = 'customer_assignments'
  and indexname = 'customer_assignments_one_primary_per_customer_idx';
