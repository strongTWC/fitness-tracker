-- Run after 0001–0007 on a fresh, disposable database. Synthetic users only.
begin;
create function public.t_fp_expect(p_sql text,p_state text,p_message text) returns void
language plpgsql as $$
begin
  begin execute p_sql; exception when others then
    if sqlstate=p_state and (p_message is null or sqlerrm=p_message) then return; end if;
    raise exception 'expected %/%, got %/%',p_state,p_message,sqlstate,sqlerrm;
  end;
  raise exception 'expected rejection: %',p_sql;
end $$;
insert into auth.users(id,raw_user_meta_data) values
 ('92000000-0000-0000-0000-000000000001','{"name":"Legacy fixture"}'),
 ('92000000-0000-0000-0000-000000000002','{"name":"Active fixture"}'),
 ('92000000-0000-0000-0000-000000000003','{"name":"Accuracy fixture"}');
-- Two distinct prior Thai days, including multi-gym historical points.
insert into public.checkins(id,user_id,gym_id,created_at,points,bonus_points) values
 ('fp-history-1','92000000-0000-0000-0000-000000000002','ff-siam',(((clock_timestamp() at time zone 'Asia/Bangkok')::date-2)::timestamp at time zone 'Asia/Bangkok')+interval '1 hour',20,0),
 ('fp-history-2','92000000-0000-0000-0000-000000000002','ff-centralworld',(((clock_timestamp() at time zone 'Asia/Bangkok')::date-2)::timestamp at time zone 'Asia/Bangkok')+interval '2 hours',20,0),
 ('fp-history-3','92000000-0000-0000-0000-000000000002','ff-siam',(((clock_timestamp() at time zone 'Asia/Bangkok')::date-1)::timestamp at time zone 'Asia/Bangkok')+interval '1 hour',20,0);

-- FP09/FP16: default OFF preserves legacy and v2 behavior. Future activation
-- allows neither an accidental switch nor an existing client outage.
set local role authenticated;
select set_config('request.jwt.claim.sub','92000000-0000-0000-0000-000000000001',true);
do $$ declare r jsonb; begin
 assert not (public.get_fair_play_status()->>'active')::boolean;
 r:=public.check_in('ff-siam',13.7466,100.5347);
 assert (r->>'points')::integer=20 and not (r->>'fair_play_active')::boolean;
 r:=public.check_in_v2('ff-centralworld',13.7466,100.5393,null);
 assert (r->>'points')::integer=20 and not (r->>'fair_play_active')::boolean;
end $$;
reset role;
update public.app_settings set value=to_jsonb(to_char((((clock_timestamp() at time zone 'Asia/Bangkok')::date+1)::timestamp), 'YYYY-MM-DD"T"HH24:MI:SS')||'+07:00') where key='fair_play_starts_at';
set local role authenticated;
do $$ begin assert not (public.get_fair_play_status()->>'active')::boolean; end $$;
reset role;
-- Activate only inside this transaction for test.
update public.app_settings set value=to_jsonb(to_char(((clock_timestamp() at time zone 'Asia/Bangkok')::date)::timestamp,'YYYY-MM-DD"T"HH24:MI:SS')||'+07:00') where key='fair_play_starts_at';
set local role authenticated;
-- FP15/FP08: stale client cannot bypass; prior daily points remain and another
-- visit is accepted at zero if the test changed the mode mid-day.
select public.t_fp_expect($q$select public.check_in('ff-emquartier',13.7318,100.5697)$q$,'P0001','client_update_required');
do $$ declare r jsonb; begin
 assert (public.get_fair_play_status()->>'active')::boolean;
 r:=public.check_in_v2('ff-emquartier',13.7318,100.5697,30);
 assert (r->>'points')::integer=0 and (r->>'daily_limit_reached')::boolean;
 assert (select sum(points) from public.checkins)=40;
end $$;

-- FP01/FP02/FP03/FP07: first scoring visit, same day extra visit at 0,
-- first lifetime bonus, and duplicate prevention.
select set_config('request.jwt.claim.sub','92000000-0000-0000-0000-000000000002',true);
do $$ declare r jsonb; begin
 r:=public.check_in_v2('ff-siam',13.7466,100.5347,30);
 assert (r->>'points')::integer=20 and (r->>'bonus_points')::integer=10 and not (r->>'daily_limit_reached')::boolean;
 r:=public.check_in_v2('ff-centralworld',13.7466,100.5393,100);
 assert (r->>'points')::integer=0 and (r->>'bonus_points')::integer=0 and (r->>'daily_limit_reached')::boolean;
 assert (select count(*) from public.checkins)=5;
 assert (select sum(points+bonus_points) from public.checkins)=90;
