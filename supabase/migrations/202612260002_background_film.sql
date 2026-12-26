-- Run once after 202612240001_private_oss.sql. No change to the photo catalog,
-- private buckets, old home settings or the site's independently published covers.
begin;

create table cms_private.childhood_film (
  singleton boolean primary key default true check (singleton),
  version uuid not null default gen_random_uuid(),
  draft text,
  draft_bytes integer,
  live text,
  live_bytes integer,
  mode text,
  intensity integer,
  check ((draft is null) = (draft_bytes is null)),
  check (draft_bytes between 1 and 15728640),
  check (draft ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(mp4|webm)$'),
  check (num_nonnulls(live,live_bytes,mode,intensity) in (0,4)),
  check (live is null or draft is not null),
  check (live_bytes between 1 and 15728640),
  check (mode in ('home','rooms','all') and intensity between 0 and 100)
);
alter table cms_private.childhood_film enable row level security;
revoke all on cms_private.childhood_film from public,anon,authenticated,service_role;
insert into cms_private.childhood_film default values;

create function public.childhood_public_film() returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('name',live,'mode',mode,'intensity',intensity)
  from cms_private.childhood_film where live is not null
$$;

create function cms_private.childhood_film_state() returns jsonb
language sql stable set search_path='' as $$
  select jsonb_build_object('version',version,'draft',draft,'live',public.childhood_public_film())
  from cms_private.childhood_film
$$;

create function public.childhood_film_read() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not public.cms_is_admin() then raise exception '仅管理员可以查看背景视频草稿。' using errcode='42501'; end if;
  return cms_private.childhood_film_state();
end $$;

-- No browser-supplied object path can become a draft or publication.
create function public.childhood_film_write(p_action text,p_version uuid,p_consent boolean default false,
  p_mode text default null,p_intensity integer default null) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
  perform cms_private.require_admin();
  perform 1 from cms_private.childhood_film where version=p_version for update;
  if not found then raise exception '背景视频已更新，请刷新后重新确认。' using errcode='40001'; end if;
  case p_action
    when 'publish' then
      if p_consent is not true or p_mode is null or p_mode not in ('home','rooms','all')
        or p_intensity is null or p_intensity not between 0 and 100 then
        raise exception '请核对展示范围、强度和视频发布授权。';
      end if;
      update cms_private.childhood_film
        set live=draft,live_bytes=draft_bytes,mode=p_mode,intensity=p_intensity,version=gen_random_uuid()
        where draft is not null;
      if not found then raise exception '请先上传背景视频。'; end if;
    when 'unpublish' then
      update cms_private.childhood_film
        set live=null,live_bytes=null,mode=null,intensity=null,version=gen_random_uuid();
    when 'discard' then
      update cms_private.childhood_film set draft=live,draft_bytes=live_bytes,version=gen_random_uuid();
    else raise exception '请选择有效操作。';
  end case;
  return cms_private.childhood_film_state();
end $$;

-- Service-only checks bind the function's configured bucket to the active OSS destination.
create function public.childhood_film_ready(p_destination text,p_version uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from cms_private.childhood_storage where mode='oss' and destination=p_destination)
    and exists(select 1 from cms_private.childhood_film where version=p_version)
$$;

-- Record a new immutable key only after the server has verified the upload.
create function public.childhood_film_save(p_destination text,p_version uuid,p_name text,p_bytes integer)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  perform pg_advisory_xact_lock(671534209);
  if not public.childhood_film_ready(p_destination,p_version) or p_name is null or p_bytes is null then
    raise exception '背景视频或存储设置已更新，请刷新后重新确认。' using errcode='40001';
  end if;
  update cms_private.childhood_film set draft=p_name,draft_bytes=p_bytes,version=gen_random_uuid()
    where version=p_version;
  if not found then raise exception '背景视频已更新，请刷新。' using errcode='40001'; end if;
  return cms_private.childhood_film_state();
end $$;

-- Every request, including HEAD and individual byte ranges, gets a fresh check.
create function public.childhood_film_size(p_destination text,p_name text,p_preview boolean)
returns integer language sql stable security definer set search_path='' as $$
  select case when live=p_name then live_bytes when p_preview and draft=p_name then draft_bytes end
  from cms_private.childhood_film
  where exists(select 1 from cms_private.childhood_storage where mode='oss' and destination=p_destination)
$$;

revoke all on function cms_private.childhood_film_state(),public.childhood_public_film(),
  public.childhood_film_read(),public.childhood_film_write(text,uuid,boolean,text,integer),
  public.childhood_film_ready(text,uuid),public.childhood_film_save(text,uuid,text,integer),
  public.childhood_film_size(text,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.childhood_public_film() to anon,authenticated;
grant execute on function public.childhood_film_read(),public.childhood_film_write(text,uuid,boolean,text,integer)
  to authenticated;
grant execute on function public.childhood_film_ready(text,uuid),public.childhood_film_save(text,uuid,text,integer),
  public.childhood_film_size(text,text,boolean) to service_role;
notify pgrst,'reload schema';
commit;
