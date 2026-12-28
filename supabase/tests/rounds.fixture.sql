-- Disposable test DB only. No production identities or data.
insert into auth.users (id, raw_user_meta_data) values
 ('90000000-0000-0000-0000-000000000001','{"name":"Fixture Owner"}'),
 ('90000000-0000-0000-0000-000000000002','{"name":"Fixture Member"}'),
 ('90000000-0000-0000-0000-000000000003','{"name":"Fixture Outsider"}');
insert into public.groups(id,name,owner_id) values
 ('91000000-0000-0000-0000-000000000001','Fixture Round','90000000-0000-0000-0000-000000000001'),
 ('91000000-0000-0000-0000-000000000002','Fixture Full Month','90000000-0000-0000-0000-000000000001');
insert into public.group_members(group_id,user_id,role)
select g.id,u.id,u.role from public.groups g
cross join (values ('90000000-0000-0000-0000-000000000001'::uuid,'owner'),
                   ('90000000-0000-0000-0000-000000000002'::uuid,'member')) u(id,role)
where g.id in ('91000000-0000-0000-0000-000000000001','91000000-0000-0000-0000-000000000002');
insert into public.group_round_starts(group_id,month,started_at)
values ('91000000-0000-0000-0000-000000000001','2026-12','2026-12-15 05:00:00+00');
insert into public.checkins(id,user_id,gym_id,created_at,points,bonus_points) values
 ('round-before-month','90000000-0000-0000-0000-000000000001','ff-siam','2026-11-30 16:59:59+00',20,0),
 ('round-month-start','90000000-0000-0000-0000-000000000001','ff-siam','2026-11-30 17:00:00+00',20,0),
 ('round-before-cutoff','90000000-0000-0000-0000-000000000001','ff-siam','2026-12-15 04:59:59+00',20,0),
 ('round-at-cutoff','90000000-0000-0000-0000-000000000001','jetts-siam','2026-12-15 05:00:00+00',20,10),
 ('round-before-next-month','90000000-0000-0000-0000-000000000001','ff-siam','2026-12-31 16:59:59+00',20,0),
 ('round-next-month','90000000-0000-0000-0000-000000000001','ff-siam','2026-12-31 17:00:00+00',20,0),
 ('round-outsider','90000000-0000-0000-0000-000000000003','ff-siam','2026-12-20 05:00:00+00',20,0);
