-- 仅限隔离的空白 PostgreSQL 测试库和模拟的 storage.objects 表。禁止在正式项目运行。
-- 按顺序加载旧 CMS 和本仓库的迁移后，用 psql -v ON_ERROR_STOP=1 执行。全部样本回滚。
begin;
set local plpgsql.check_asserts = on;
set local timezone = 'UTC';

do $$
declare
  preview regprocedure := 'public.childhood_trash_preview(jsonb)';
  ready regprocedure := 'public.childhood_trash_ready(text)';
  start_job regprocedure := 'public.childhood_trash_begin(text,timestamptz,text,text)';
  check_job regprocedure := 'public.childhood_trash_check(text,uuid)';
  finish_job regprocedure := 'public.childhood_trash_finish(text,uuid)';
  fn regprocedure;
begin
  if exists (select from auth.users) or exists (select from public.cms_items)
    or exists (select from storage.objects) or exists (select from cms_private.childhood_oss_files)
    or inet_server_addr() is not null then
    raise exception '仅允许在空白、隔离、使用本机套接字的测试库运行';
  end if;
  assert has_function_privilege('authenticated',preview,'EXECUTE');
  assert not has_function_privilege('anon',preview,'EXECUTE');
  assert not has_function_privilege('service_role',preview,'EXECUTE');
  foreach fn in array array[ready,start_job,check_job,finish_job] loop
    assert has_function_privilege('service_role',fn,'EXECUTE');
    assert not has_function_privilege('authenticated',fn,'EXECUTE');
    assert not has_function_privilege('anon',fn,'EXECUTE');
  end loop;
  assert not has_table_privilege('authenticated','cms_private.childhood_trash_jobs','SELECT');
  assert not has_table_privilege('service_role','cms_private.childhood_trash_jobs','UPDATE');
  assert not has_function_privilege('authenticated','cms_private.childhood_trash_stamp(jsonb,uuid,bigint)','EXECUTE');
  assert not has_function_privilege('service_role','cms_private.childhood_trash_manifest(text,timestamptz,text[])','EXECUTE');
end $$;

insert into auth.users(id) values ('10000000-0000-4000-8000-000000000001');
insert into public.cms_admins(user_id) select id from auth.users;
set local test.destination = 'trash-test.oss-cn-hangzhou.aliyuncs.com';
set local test.updated = '2026-12-26T05:32:01.123456Z';
update cms_private.childhood_storage set mode='oss',destination=current_setting('test.destination');
update cms_private.childhood_site set
  draft='{"covers":["keep","trash-a","trash-b"],"intro":"草稿","letter":"信一"}',
  live='{"covers":["trash-b","trash-a","keep"],"intro":"公开","letter":"信二"}';

-- live 故意模拟异常状态，即使回收站标记存在，只要公开快照仍在就不能删除。
insert into public.cms_items(kind,id,data,media_key,checksum,updated_at,deleted_at)
select 'photo',id,jsonb_build_object('takenAt','2026-10-01','homeOnly',id='home'),
  ('20000000-0000-4000-8000-00000000000'||n)::uuid,repeat(digest,64),
  current_setting('test.updated')::timestamptz,case when id <> 'keep' then now() end
from (values (1,'trash-a','a'),(2,'trash-b','b'),(3,'keep','c'),(4,'home','d'),(5,'live','e')) v(n,id,digest);
insert into cms_private.live(kind,id,data,media_key,published_at)
select kind,id,data,media_key,now() from public.cms_items where id='live';
insert into public.cms_items(kind,id,data) values ('settings','site-appearance','{"coverId":"keep"}');
with report as (
  insert into public.cms_releases(action,targets,status)
  values ('publish','[{"kind":"photo","id":"trash-a"},{"kind":"photo","id":"keep"}]','success')
  returning id
)
insert into cms_private.release_changes(release_id,kind,id,previous,result)
select report.id,i.kind,i.id,to_jsonb(i),to_jsonb(i) from report cross join public.cms_items i
where i.id in ('trash-a','keep');
insert into cms_private.asset_owners(media_key,photo_id,checksum)
select media_key,id,checksum from public.cms_items where kind='photo';
-- keep 的旧版本与 trash-b 共用原件，删除 trash-b 时必须保留该文件。
insert into cms_private.asset_owners values ('20000000-0000-4000-8000-000000000006','keep',repeat('b',64));
insert into cms_private.photo_import_claims(checksum,media_key)
select checksum,media_key from public.cms_items where id in ('trash-a','trash-b','keep');

