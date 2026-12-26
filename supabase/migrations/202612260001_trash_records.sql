-- Install once after 202612240001_private_oss.sql. This migration deletes nothing.
-- Only the separate childhood-trash worker may claim and finish a reviewed item.
begin;

create table cms_private.childhood_trash_jobs (
  photo_id text primary key,
  manifest jsonb not null,
  lease uuid not null,
  lease_until timestamptz not null
);
alter table cms_private.childhood_trash_jobs enable row level security;
revoke all on cms_private.childhood_trash_jobs from public,anon,authenticated,service_role;

-- Keep partially removed photos in the bin for retry. Neither the old CMS nor
-- a competing restore/import can change the owner while a file is being removed.
create function cms_private.childhood_protect_trash() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_table_name='cms_items' then
    if new.kind='photo' and exists(
      select 1 from cms_private.childhood_trash_jobs j
      where j.photo_id=new.id or (j.manifest->'keys') ? new.media_key::text
         or (j.manifest->'originals') ? new.checksum
    ) then raise exception '该照片正在永久删除，请先在回收站完成重试。'; end if;
  elsif tg_table_name='photo_import_claims' then
    if exists(select 1 from cms_private.childhood_trash_jobs j where (j.manifest->'originals') ? new.checksum)
      then raise exception '该原件正在清理，请稍后再导入。'; end if;
  else
    perform pg_advisory_xact_lock(671534209);
    if exists (
      select 1 from cms_private.childhood_trash_jobs j
      where (new.bucket='cms-media' and (j.manifest->'keys') ? split_part(new.name,'/',1))
         or (new.bucket='childhood-originals' and (j.manifest->'originals') ? new.name)
    ) then raise exception '照片正在清理，请稍后重试。'; end if;
  end if;
  return new;
end $$;
create trigger childhood_protect_trash before insert or update on public.cms_items
  for each row when (new.kind='photo') execute function cms_private.childhood_protect_trash();
create trigger childhood_protect_trash_import before insert or update on cms_private.photo_import_claims
  for each row execute function cms_private.childhood_protect_trash();
create trigger childhood_protect_trash_files before insert or update on cms_private.childhood_oss_files
  for each row execute function cms_private.childhood_protect_trash();

-- Derive paths from the server's immutable ownership records, never a client path.
-- Retain any original used by another working photo, historical key or upload claim.
create function cms_private.childhood_trash_manifest(p_id text,p_updated_at timestamptz,p_prior text[] default '{}') returns jsonb
language plpgsql set search_path='' set timezone='UTC' as $$
declare
  row_photo public.cms_items%rowtype;
  target text;
  spec jsonb;
  keys uuid[];
  hashes text[];
  unique_hashes text[];
  shared_count int;
  files jsonb;
  unsafe boolean;
