-- Read-only batch helper. Reuse the existing service-role-only read operation;
-- keep the table private and do not grant new schema/table privileges.
create function public.gsport_read_many_v1(paths text[])
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
 if paths is null or cardinality(paths) not between 1 and 8
    or exists (select 1 from unnest(paths) as item(k) where k is null or length(k) not between 1 and 1024) then
  raise sqlstate '22023' using message='invalid batch paths';
 end if;
 return (select jsonb_agg(public.gsport_v1('read', item.k) order by item.n)
         from unnest(paths) with ordinality as item(k,n));
end;
$$;
revoke all on function public.gsport_read_many_v1(text[]) from public, anon, authenticated;
grant execute on function public.gsport_read_many_v1(text[]) to service_role;