-- 一份旧桶副本与 OSS 同路径。清单总数只算一次，还要返回旧对象的精确版本。
insert into storage.objects(bucket_id,name,version,metadata)
values ('cms-media','20000000-0000-4000-8000-000000000001/thumb.webp',
  '30000000-0000-4000-8000-000000000001','{"size":123}');
insert into cms_private.childhood_oss_files(bucket,name,bytes,sha256,source_id,source_updated)
select 'cms-media',x.name,123,repeat('f',64),o.id,o.updated_at
from (
  select media_key::text||'/'||variant||'.webp' as name
  from cms_private.asset_owners cross join unnest(array['thumb','medium','display','focus','ambient']) variant
) x left join storage.objects o on o.bucket_id='cms-media' and o.name=x.name;
insert into cms_private.childhood_oss_files(bucket,name,bytes,sha256)
select 'childhood-originals',checksum,456,checksum from public.cms_items where id in ('trash-a','trash-b');
create temp table other_records as select * from public.cms_items where id not in ('trash-a','trash-b');
create temp table other_files as select * from cms_private.childhood_oss_files
  where name !~ '^20000000-0000-4000-8000-00000000000[12]/' and name<>repeat('a',64);

create function pg_temp.target(id text) returns jsonb language sql as $$
  select jsonb_build_object('id',id,'expected_updated_at',current_setting('test.updated'));
$$;
create function pg_temp.reject_preview(items jsonb) returns void language plpgsql as $$
begin
  perform public.childhood_trash_preview(items);
  raise exception 'Unexpected preview success' using errcode='P0004';
exception when sqlstate 'P0001' or sqlstate '40001' or invalid_parameter_value or insufficient_privilege then
  return;
end $$;

set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';
select pg_temp.reject_preview(jsonb_build_array(pg_temp.target('trash-a')));
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
do $$
declare
  a jsonb := pg_temp.target('trash-a');
  b jsonb := pg_temp.target('trash-b');
  result jsonb;
  item jsonb;
  bad_id text;
begin
  perform pg_temp.reject_preview('[]');
  perform pg_temp.reject_preview(jsonb_build_array(a,a));
  perform pg_temp.reject_preview(jsonb_build_array(a - 'expected_updated_at'));
  perform pg_temp.reject_preview(jsonb_build_array(a||'{"path":"arbitrary"}'));
  perform pg_temp.reject_preview(jsonb_build_array(a,b||'{"expected_updated_at":"2026-12-26T05:32:01Z"}'));
  foreach bad_id in array array['missing','keep','home','live'] loop
    perform pg_temp.reject_preview(jsonb_build_array(a,pg_temp.target(bad_id)));
  end loop;
  result := public.childhood_trash_preview(jsonb_build_array(a,b));
  assert jsonb_array_length(result)=2;
  for item in select value from jsonb_array_elements(result) loop
    assert item-array['id','stamp','files','shared','pending']='{}'::jsonb;
    assert item->>'stamp' ~ '^[0-9a-f]{64}$' and item->'pending'='false';
    assert item->>'id' in ('trash-a','trash-b');
    if item->>'id'='trash-a' then
      assert item->'files'='6' and item->'shared'='0';
      perform set_config('test.a',item->>'stamp',true);
    else
      assert item->'files'='5' and (item->>'shared')::int>0;
      perform set_config('test.b',item->>'stamp',true);
    end if;
  end loop;
  assert (select count(*)=5 from public.cms_items where kind='photo');
end $$;

-- A separate import claim and a historical checksum each retain the original.
savepoint referenced;
reset role;
update cms_private.photo_import_claims set media_key=gen_random_uuid() where checksum=repeat('a',64);
do $$
declare item jsonb;
begin
  item:=public.childhood_trash_preview(jsonb_build_array(pg_temp.target('trash-a')))->0;
  assert item->'shared'='1' and item->'files'='5';