begin
  select destination into target from cms_private.childhood_storage where mode='oss';
  if target is null then raise exception '请在照片迁移完成并启用 OSS 后再删除。'; end if;
  select * into row_photo from public.cms_items
    where kind='photo' and id=p_id and deleted_at is not null and updated_at=p_updated_at
      and status='draft' and not consented and published_at is null
      and (data->>'homeOnly') is distinct from 'true' for update;
  if not found or exists(select 1 from cms_private.live where kind='photo' and id=p_id) then
    raise exception '照片已变更或不在回收站，请刷新后重新选择。';
  end if;
  select manifest into spec from cms_private.childhood_trash_jobs where photo_id=p_id;
  if found then
    if spec->>'destination' is distinct from target then raise exception '存储目标已变化。'; end if;
    return spec;
  end if;

  if not exists(select 1 from cms_private.asset_owners
      where photo_id=p_id and media_key=row_photo.media_key and checksum=row_photo.checksum) then
    raise exception '文件归属无法确认，已停止删除。';
  end if;
  select array_agg(media_key order by media_key),array_agg(distinct checksum order by checksum)
    into keys,hashes from cms_private.asset_owners where photo_id=p_id;
  if exists(select 1 from public.cms_items where kind='photo' and id<>p_id and media_key=any(keys))
    or exists(select 1 from cms_private.live where kind='photo' and media_key=any(keys))
    or exists(select 1 from cms_private.release_changes where kind='photo' and id<>p_id and
      ((previous->>'media_key')::uuid=any(keys) or (result->>'media_key')::uuid=any(keys))) then
    raise exception '展示图仍被其他档案引用，已停止删除。';
  end if;

  -- In a batch preview, assign an original to the last selected owner only.
  -- The worker has no prior-owner parameter. Its stamp can match only when
  -- every prior owner of that file has actually finished being removed.
  select coalesce(array_agg(h order by h),'{}') into unique_hashes
    from unnest(hashes) h
    where not exists (select 1 from cms_private.asset_owners a where a.checksum=h and a.photo_id<>p_id
                      and a.photo_id<>all(p_prior))
      and not exists (select 1 from public.cms_items i where i.kind='photo' and i.checksum=h and i.id<>p_id
                      and i.id<>all(p_prior))
      and not exists (select 1 from cms_private.photo_import_claims c where c.checksum=h and not(c.media_key=any(keys))
                      and not exists (select 1 from cms_private.asset_owners a
                        where a.media_key=c.media_key and a.photo_id=any(p_prior)));
  select count(*) into shared_count from unnest(hashes) h
    where not(h=any(unique_hashes)) and (
      exists(select 1 from cms_private.childhood_oss_files where bucket='childhood-originals' and name=h)
      or exists(select 1 from storage.objects where bucket_id='childhood-originals' and name=h));

  with paths(bucket,name) as (
    select 'cms-media',k::text||'/'||v||'.webp'
    from unnest(keys) k cross join unnest(array['display','thumb','medium','ambient','focus']) v
    union all select 'childhood-originals',h from unnest(unique_hashes) h
  )
  select jsonb_agg(jsonb_build_object('bucket',p.bucket,'name',p.name,
           'oss',f.name is not null,'version',o.version) order by p.bucket,p.name),
    bool_or(o.id is not null and (o.version is null
                  or o.version::text !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                  or (to_jsonb(o)->>'archived_at') is not null
                  or (to_jsonb(o)->>'is_delete_marker')='true' or (to_jsonb(o)->>'is_versioned')='true'
                  or (f.name is not null and (f.source_id is distinct from o.id
                     or f.source_updated is distinct from o.updated_at
                     or f.bytes is distinct from (o.metadata->>'size')::bigint))))
    into files,unsafe from paths p
    left join cms_private.childhood_oss_files f on (f.bucket,f.name)=(p.bucket,p.name)
    left join storage.objects o on (o.bucket_id,o.name)=(p.bucket,p.name)
    where f.name is not null or o.id is not null;
  if unsafe or files is null then raise exception '文件版本无法核实，请先核对存储清单。'; end if;
  return jsonb_build_object('id',p_id,'revision',p_updated_at,'destination',target,'files',files,
    'keys',keys,'originals',unique_hashes,'shared',shared_count);
end $$;

-- Preview returns counts and a revision fingerprint, no file paths or credentials.
create function public.childhood_trash_preview(p_items jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare item jsonb; spec jsonb; result jsonb:='[]'; prior_ids text[]:='{}';
begin
  perform cms_private.require_admin();
  if jsonb_typeof(p_items) is distinct from 'array' then raise exception '请重新选择照片。'; end if;
  if jsonb_array_length(p_items) not between 1 and 30 or
     (select count(distinct e->>'id') from jsonb_array_elements(p_items) e)<>jsonb_array_length(p_items)
     then raise exception '请在本页选择 1 至 30 张不同的照片。'; end if;
  for item in select value from jsonb_array_elements(p_items) loop
    spec:=cms_private.childhood_trash_manifest(item->>'id',(item->>'expected_updated_at')::timestamptz,prior_ids);
    prior_ids:=array_append(prior_ids,item->>'id');
    result:=result||jsonb_build_array(jsonb_build_object('id',item->>'id',
      'stamp',encode(sha256(convert_to(spec::text,'UTF8')),'hex'),
      'files',jsonb_array_length(spec->'files'),'shared',spec->'shared',
      'pending',exists(select 1 from cms_private.childhood_trash_jobs where photo_id=item->>'id')));
  end loop;
  return result;
end $$;

create function public.childhood_trash_ready(p_destination text) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from cms_private.childhood_storage where mode='oss' and destination=p_destination);
$$;

