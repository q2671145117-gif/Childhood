-- 仅限使用虚构账号的空白本机测试库。按顺序执行旧 CMS 和本仓库的迁移后用 psql 运行。
begin;
set local plpgsql.check_asserts=on;
do $$
declare fn regprocedure;
begin
  if inet_server_addr() is not null or exists (select from auth.users) then raise exception '仅限空白本机测试库'; end if;
  foreach fn in array array['public.childhood_film_ready(text,uuid)'::regprocedure,
    'public.childhood_film_save(text,uuid,text,integer)'::regprocedure,
    'public.childhood_film_size(text,text,boolean)'::regprocedure] loop
    assert has_function_privilege('service_role',fn,'EXECUTE');
    assert not has_function_privilege('authenticated',fn,'EXECUTE');
    assert not has_function_privilege('anon',fn,'EXECUTE');
  end loop;
  assert not has_function_privilege('anon','public.childhood_film_read()','EXECUTE');
  assert not has_function_privilege('anon','public.childhood_film_write(text,uuid,boolean,text,integer)','EXECUTE');
end $$;
insert into auth.users(id) values ('10000000-0000-4000-8000-000000000001');
insert into public.cms_admins(user_id) select id from auth.users;
set local test.destination='test.oss-cn-hangzhou.aliyuncs.com';
set local test.a='10000000-0000-4000-8000-000000000002.mp4';
set local test.b='10000000-0000-4000-8000-000000000003.webm';
update cms_private.childhood_storage set mode='oss',destination=current_setting('test.destination');

set local role anon;
do $$ begin assert public.childhood_public_film() is null; end $$;
set local role authenticated;
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000004';
do $$
begin
  begin
    perform public.childhood_film_read();
    assert false;
  exception when insufficient_privilege then null; end;
  begin
    perform public.childhood_film_write('unpublish',gen_random_uuid());
    assert false;
  exception when insufficient_privilege then null; end;
end $$;
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000001';
select set_config('test.first',public.childhood_film_read()->>'version',true);
set local role service_role;
do $$
declare
  v uuid := current_setting('test.first')::uuid;
  target text := current_setting('test.destination');
  name text := current_setting('test.a');
  state jsonb;
begin
  assert not public.childhood_film_ready('other',v);
  assert public.childhood_film_ready(target,v);
  begin
    perform public.childhood_film_save(target,v,'../not-a-film.mp4',101);
    assert false;
  exception when check_violation then null; end;
  begin
    perform public.childhood_film_save(target,v,name,15728641);
    assert false;
  exception when check_violation then null; end;
  state := public.childhood_film_save(target,v,name,101);
  assert state->>'draft'=name and state->'live'='null';
  assert not public.childhood_film_ready(target,v);
  assert public.childhood_film_size(target,name,false) is null;
  assert public.childhood_film_size(target,name,true)=101;
  begin
    perform public.childhood_film_save(target,v,current_setting('test.b'),202);
    assert false;
  exception when serialization_failure then null; end;
end $$;
set local role authenticated;
do $$
declare
  v uuid := (public.childhood_film_read()->>'version')::uuid;
  state jsonb;
begin
  assert public.childhood_public_film() is null;
  begin
    perform public.childhood_film_write('publish',current_setting('test.first')::uuid,true,'all',40);
    assert false;
  exception when serialization_failure then null; end;
  begin
    perform public.childhood_film_write('publish',v,false,'home',40);
    assert false;
  exception when raise_exception then null; end;
  begin
    perform public.childhood_film_write('publish',v,true,'rooms',101);
    assert false;
  exception when raise_exception then null; end;
  state := public.childhood_film_write('publish',v,true,'home',35);
  assert state->'live'=jsonb_build_object('name',current_setting('test.a'),'mode','home','intensity',35);
  perform set_config('test.current',state->>'version',true);
end $$;
set local role service_role;
do $$
declare target text := current_setting('test.destination');
begin
  perform public.childhood_film_save(target,current_setting('test.current')::uuid,current_setting('test.b'),202);
  assert public.childhood_film_size(target,current_setting('test.a'),false)=101;
  assert public.childhood_film_size('other',current_setting('test.a'),false) is null;
  assert public.childhood_film_size(target,current_setting('test.b'),false) is null;
end $$;
set local role anon;
do $$ begin
  assert public.childhood_public_film()=jsonb_build_object('name',current_setting('test.a'),'mode','home','intensity',35);
end $$;
set local role authenticated;
do $$
declare state jsonb := public.childhood_film_read();
begin
  state := public.childhood_film_write('publish',(state->>'version')::uuid,true,'rooms',60);
  assert public.childhood_public_film()->>'name'=current_setting('test.b');
  state := public.childhood_film_write('unpublish',(state->>'version')::uuid);
  assert public.childhood_public_film() is null and state->>'draft'=current_setting('test.b');
  state := public.childhood_film_write('discard',(state->>'version')::uuid);
  assert state->'draft'='null';
end $$;
set local role service_role;
do $$ begin
  assert public.childhood_film_size(current_setting('test.destination'),current_setting('test.b'),false) is null;
  assert public.childhood_film_size(current_setting('test.destination'),current_setting('test.a'),true) is null;
end $$;
rollback;
