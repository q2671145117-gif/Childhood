-- Additive storage adapter for the existing CMS. Run after 202612120001.
-- The operator selects a destination and activates it in separate steps.
begin;

create table cms_private.childhood_storage (
  singleton boolean primary key default true check (singleton),
  mode text not null default 'supabase' check (mode in ('supabase','copy','oss')),
  destination text,
  check (mode = 'supabase' or destination is not null)
);
insert into cms_private.childhood_storage default values;

-- Entries are written only by the server after reading back the destination.
-- Retain them independently of the old Storage rows and of publication state.
create table cms_private.childhood_oss_files (
  bucket text not null,
  name text not null,
  bytes bigint not null check (bytes > 0),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  source_id uuid,
  source_updated timestamptz,
  verified_at timestamptz not null default now(),
  primary key (bucket, name),
  check (
    (bucket = 'cms-media' and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/(display|medium|thumb|focus|ambient)\.webp$')
    or (bucket = 'childhood-originals' and name = sha256)
  )
);
alter table cms_private.childhood_storage enable row level security;
alter table cms_private.childhood_oss_files enable row level security;
revoke all on cms_private.childhood_storage, cms_private.childhood_oss_files from public,anon,authenticated;

-- Extend the existing admin-only response. Old installations have no
-- 'storage' field, so the Pages update needs no missing RPC on first use.
create or replace function public.childhood_site_read() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not public.cms_is_admin() then raise exception '仅管理员可以读取草稿' using errcode='42501'; end if;
  return (select jsonb_build_object('draft',draft,'published',live is not null,
    'pending',draft is distinct from live,'version',version,
    'storage',(select mode from cms_private.childhood_storage))
    from cms_private.childhood_site);
end $$;

-- SQL Editor only. Keep every receipt tied to the same private bucket.
create function cms_private.prepare_oss(p_bucket text, p_region text) returns void
language plpgsql set search_path='' as $$
declare target text := p_bucket || '.oss-' || p_region || '.aliyuncs.com';
begin
  if target is null or p_bucket !~ '^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$'
     or p_region !~ '^cn-[a-z0-9-]+$' or p_region = 'cn-hongkong' then
    raise exception '请核对中国内地地域和 Bucket 名称';
  end if;
  update cms_private.childhood_storage set mode='copy',destination=target
    where mode <> 'oss' and (destination is null or destination=target);
  if not found then raise exception '目标已锁定或已切换'; end if;
end $$;

-- The same snapshot identifies a particular version even if the file at
-- the old path has been replaced since it was copied. Include private drafts,
-- old releases, recoverable photos, partial uploads and migration originals.
create view cms_private.childhood_sources as
 select o.id, o.bucket_id as bucket, o.name, (o.metadata->>'size')::bigint as bytes, o.updated_at,
   coalesce((o.metadata->>'size')::bigint > 0 and
     (to_jsonb(o)->>'archived_at') is null and
     (to_jsonb(o)->>'is_delete_marker') is distinct from 'true' and
     case o.bucket_id when 'cms-media' then
       o.name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/(display|medium|thumb|focus|ambient)\.webp$'
     else o.name ~ '^[0-9a-f]{64}$' end, false) as supported,
   coalesce(f.source_id=o.id and f.source_updated is not distinct from o.updated_at and
     f.bytes=(o.metadata->>'size')::bigint,false) as verified
 from storage.objects o left join cms_private.childhood_oss_files f
   on (f.bucket,f.name)=(o.bucket_id,o.name)
 where o.bucket_id in ('cms-media','childhood-originals');
revoke all on cms_private.childhood_sources from public,anon,authenticated;

create function public.childhood_oss_inventory(p_after uuid, p_destination text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not exists (select 1 from cms_private.childhood_storage where mode <> 'supabase' and destination=p_destination)
    then raise exception '请核对目标存储空间'; end if;
  return (
    with part as (
      select * from cms_private.childhood_sources where p_after is null or id>p_after order by id limit 150
    )
    select jsonb_build_object(
      'items',coalesce(jsonb_agg(jsonb_build_object('bucket',bucket,'name',name,'bytes',bytes,
        'verified',verified) order by id) filter (where supported),'[]'::jsonb),
      'unsupported',count(*) filter (where not supported),
      'next',case when count(*)=150 then (select id from part order by id desc limit 1) end
    ) from part
  );
end $$;

create function public.childhood_oss_lookup(p_bucket text,p_name text,p_destination text) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'mode',s.mode,'target',s.destination=p_destination,'sha256',f.sha256,'bytes',f.bytes,
    'sourceId',o.id,'updated',o.updated_at,'sourceBytes',o.bytes,'verified',o.verified
  ) from cms_private.childhood_storage s
    left join cms_private.childhood_oss_files f on (f.bucket,f.name)=(p_bucket,p_name)
    left join cms_private.childhood_sources o on (o.bucket,o.name)=(p_bucket,p_name) and o.supported;
$$;

create function public.childhood_oss_list(p_key uuid,p_destination text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not exists(select 1 from cms_private.childhood_storage where mode='oss' and destination=p_destination)
    then raise exception '尚未启用目标存储'; end if;
  return (select coalesce(jsonb_agg(split_part(name,'/',2)),'[]'::jsonb)
    from cms_private.childhood_oss_files where bucket='cms-media' and name like p_key::text||'/%');
end $$;

create function public.childhood_oss_confirm(p_bucket text,p_name text,p_destination text,
  p_bytes bigint,p_sha256 text,p_source_id uuid,p_source_updated timestamptz) returns void
language plpgsql security definer set search_path='' as $$
declare active text;
begin
  select mode into active from cms_private.childhood_storage where destination=p_destination for share;
  if not found or active='supabase' then raise exception '目标未启用'; end if;
  if p_source_id is not null then
    if not exists (select 1 from cms_private.childhood_sources where id=p_source_id and
        (bucket,name,bytes)=(p_bucket,p_name,p_bytes) and updated_at is not distinct from p_source_updated and supported)
      then raise exception '源文件已变化，请重新扫描'; end if;
  elsif active <> 'oss' or exists(select 1 from cms_private.childhood_sources where (bucket,name)=(p_bucket,p_name))
    then raise exception '源文件需要先迁移'; end if;
  insert into cms_private.childhood_oss_files as f (bucket,name,bytes,sha256,source_id,source_updated)
    values (p_bucket,p_name,p_bytes,p_sha256,p_source_id,p_source_updated)
    on conflict (bucket,name) do update set verified_at=now(),source_id=excluded.source_id,source_updated=excluded.source_updated
    where (f.sha256,f.bytes)=(excluded.sha256,excluded.bytes);
  if not found then raise exception '目标内容冲突'; end if;
end $$;

-- A photo must have an entire set in one backend. This is also used by
-- legacy publishing, restoring, duplicate checks and release rollback.
create function cms_private.complete_oss_photo(p_key uuid) returns boolean
language sql stable set search_path='' as $$
  select count(*)=5 from cms_private.childhood_oss_files
    where bucket='cms-media' and name like p_key::text||'/%';
$$;
create or replace function cms_private.photo_media_ready(p_key uuid) returns boolean
language sql stable set search_path='' as $$
  select cms_private.complete_oss_photo(p_key) or
    (select count(distinct name) from storage.objects where bucket_id='cms-media' and name in (
       select p_key::text||'/'||variant||'.webp'
       from unnest(array['display','medium','thumb','focus','ambient']) as variant
    ))=5;
$$;
create or replace function cms_private.assert_media(p_key uuid) returns void
language plpgsql set search_path='' as $$
begin
  if not cms_private.photo_media_ready(p_key) then raise exception '照片的五种派生文件尚未上传完整'; end if;
end $$;

-- Keep cutover separate from copying. The public catalog must already use
-- the new, authorization-checking reader when this operator step is run.
create function cms_private.activate_oss() returns void
language plpgsql set search_path='' as $$
begin
  perform pg_advisory_xact_lock(671534209);
  perform 1 from cms_private.childhood_storage where mode='copy' for update;
  if not found then raise exception '请先配置迁移目标'; end if;
  if not exists(select 1 from cms_private.childhood_sources) then
    raise exception '源文件清单为空，请核对项目'; end if;
  if exists(select 1 from cms_private.childhood_sources where not supported or not verified) then
    raise exception '还有未核验的文件，请刷新迁移清单';
  end if;
  if exists(select 1 from (
    select media_key from public.cms_items where kind='photo'
    union select media_key from cms_private.live where kind='photo'
  ) used where not cms_private.complete_oss_photo(used.media_key)) then
    raise exception '存在不完整的照片，请核对草稿、回收站与公开版本';
  end if;
  update cms_private.childhood_storage set mode='oss'
    where singleton is true and mode='copy' and destination is not null;
  if not found then raise exception '存储配置已变化，请重新核对迁移目标'; end if;
end $$;

revoke all on function public.childhood_site_read() from public,anon,authenticated;
grant execute on function public.childhood_site_read() to authenticated;
revoke all on function cms_private.prepare_oss(text,text),cms_private.activate_oss(),
  cms_private.complete_oss_photo(uuid),cms_private.photo_media_ready(uuid),cms_private.assert_media(uuid)
  from public,anon,authenticated;
revoke all on function public.childhood_oss_inventory(uuid,text),public.childhood_oss_lookup(text,text,text),
  public.childhood_oss_list(uuid,text),public.childhood_oss_confirm(text,text,text,bigint,text,uuid,timestamptz)
  from public,anon,authenticated;
grant execute on function public.childhood_oss_inventory(uuid,text),public.childhood_oss_lookup(text,text,text),
  public.childhood_oss_list(uuid,text),public.childhood_oss_confirm(text,text,text,bigint,text,uuid,timestamptz)
  to service_role;
notify pgrst,'reload schema';
commit;