-- No user role can start a job. The worker verifies the caller's JWT and the
-- existing cms_is_admin() before sending a service-role request.
create function public.childhood_trash_begin(p_id text,p_updated_at timestamptz,p_stamp text,p_destination text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare spec jsonb; token uuid:=gen_random_uuid();
begin
  perform pg_advisory_xact_lock(671534209);
  spec:=cms_private.childhood_trash_manifest(p_id,p_updated_at);
  if p_destination is distinct from spec->>'destination' or
     p_stamp is distinct from encode(sha256(convert_to(spec::text,'UTF8')),'hex') then
    raise exception '删除清单已变化，请重新确认。';
  end if;
  if exists(select 1 from cms_private.childhood_trash_jobs j
      join cms_private.asset_owners a on a.photo_id=j.photo_id
      join cms_private.asset_owners b on b.checksum=a.checksum and b.photo_id=p_id
      where j.photo_id<>p_id) then raise exception '另一张共用原件的照片正在清理，请稍后重试。'; end if;
  insert into cms_private.childhood_trash_jobs as j(photo_id,manifest,lease,lease_until)
    values(p_id,spec,token,clock_timestamp()+interval '4 minutes')
    on conflict(photo_id) do update set lease=excluded.lease,lease_until=excluded.lease_until
      where j.lease_until<clock_timestamp();
  if not found then raise exception '删除处理中，请稍后刷新。'; end if;
  return jsonb_build_object('lease',token,'files',spec->'files');
end $$;

create function public.childhood_trash_finish(p_id text,p_lease uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare spec jsonb;
begin
  perform pg_advisory_xact_lock(671534209);
  select manifest into strict spec from cms_private.childhood_trash_jobs
    where photo_id=p_id and lease=p_lease and lease_until>clock_timestamp() for update;
  if exists(select 1 from jsonb_array_elements(spec->'files') f join storage.objects o
    on o.bucket_id=f->>'bucket' and o.name=f->>'name') then
    raise exception '旧存储副本未完全清理，请稍后重试。';
  end if;
  delete from public.cms_items where kind='photo' and id=p_id and deleted_at is not null
    and updated_at=(spec->>'revision')::timestamptz and not consented and published_at is null;
  if not found then raise exception '档案状态已变化。'; end if;
  delete from cms_private.childhood_oss_files f using jsonb_array_elements(spec->'files') e
    where (f.bucket,f.name)=(e->>'bucket',e->>'name') and (e->>'oss')::boolean;
  -- Retire the old UUIDs so restoring a stale archive cannot publish their links.
  -- Keep other items from the same releases and the old site's curation intact.
  delete from cms_private.photo_import_claims c where (spec->'keys') ? c.media_key::text;
  update cms_private.asset_owners set photo_id='!purged',checksum='' where photo_id=p_id;
  update cms_private.release_changes set previous=null,result=null where kind='photo' and id=p_id;
  update cms_private.childhood_site
    set draft=case when (draft->'covers') ? p_id then jsonb_set(draft,'{covers}',(draft->'covers')-p_id) else draft end,
        live=case when (live->'covers') ? p_id then jsonb_set(live,'{covers}',(live->'covers')-p_id) else live end,
        version=gen_random_uuid(),changed_at=clock_timestamp()
    where singleton and ((draft->'covers') ? p_id or (live->'covers') ? p_id);
  delete from cms_private.childhood_trash_jobs where photo_id=p_id and lease=p_lease;
  return true;
end $$;

revoke all on function cms_private.childhood_protect_trash(),cms_private.childhood_trash_manifest(text,timestamptz,text[]),
  public.childhood_trash_preview(jsonb),public.childhood_trash_begin(text,timestamptz,text,text),
  public.childhood_trash_ready(text),public.childhood_trash_finish(text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.childhood_trash_preview(jsonb) to authenticated;
grant execute on function public.childhood_trash_begin(text,timestamptz,text,text),
  public.childhood_trash_ready(text),public.childhood_trash_finish(text,uuid) to service_role;
notify pgrst,'reload schema';
commit;
