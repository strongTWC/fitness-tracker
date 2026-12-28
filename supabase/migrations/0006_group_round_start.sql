-- Reconcile source with the round-cutoff schema already present in production.
-- Fresh database: creates the table. Existing database: validates and preserves every row.
-- No private group IDs, round starts, point changes, or new owner reset RPC are seeded.
-- Apply only after a separate production approval and the preflight in supabase/README.md.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
CREATE TABLE IF NOT EXISTS public.group_round_starts (
 group_id uuid NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
 month text NOT NULL CHECK(month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
 started_at timestamptz NOT NULL,
 PRIMARY KEY(group_id,month)
);
LOCK TABLE public.group_round_starts IN ACCESS EXCLUSIVE MODE;
-- Production already has this table from an approved manual operation.
-- Refuse unknown drift rather than silently accepting incompatible structure.
DO $shape$
DECLARE
  t oid := 'public.group_round_starts'::regclass;
  cols text[];
  grp smallint;
  mon smallint;
  target smallint;
BEGIN
  SELECT array_agg(attname::text || ':' || format_type(atttypid, atttypmod)
                   || ':' || attnotnull::text || ':' || atthasdef::text ORDER BY attnum)
  INTO cols FROM pg_attribute WHERE attrelid=t AND attnum>0 AND NOT attisdropped;
  IF cols IS DISTINCT FROM ARRAY['group_id:uuid:true:false','month:text:true:false',
                                 'started_at:timestamp with time zone:true:false'] THEN
    RAISE EXCEPTION 'unexpected group_round_starts columns';
  END IF;
  SELECT attnum INTO grp FROM pg_attribute WHERE attrelid=t AND attname='group_id';
  SELECT attnum INTO mon FROM pg_attribute WHERE attrelid=t AND attname='month';
  SELECT attnum INTO target FROM pg_attribute
    WHERE attrelid='public.groups'::regclass AND attname='id';
  IF (SELECT count(*) FROM pg_constraint WHERE conrelid=t AND contype<>'n') <> 3
    OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid=t AND contype='p'
                   AND convalidated AND conkey=ARRAY[grp,mon])
    OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid=t AND contype='f'
                   AND convalidated AND conkey=ARRAY[grp] AND confkey=ARRAY[target]
                   AND confrelid='public.groups'::regclass AND confdeltype='c')
    OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid=t AND contype='c'
                   AND convalidated AND pg_get_constraintdef(oid)
                      = 'CHECK ((month ~ ''^[0-9]{4}-(0[1-9]|1[0-2])$''::text))')
    OR EXISTS (SELECT 1 FROM pg_policy WHERE polrelid=t) THEN
    RAISE EXCEPTION 'unexpected group_round_starts constraints or policies';
  END IF;
END; $shape$;

ALTER TABLE public.group_round_starts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.group_round_starts FROM public, anon, authenticated;
CREATE OR REPLACE FUNCTION public.get_group_leaderboard(p_group_id uuid,p_month text)
RETURNS TABLE(user_id uuid,display_name text,points bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $fn$
DECLARE
 v_uid uuid := (SELECT auth.uid());
 v_start timestamptz;
 v_end timestamptz;
 v_round_start timestamptz;
BEGIN
 IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING errcode='28000'; END IF;
 IF p_month IS NULL OR p_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' THEN RAISE EXCEPTION 'invalid_month' USING errcode='22023'; END IF;
 IF NOT public.is_group_member(p_group_id) THEN RAISE EXCEPTION 'not_a_member' USING errcode='42501'; END IF;
 v_start := ((p_month || '-01')::date)::timestamp AT TIME ZONE 'Asia/Bangkok';
 v_end := (((p_month || '-01')::date + interval '1 month'))::timestamp AT TIME ZONE 'Asia/Bangkok';
 SELECT r.started_at INTO v_round_start FROM public.group_round_starts r WHERE r.group_id=p_group_id AND r.month=p_month;
 IF v_round_start IS NOT NULL THEN v_start := greatest(v_start,v_round_start); END IF;
 RETURN QUERY SELECT gm.user_id,p.display_name,coalesce(sum(c.points+c.bonus_points),0)::bigint AS points
 FROM public.group_members gm JOIN public.profiles p ON p.id=gm.user_id
 LEFT JOIN public.checkins c ON c.user_id=gm.user_id AND c.created_at>=v_start AND c.created_at<v_end
 WHERE gm.group_id=p_group_id GROUP BY gm.user_id,p.display_name ORDER BY 3 DESC,p.display_name,gm.user_id;
END; $fn$;
REVOKE EXECUTE ON FUNCTION public.get_group_leaderboard(uuid,text) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.get_group_leaderboard(uuid,text) TO authenticated;
COMMIT;
