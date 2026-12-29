-- Phase 2: additive staged Fair Play. Default OFF. No historical checkin changes.
-- Activate only by a separately approved Bangkok-midnight configuration change.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

insert into public.app_settings (key,value) values ('fair_play_starts_at','null'::jsonb);

create schema fitcheck_private;
revoke all on schema fitcheck_private from public, anon, authenticated;

-- A missing/invalid setting is not a route around the scoring rules.
create function fitcheck_private.fair_play_start()
returns timestamptz language plpgsql stable security invoker set search_path = ''
as $$
declare
  v_setting jsonb;
  v_start timestamptz;
begin
  select s.value into v_setting from public.app_settings s where s.key='fair_play_starts_at';
  if not found then raise exception 'config_missing' using errcode='P0002'; end if;
  if v_setting='null'::jsonb then return null; end if;
  if jsonb_typeof(v_setting)<>'string' or (v_setting #>> '{}') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(Z|[+-][0-9]{2}:[0-9]{2})$' then
    raise exception 'config_missing' using errcode='P0002';
  end if;
  begin
    v_start := (v_setting #>> '{}')::timestamptz;
  exception when data_exception then
    raise exception 'config_missing' using errcode='P0002';
  end;
  if not isfinite(v_start) or (v_start at time zone 'Asia/Bangkok')::time <> time '00:00:00' then
    raise exception 'config_missing' using errcode='P0002';
  end if;
  return v_start;
end; $$;

-- Private shared scoring implementation. Both legacy and v2 entry points must use it.
-- Session role remains the wrapper owner; auth.uid() identifies the requesting user.
create function fitcheck_private.check_in_core(
  p_gym_id text, p_lat double precision, p_lng double precision,
  p_accuracy_m double precision, p_legacy boolean
)
returns jsonb language plpgsql security invoker set search_path = ''
as $$
declare
  c_points constant integer := 20;
  c_bonus_points constant integer := 10;
  v_uid uuid := (select auth.uid());
  v_gym public.gyms%rowtype;
  v_radius numeric;
  v_a double precision;
  v_distance double precision;
  v_start timestamptz;
  v_now timestamptz;
  v_active boolean;
  v_today date;
  v_day_start timestamptz;
  v_day_end timestamptz;
  v_checkin_id text := gen_random_uuid()::text;
  v_inserted integer;
  v_streak_days integer;
  v_points integer := c_points;
  v_bonus integer := 0;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode='28000'; end if;

  -- Serialize all checkin RPC calls for this user (even across different gyms).
  -- Capture one server timestamp AFTER obtaining lock; derive date and stored
  -- created_at from that exact timestamp, including around midnight ICT.
  perform pg_advisory_xact_lock(hashtextextended('check_in:' || v_uid::text,0));
  v_now := clock_timestamp();
  v_start := fitcheck_private.fair_play_start();
  v_active := v_start is not null and v_now >= v_start;
  v_today := (v_now at time zone 'Asia/Bangkok')::date;
  v_day_start := v_today::timestamp at time zone 'Asia/Bangkok';
  v_day_end := (v_today+1)::timestamp at time zone 'Asia/Bangkok';

  -- Old apps continue to work while OFF, but cannot evade the GPS gate when ON.
  if v_active and p_legacy then raise exception 'client_update_required' using errcode='P0001'; end if;
  if p_lat is null or p_lng is null
     or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'invalid_location' using errcode='22023';
  end if;
  if v_active and (p_accuracy_m is null or not (p_accuracy_m > 0 and p_accuracy_m <= 100)) then
    raise exception 'weak_location_accuracy' using errcode='22023';
  end if;

  select * into v_gym from public.gyms where id=p_gym_id and active;
  if not found then raise exception 'gym_not_found' using errcode='P0002'; end if;
  select (s.value #>> '{}')::numeric into v_radius from public.app_settings s where s.key='checkin_radius_m';
  if v_radius is null or v_radius <= 0 or v_radius in ('NaN'::numeric,'Infinity'::numeric) then
    raise exception 'config_missing' using errcode='P0002';
  end if;

  v_a := sin(radians(p_lat-v_gym.lat)/2)^2 + cos(radians(v_gym.lat))*cos(radians(p_lat))*sin(radians(p_lng-v_gym.lng)/2)^2;
  v_distance := 2*6371000*asin(least(1,sqrt(v_a)));
  if v_distance>v_radius then raise exception 'too_far' using errcode='P0001'; end if;

  -- Keep the existing per-gym/day uniqueness. Additional gyms can be logged at
  -- zero points. All prior rows retain their original award permanently.
  if v_active and exists (
    select 1 from public.checkins c where c.user_id=v_uid
      and c.created_at>=v_day_start and c.created_at<v_day_end and c.points>0
  ) then v_points := 0; end if;

  insert into public.checkins (id,user_id,gym_id,created_at,points,bonus_points)
  values (v_checkin_id,v_uid,p_gym_id,v_now,v_points,0)
  on conflict do nothing;
  get diagnostics v_inserted=row_count;
  if v_inserted=0 then raise exception 'already_checked_in' using errcode='23505'; end if;

  -- Existing lifetime first-combo bonus; a zero-point extra visit cannot earn it.
  if v_points>0 then
    select count(distinct (c.created_at at time zone 'Asia/Bangkok')::date)
      into v_streak_days from public.checkins c
      where c.user_id=v_uid
        and c.created_at>=((v_today-2)::timestamp at time zone 'Asia/Bangkok')
        and c.created_at<v_day_end;
    if v_streak_days>=3 then
      update public.profiles set first_bonus_claimed=true
        where id=v_uid and first_bonus_claimed=false;
      if found then
        update public.checkins set bonus_points=c_bonus_points where id=v_checkin_id;
        v_bonus:=c_bonus_points;
      end if;
    end if;
  end if;

  return jsonb_build_object(
    'checkin_id',v_checkin_id,'points',v_points,'bonus_points',v_bonus,
    'distance_m',round(v_distance::numeric,1),
    'fair_play_active',v_active,'daily_limit_reached',v_active and v_points=0
  );
end; $$;

revoke all on function fitcheck_private.fair_play_start() from public, anon, authenticated;
revoke all on function fitcheck_private.check_in_core(text,double precision,double precision,double precision,boolean) from public, anon, authenticated;

-- Legacy signature is retained until rollout, and rejects checkins after activation.
create or replace function public.check_in(p_gym_id text,p_lat double precision,p_lng double precision)
returns jsonb language sql security definer set search_path = ''
as $$ select fitcheck_private.check_in_core(p_gym_id,p_lat,p_lng,null::double precision,true) $$;

create function public.check_in_v2(p_gym_id text,p_lat double precision,p_lng double precision,p_accuracy_m double precision)
returns jsonb language sql security definer set search_path = ''
as $$ select fitcheck_private.check_in_core(p_gym_id,p_lat,p_lng,p_accuracy_m,false) $$;

create function public.get_fair_play_status()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare v_start timestamptz;
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated' using errcode='28000'; end if;
  v_start := fitcheck_private.fair_play_start();
  return jsonb_build_object('active',v_start is not null and now()>=v_start,'starts_at',v_start,'max_accuracy_m',100);
end; $$;

revoke execute on function public.check_in(text,double precision,double precision),
  public.check_in_v2(text,double precision,double precision,double precision),
  public.get_fair_play_status() from public,anon,authenticated;
grant execute on function public.check_in(text,double precision,double precision),
  public.check_in_v2(text,double precision,double precision,double precision),
  public.get_fair_play_status() to authenticated;

commit;
