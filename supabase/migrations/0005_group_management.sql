-- Additive RPC only. No table, policy, existing function, check-in or scoring changes.
-- Apply only after staging QA and explicit production approval.
begin;
create function public.group_management_available()
returns boolean language sql stable security invoker set search_path = ''
as $$ select (select auth.uid()) is not null $$;

create function public.rename_group(p_group_id uuid, p_name text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid()); v_name text := trim(p_name);
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if v_name is null or char_length(v_name) not between 1 and 40 then
    raise exception 'invalid_name' using errcode = '22023';
  end if;
  update public.groups set name = v_name where id = p_group_id and owner_id = v_uid;
  if not found then raise exception 'not_owner' using errcode = '42501'; end if;
  return jsonb_build_object('group_id', p_group_id, 'name', v_name);
end; $$;

create function public.delete_group(p_group_id uuid, p_confirmation text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid()); v_name text;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  -- Lock the target and check its current name; no group can be deleted by a stale confirmation.
  select name into v_name from public.groups where id = p_group_id and owner_id = v_uid for update;
  if not found then raise exception 'not_owner' using errcode = '42501'; end if;
  if p_confirmation is distinct from v_name then
    raise exception 'group_confirmation_mismatch' using errcode = '22023';
  end if;
  -- Existing cascade affects group_members and group_invites only.
  delete from public.groups where id = p_group_id and owner_id = v_uid;
  return jsonb_build_object('group_id', p_group_id);
end; $$;

create function public.leave_group(p_group_id uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid()); v_owner uuid;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select owner_id into v_owner from public.groups where id = p_group_id for update;
  if not found then raise exception 'not_a_member' using errcode = '42501'; end if;
  if v_owner = v_uid then raise exception 'owner_cannot_leave' using errcode = '42501'; end if;
  delete from public.group_members where group_id = p_group_id and user_id = v_uid and role = 'member';
  if not found then raise exception 'not_a_member' using errcode = '42501'; end if;
  return jsonb_build_object('group_id', p_group_id);
end; $$;

revoke execute on function public.group_management_available(), public.rename_group(uuid,text), public.delete_group(uuid,text), public.leave_group(uuid)
  from public, anon, authenticated;
grant execute on function public.group_management_available(), public.rename_group(uuid,text), public.delete_group(uuid,text), public.leave_group(uuid)
  to authenticated;

commit;