end $$;
rollback to referenced;
reset role;
update cms_private.release_changes set previous=jsonb_set(previous,'{checksum}',to_jsonb(repeat('a',64)))
  where kind='photo' and id='keep';
do $$
declare item jsonb;
begin
  item:=public.childhood_trash_preview(jsonb_build_array(pg_temp.target('trash-a')))->0;
  assert item->'shared'='1' and item->'files'='5';
end $$;
update cms_private.release_changes set previous=jsonb_set(previous,'{media_key}',
  '"20000000-0000-4000-8000-000000000001"') where kind='photo' and id='keep';
select pg_temp.reject_preview(jsonb_build_array(pg_temp.target('trash-a')));
rollback to referenced;
reset role;
update public.cms_items set data='{"featuredIds":["trash-a"]}' where kind='settings';
select pg_temp.reject_preview(jsonb_build_array(pg_temp.target('trash-a')));
rollback to referenced;
reset role;
update cms_private.release_changes set previous=jsonb_set(previous,'{data}','{"imageId":"trash-a"}')
  where id='keep';
select pg_temp.reject_preview(jsonb_build_array(pg_temp.target('trash-a')));
rollback to referenced;
reset role;
update cms_private.photo_import_claims set checksum=repeat('e',64) where checksum=repeat('a',64);
select pg_temp.reject_preview(jsonb_build_array(pg_temp.target('trash-a')));
rollback to referenced;

-- 两个共用原件的档案在同一批时，只有最后一张可以认领该原件。
savepoint shared_batch;
reset role;
update public.cms_items set deleted_at=now() where kind='photo' and id='keep';
select pg_temp.reject_preview(jsonb_build_array(pg_temp.target('keep')));
update public.cms_items set data='{}' where kind='settings';
set local role authenticated;
do $$
declare batch jsonb;
begin
  batch := public.childhood_trash_preview(jsonb_build_array(pg_temp.target('trash-b'), pg_temp.target('keep')));
  assert batch->0->'files'='5' and batch->1->'files'='11';
  perform set_config('test.last',batch->1->>'stamp',true);
  perform set_config('test.single',public.childhood_trash_preview(jsonb_build_array(pg_temp.target('keep')))->0->>'stamp',true);
end $$;
set local role service_role;
do $$
declare job jsonb; t timestamptz := current_setting('test.updated'); dest text := current_setting('test.destination');
begin
  begin
    perform public.childhood_trash_begin('keep',t,current_setting('test.last'),dest);
    assert false, 'The last owner was allowed to remove a shared file out of order';
  exception when sqlstate 'P0001' then null; end;
  job := public.childhood_trash_begin('trash-b',t,current_setting('test.b'),dest);
  begin
    perform public.childhood_trash_begin('keep',t,current_setting('test.single'),dest);
    assert false, 'Shared files must not have competing removal jobs';
  exception when sqlstate 'P0001' then null; end;
  assert public.childhood_trash_finish('trash-b',(job->>'lease')::uuid);
  job := public.childhood_trash_begin('keep',t,current_setting('test.last'),dest);
  assert jsonb_array_length(job->'files')=11;
  assert public.childhood_trash_finish('keep',(job->>'lease')::uuid);
end $$;
rollback to shared_batch;

set local role service_role;
do $$
declare
  t timestamptz := current_setting('test.updated')::timestamptz;
  stamp text := current_setting('test.a');
  dest text := current_setting('test.destination');
  job jsonb;
