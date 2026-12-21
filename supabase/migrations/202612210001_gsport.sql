create schema if not exists gsport_private;
revoke all on schema gsport_private from public, anon, authenticated;
create table gsport_private.records (
 k text collate "C" primary key check(length(k) between 1 and 1024),
 payload jsonb not null,
 revision uuid not null default gen_random_uuid(),
 expires_at timestamptz not null
);
alter table gsport_private.records enable row level security;
revoke all on gsport_private.records from public, anon, authenticated;
create index records_expiry on gsport_private.records(expires_at);

create function public.gsport_v1(op text, path text, doc jsonb default null,
 expected uuid default null, days integer default 90, after_key text default '',
 deadline timestamptz default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare rev uuid;
begin
 if op='read' then
  return (select jsonb_build_object('profile',payload,'etag',revision,'expiresAt',expires_at)
          from gsport_private.records where k=path and expires_at>now());
 elsif op='list' then
  return (select coalesce(jsonb_agg(k order by k),'[]'::jsonb) from
    (select k from gsport_private.records where starts_with(k,path) and k>after_key
     and expires_at>now() order by k limit 100) page);
 elsif op='remove' then
  delete from gsport_private.records where k=path and (expected is null or revision=expected);
  if found or expected is null then return 'true'::jsonb; end if;
 elsif op in ('write','import') and doc is not null and days between 1 and 730 then
  if op='import' then
   if deadline is null or deadline<=now() or deadline>now()+interval '730 days' then
    raise exception 'invalid expiry';
   end if;
   insert into gsport_private.records(k,payload,expires_at) values(path,doc,deadline)
    on conflict do nothing returning revision into rev;
  elsif expected is null then
   insert into gsport_private.records as r(k,payload,expires_at)
    values(path,doc,now()+days*interval '24 hours')
    on conflict(k) do update set payload=excluded.payload,expires_at=excluded.expires_at,
     revision=gen_random_uuid() where r.expires_at<=now() returning revision into rev;
  else
   update gsport_private.records set payload=doc,revision=gen_random_uuid(),
    expires_at=now()+days*interval '24 hours'
    where k=path and revision=expected and expires_at>now() returning revision into rev;
  end if;
  if rev is not null then return jsonb_build_object('etag',rev); end if;
 else
  raise exception 'invalid operation';
 end if;
 raise sqlstate 'PT409' using message='precondition conflict';
end;
$$;
revoke all on function public.gsport_v1(text,text,jsonb,uuid,integer,text,timestamptz) from public,anon,authenticated;
grant execute on function public.gsport_v1(text,text,jsonb,uuid,integer,text,timestamptz) to service_role;
create extension if not exists pg_cron;
select cron.schedule('gsport-expiry','*/5 * * * *',
 'delete from gsport_private.records where expires_at<=now()');