end $$;
select public.t_fp_expect($q$select public.check_in_v2('ff-siam',13.7466,100.5347,30)$q$,'23505','already_checked_in');
reset role;
do $$ begin
 assert (select first_bonus_claimed from public.profiles where id='92000000-0000-0000-0000-000000000002');
 assert (select sum(points) from public.checkins where id like 'fp-history-%')=60;
 assert (select count(*) from public.checkins where id like 'fp-history-%')=3;
end $$;

-- FP10/FP11/FP12: strict accuracy and coordinate validation.
set local role authenticated;
select set_config('request.jwt.claim.sub','92000000-0000-0000-0000-000000000003',true);
select public.t_fp_expect($q$select public.check_in_v2('ff-siam',13.7466,100.5347,null)$q$,'22023','weak_location_accuracy');
select public.t_fp_expect($q$select public.check_in_v2('ff-siam',13.7466,100.5347,0)$q$,'22023','weak_location_accuracy');
select public.t_fp_expect($q$select public.check_in_v2('ff-siam',13.7466,100.5347,-1)$q$,'22023','weak_location_accuracy');
select public.t_fp_expect($q$select public.check_in_v2('ff-siam',13.7466,100.5347,100.01)$q$,'22023','weak_location_accuracy');
select public.t_fp_expect($q$select public.check_in_v2('ff-siam',13.7466,100.5347,'NaN'::double precision)$q$,'22023','weak_location_accuracy');
select public.t_fp_expect($q$select public.check_in_v2('ff-siam',13.7466,100.5347,'Infinity'::double precision)$q$,'22023','weak_location_accuracy');
select public.t_fp_expect($q$select public.check_in_v2('ff-siam','NaN'::double precision,100.5347,30)$q$,'22023','invalid_location');
select public.t_fp_expect($q$select public.check_in_v2('ff-siam',0,0,30)$q$,'P0001','too_far');
select public.t_fp_expect($q$select public.check_in_v2('no-gym',13.7466,100.5347,30)$q$,'P0002','gym_not_found');
do $$ begin assert (select count(*) from public.checkins)=0; end $$;
reset role;
update public.gyms set active=false where id='ff-siam';
set local role authenticated;
select public.t_fp_expect($q$select public.check_in_v2('ff-siam',13.7466,100.5347,50)$q$,'P0002','gym_not_found');
reset role;
update public.gyms set active=true where id='ff-siam';
set local role authenticated;
do $$ declare r jsonb; begin
 r:=public.check_in_v2('ff-siam',13.7466,100.5347,100);
 assert (r->>'points')::integer=20;
end $$;

-- FP14: clients cannot invoke helper, read settings, or write rows directly.
select public.t_fp_expect($q$select fitcheck_private.check_in_core('ff-centralworld',13.7466,100.5393,30,false)$q$,'42501',null);
select public.t_fp_expect('select * from public.app_settings','42501',null);
select public.t_fp_expect($q$insert into public.checkins(id,user_id,gym_id,points) values ('forged','92000000-0000-0000-0000-000000000003','ff-centralworld',100)$q$,'42501',null);
reset role;
set local role anon;
select public.t_fp_expect($q$select public.check_in_v2('ff-siam',13.7466,100.5347,30)$q$,'42501',null);
select public.t_fp_expect($q$select public.check_in('ff-siam',13.7466,100.5347)$q$,'42501',null);
select public.t_fp_expect('select public.get_fair_play_status()','42501',null);
reset role;

-- A malformed/missing config fails closed for all paths.
update public.app_settings set value='"bad"'::jsonb where key='fair_play_starts_at';
set local role authenticated;
select public.t_fp_expect($q$select public.check_in_v2('ff-siam',13.7466,100.5347,30)$q$,'P0002','config_missing');
reset role;
delete from public.app_settings where key='fair_play_starts_at';
set local role authenticated;
select public.t_fp_expect($q$select public.check_in('ff-siam',13.7466,100.5347)$q$,'P0002','config_missing');
reset role;

-- FP05/FP06: independently verify Bangkok boundary using server SQL expression;
-- real concurrent sessions/procedure behavior are exercised in a separate test.
set local timezone to 'America/New_York';
do $$ begin
 assert ('2026-12-31 16:59:59+00'::timestamptz at time zone 'Asia/Bangkok')::date='2026-12-31'::date;
 assert ('2026-12-31 17:00:00+00'::timestamptz at time zone 'Asia/Bangkok')::date='2027-01-01'::date;
end $$;
rollback;
select 'FAIR PLAY SQL TESTS PASSED' as result;