begin
  assert public.childhood_trash_ready(dest) is true;
  assert public.childhood_trash_ready('another-bucket.oss-cn-hangzhou.aliyuncs.com') is false;
  begin
    perform public.childhood_trash_begin('trash-a',t,repeat('f',64),dest);
    assert false,'Incorrect stamp was accepted';
  exception when sqlstate 'P0001' or sqlstate '40001' or invalid_parameter_value then null; end;
  begin
    perform public.childhood_trash_begin('trash-a',t,stamp,'another-bucket.oss-cn-hangzhou.aliyuncs.com');
    assert false,'Incorrect OSS target was accepted';
  exception when sqlstate 'P0001' or sqlstate '40001' or invalid_parameter_value then null; end;
  job := public.childhood_trash_begin('trash-a',t,stamp,dest);
  perform set_config('test.lease',(job->>'lease')::uuid::text,true);
  begin
    perform public.childhood_trash_begin('trash-a',t,stamp,dest);
    assert false,'A concurrent worker took an active lease';
  exception when sqlstate 'P0001' or sqlstate '40001' then null; end;
  assert jsonb_array_length(job->'files')=6;
  assert public.childhood_trash_check('trash-a',(job->>'lease')::uuid)
    ='{"ok":true,"storageClear":false}'::jsonb;
  assert job->'files' @> jsonb_build_array(
    jsonb_build_object('bucket','childhood-originals','name',repeat('a',64),'oss',true,'bytes',456,'sha256',repeat('a',64)),
    jsonb_build_object('bucket','cms-media','name','20000000-0000-4000-8000-000000000001/thumb.webp',
      'version','30000000-0000-4000-8000-000000000001','oss',true));
  begin
    assert public.childhood_trash_finish('trash-a',(job->>'lease')::uuid) is false,
      'Completion accepted while a source object remained';
  exception when sqlstate 'P0001' or sqlstate '40001' then null; end;
end $$;

set local role authenticated;
do $$
declare items jsonb := jsonb_build_array(pg_temp.target('trash-a'));
begin
  assert public.childhood_trash_preview(items)->0->'pending'='true';
  assert public.cms_restore_photos(items)->'ok'='false';
  assert public.cms_change('restore',jsonb_build_array(pg_temp.target('trash-a')||'{"kind":"photo"}'))->'ok'='false';
  assert exists (select from public.cms_items where kind='photo' and id='trash-a' and deleted_at is not null);
end $$;
reset role;

savepoint changed_source;
update storage.objects set version='30000000-0000-4000-8000-000000000099'
  where name='20000000-0000-4000-8000-000000000001/thumb.webp';
select pg_temp.reject_preview(jsonb_build_array(pg_temp.target('trash-a')));
do $$
begin
  begin
    perform public.childhood_trash_check('trash-a',current_setting('test.lease')::uuid);
    assert false,'Changed Storage version accepted';
  exception when sqlstate 'P0001' then null; end;
end $$;
rollback to changed_source;
insert into auth.users(id) values('10000000-0000-4000-8000-000000000002');
update public.cms_admins set user_id='10000000-0000-4000-8000-000000000002';
do $$
begin
  begin
    perform public.childhood_trash_check('trash-a',current_setting('test.lease')::uuid);
    assert false,'Revoked administrator retained an active lease';
  exception when no_data_found then null; end;
end $$;
rollback to changed_source;

do $$
begin
  begin
    update cms_private.childhood_oss_files set verified_at=clock_timestamp()
      where bucket='childhood-originals' and name=repeat('a',64);
    assert false,'A pending original was altered';
  exception when sqlstate 'P0001' then null; end;
  begin
    update cms_private.asset_owners set photo_id='keep' where photo_id='trash-a';
    assert false,'A pending ownership record was moved';
  exception when sqlstate 'P0001' then null; end;
  begin
    update public.cms_items set data='{"logoId":"trash-a"}' where kind='settings';
    assert false,'New legacy reference accepted during a lease';
  exception when sqlstate 'P0001' then null; end;
  begin
    update cms_private.release_changes set result=jsonb_set(result,'{checksum}',to_jsonb(repeat('a',64)))
      where id='keep';
    assert false,'New history reference accepted during a lease';
  exception when sqlstate 'P0001' then null; end;
end $$;

-- 模拟 Storage API 成功响应后工作进程中断。此处只清理隔离测试库的模拟对象。
delete from storage.objects where bucket_id='cms-media'
  and name='20000000-0000-4000-8000-000000000001/thumb.webp' and version='30000000-0000-4000-8000-000000000001';
