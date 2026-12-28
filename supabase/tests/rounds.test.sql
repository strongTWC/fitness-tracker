-- Run after 0005, 0006, and rounds.fixture.sql on a disposable DB.
-- Assertions below also validate fixtures survive reapplying 0006.
begin;
create function public.t_round_expect(p_sql text,p_state text) returns void
language plpgsql as $$
begin
  begin execute p_sql;
  exception when others then
    if sqlstate=p_state then return; end if;
    raise exception 'expected SQLSTATE %, got %: %',p_state,sqlstate,sqlerrm;
  end;
  raise exception 'expected rejection: %',p_sql;
end $$;

-- T01: existing row, check-in history and exact RLS configuration
do $$ begin
  assert (select started_at from public.group_round_starts where group_id='91000000-0000-0000-0000-000000000001' and month='2026-12')
         = '2026-12-15 05:00:00+00'::timestamptz, 'cutoff not preserved';
  assert (select count(*) from public.checkins where id like 'round-%')=7, 'history changed';
  assert (select relrowsecurity from pg_class where oid='public.group_round_starts'::regclass);
  assert not exists(select 1 from pg_policy where polrelid='public.group_round_starts'::regclass);
end $$;
select public.t_round_expect($q$insert into public.group_round_starts values ('91000000-0000-0000-0000-000000000001','2026-13',now())$q$,'23514');
select public.t_round_expect($q$insert into public.group_round_starts values ('91000000-0000-0000-0000-000000000001','2026-12',now())$q$,'23505');

set local role authenticated;
select set_config('request.jwt.claim.sub','90000000-0000-0000-0000-000000000001',true);
-- T02/T03/T04/T05: cutoff inclusive, Bangkok month end exclusive, group isolation,
-- member with no check-in stays visible and member's private history remains unchanged.
do $$ begin
  assert (select points from public.get_group_leaderboard('91000000-0000-0000-0000-000000000001','2026-12')
          where user_id='90000000-0000-0000-0000-000000000001')=50, 'cutoff score';
  assert (select count(*) from public.get_group_leaderboard('91000000-0000-0000-0000-000000000001','2026-12'))=2;
  assert (select points from public.get_group_leaderboard('91000000-0000-0000-0000-000000000001','2026-12')
          where user_id='90000000-0000-0000-0000-000000000002')=0, 'zero score missing';
  assert (select points from public.get_group_leaderboard('91000000-0000-0000-0000-000000000002','2026-12')
          where user_id='90000000-0000-0000-0000-000000000001')=90, 'other group changed';
  assert (select points from public.get_group_leaderboard('91000000-0000-0000-0000-000000000001','2027-01')
          where user_id='90000000-0000-0000-0000-000000000001')=20, 'January starts correctly';
  assert (select points from public.get_monthly_leaderboard('2026-12'))=90, 'personal score changed';
  assert (select count(*) from public.profiles)=1, 'profiles privacy widened';
  assert public.group_management_available();
end $$;

-- T06: callers cannot directly read or mutate round starts
select public.t_round_expect('select * from public.group_round_starts','42501');
select public.t_round_expect('delete from public.group_round_starts','42501');
select public.t_round_expect('update public.group_round_starts set started_at=now()','42501');
select public.t_round_expect($q$insert into public.group_round_starts values ('91000000-0000-0000-0000-000000000001','2027-01',now())$q$,'42501');
select public.t_round_expect($q$select * from public.get_group_leaderboard('91000000-0000-0000-0000-000000000001','2026-13')$q$,'22023');
-- T07: nonmember cannot query another group's leaderboard
select set_config('request.jwt.claim.sub','90000000-0000-0000-0000-000000000003',true);
select public.t_round_expect($q$select * from public.get_group_leaderboard('91000000-0000-0000-0000-000000000001','2026-12')$q$,'42501');
select public.t_round_expect($q$select public.rename_group('91000000-0000-0000-0000-000000000001','Unauthorised')$q$,'42501');
-- T08: member can view, cannot rename or delete; leave prevents later read
select set_config('request.jwt.claim.sub','90000000-0000-0000-0000-000000000002',true);
do $$ begin assert (select count(*) from public.get_group_leaderboard('91000000-0000-0000-0000-000000000001','2026-12'))=2; end $$;
select public.t_round_expect($q$select public.rename_group('91000000-0000-0000-0000-000000000001','Unauthorised')$q$,'42501');
select public.t_round_expect($q$select public.delete_group('91000000-0000-0000-0000-000000000001','Fixture Round')$q$,'42501');
select public.leave_group('91000000-0000-0000-0000-000000000001');
select public.t_round_expect($q$select * from public.get_group_leaderboard('91000000-0000-0000-0000-000000000001','2026-12')$q$,'42501');
-- T09/T10: owner rename preserves cutoff; stale confirmation rejected; owner cannot leave
select set_config('request.jwt.claim.sub','90000000-0000-0000-0000-000000000001',true);
select public.t_round_expect($q$select public.leave_group('91000000-0000-0000-0000-000000000001')$q$,'42501');
select public.rename_group('91000000-0000-0000-0000-000000000001','Fixture Renamed');
do $$ begin assert (select points from public.get_group_leaderboard('91000000-0000-0000-0000-000000000001','2026-12'))=50; end $$;
select public.t_round_expect($q$select public.delete_group('91000000-0000-0000-0000-000000000001','Fixture Round')$q$,'22023');
-- T11: explicit owner deletion cascades only group-owned data, not check-in history
select public.delete_group('91000000-0000-0000-0000-000000000001','Fixture Renamed');
reset role;
do $$ begin
  assert not exists(select 1 from public.group_round_starts where group_id='91000000-0000-0000-0000-000000000001');
  assert exists(select 1 from public.groups where id='91000000-0000-0000-0000-000000000002');
  assert (select count(*) from public.checkins where id like 'round-%')=7;
end $$;
-- T12: anon denied, even if a JWT claim were present in the test session
set local role anon;
select public.t_round_expect($q$select * from public.get_group_leaderboard('91000000-0000-0000-0000-000000000002','2026-12')$q$,'42501');
select public.t_round_expect('select * from public.group_round_starts','42501');
select public.t_round_expect($q$select public.delete_group('91000000-0000-0000-0000-000000000002','Fixture Full Month')$q$,'42501');
reset role;
rollback;
select 'ALL ROUND RECONCILIATION TESTS PASSED' as result;