do $$
begin
  assert public.childhood_trash_check('trash-a',current_setting('test.lease')::uuid)
    ='{"ok":true,"storageClear":true}'::jsonb;
end $$;
update cms_private.childhood_trash_jobs set lease_until=clock_timestamp()-interval '1 second' where photo_id='trash-a';
set local role authenticated;
do $$
declare item jsonb;
begin
  item:=public.childhood_trash_preview(jsonb_build_array(pg_temp.target('trash-a')))->0;
  assert item->>'stamp'<>current_setting('test.a') and item->'pending'='true' and item->'files'='6';
  perform set_config('test.retry',item->>'stamp',true);
end $$;
set local role service_role;
do $$
declare job jsonb;
begin
  begin
    perform public.childhood_trash_begin('trash-a',current_setting('test.updated')::timestamptz,
      current_setting('test.a'),current_setting('test.destination'));
    assert false,'Already used confirmation replayed after lease expiry';
  exception when sqlstate 'P0001' then null; end;
  job := public.childhood_trash_begin('trash-a',current_setting('test.updated')::timestamptz,
    current_setting('test.retry'),current_setting('test.destination'));
  assert job->>'lease'<>current_setting('test.lease') and jsonb_array_length(job->'files')=6;
  begin
    assert public.childhood_trash_finish('trash-a',current_setting('test.lease')::uuid) is false,
      'Previous worker could finalize a reassigned job';
  exception when sqlstate 'P0001' or sqlstate '40001' or no_data_found then null; end;
  assert public.childhood_trash_finish('trash-a',(job->>'lease')::uuid);
  job := public.childhood_trash_begin('trash-b',current_setting('test.updated')::timestamptz,
    current_setting('test.b'),current_setting('test.destination'));
  assert jsonb_array_length(job->'files')=5;
  assert not exists (select from jsonb_array_elements(job->'files') f
    where f->>'bucket'<>'cms-media' or f->>'name' not like '20000000-0000-4000-8000-000000000002/%');
  assert public.childhood_trash_finish('trash-b',(job->>'lease')::uuid);
end $$;
reset role;
do $$
begin
  assert not exists (table cms_private.childhood_trash_jobs);
  assert not exists (select from cms_private.photo_import_claims where checksum in (repeat('a',64),repeat('b',64)));
  assert exists (select from cms_private.photo_import_claims where checksum=repeat('c',64)
    and media_key='20000000-0000-4000-8000-000000000003');
  assert exists (select from cms_private.release_changes where id='trash-a' and previous is null and result is null);
  assert exists (select from cms_private.release_changes r join public.cms_items i using(kind,id)
    where id='keep' and r.previous=to_jsonb(i) and r.result=to_jsonb(i));
  assert (select count(*) from public.cms_items)=(select count(*) from other_records);
  assert not exists (table other_records except table public.cms_items);
  assert (select count(*) from cms_private.childhood_oss_files)=(select count(*) from other_files);
  assert not exists (table other_files except table cms_private.childhood_oss_files);
  assert (select draft='{"covers":["keep"],"intro":"草稿","letter":"信一"}'::jsonb
      and live='{"covers":["keep"],"intro":"公开","letter":"信二"}'::jsonb
    from cms_private.childhood_site);
end $$;
-- 最后一个使用原件的档案移入回收站后，已注销的上传记录不能再占用该原件。
savepoint last_owner;
update public.cms_items set deleted_at=now() where kind='photo' and id='keep';
update public.cms_items set data='{}' where kind='settings';
set local role authenticated;
do $$
declare item jsonb;
begin
  item := public.childhood_trash_preview(jsonb_build_array(pg_temp.target('keep')))->0;
  assert item->'files'='11' and item->'shared'='0'; -- 两代展示图和一份原件
end $$;
rollback to last_owner;
set local role authenticated;
do $$
declare claim jsonb;
begin
  claim := public.cms_claim_photo_import(repeat('a',64));
  assert claim->'match'='null' and (claim->>'media_key')::uuid<>'20000000-0000-4000-8000-000000000001'::uuid;
end $$;
rollback;
