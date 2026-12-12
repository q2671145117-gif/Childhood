-- Once, on the existing CMS after 202612110005. No replacement of CMS functions,
-- chapters, settings, accounts, objects or policies. The entire addition is atomic.
begin;
create table cms_private.childhood_site (
  singleton boolean primary key default true check (singleton),
  version uuid not null default gen_random_uuid(),
  draft jsonb,
  live jsonb,
  changed_at timestamptz not null default now(),
  changed_by uuid
);
alter table cms_private.childhood_site enable row level security;
revoke all on cms_private.childhood_site from public,anon,authenticated;
insert into cms_private.childhood_site default values;

-- No galleries, album-less media, home-only design assets or pending IDs leak
-- through this RPC. A later CMS withdrawal also removes a cover from this view.
create function cms_private.childhood_covers(ids jsonb) returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(l.id order by listed.n), '[]'::jsonb)
 from jsonb_array_elements_text(ids) with ordinality as listed(id,n)
 join cms_private.live l on l.kind='photo' and l.id=listed.id
 join public.cms_items i on (i.kind,i.id)=(l.kind,l.id)
 join cms_private.live a on a.kind='album' and a.id = l.data->>'albumId'
 where i.consented and i.deleted_at is null and l.published_at<=now()
 and l.data->>'visibility'='public' and l.data->'homeOnly' is distinct from 'true'::jsonb
 and a.data->>'visibility'='public' and a.published_at<=now()
 and a.data->>'date'=a.id and a.id=l.data->>'takenAt'
 and cms_private.photo_is_visible(l.id,l.data)
$$;

create function public.childhood_public_settings() returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('intro',live->>'intro','letter',live->>'letter',
    'covers',cms_private.childhood_covers(live->'covers'))
 from cms_private.childhood_site where live is not null
$$;

create function public.childhood_site_read() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not public.cms_is_admin() then raise exception '仅管理员可以读取草稿' using errcode='42501'; end if;
  return (select jsonb_build_object('draft',draft,'published',live is not null,
    'pending',draft is distinct from live,'version',version)
    from cms_private.childhood_site);
end $$;

create function public.childhood_site_write(p_action text,p_version uuid,p_draft jsonb default null,p_consent boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  current_site cms_private.childhood_site%rowtype;
  draft_doc jsonb;
  live_doc jsonb;
begin
  perform cms_private.require_admin();
  select * into strict current_site from cms_private.childhood_site for update;
  if p_version is distinct from current_site.version then
    raise exception '首页草稿已被修改，请刷新后重试' using errcode='40001';
  end if;
  draft_doc:=current_site.draft;
  live_doc:=current_site.live;
  case p_action
    when 'save' then
      if jsonb_typeof(p_draft->'covers') is distinct from 'array'
        or jsonb_typeof(p_draft->'intro') is distinct from 'string'
        or jsonb_typeof(p_draft->'letter') is distinct from 'string'
        or length(p_draft->>'intro')>50000 or length(p_draft->>'letter')>50000 then
        raise exception '请检查首页文字与封面设置';
      end if;
      if jsonb_array_length(p_draft->'covers')>1000 or exists (
        select 1 from jsonb_array_elements(p_draft->'covers') as c
        where jsonb_typeof(c)<>'string' or not exists(
          select 1 from public.cms_items i where i.kind='photo' and i.id=c #>> '{}'
          and i.deleted_at is null and i.data->'homeOnly' is distinct from 'true'::jsonb)
      ) then raise exception '请重新选择封面，照片已移除或不在档案中'; end if;
      draft_doc:=jsonb_build_object('covers',p_draft->'covers','intro',p_draft->>'intro','letter',p_draft->>'letter');
    when 'publish' then
      if p_consent is not true or draft_doc is null then raise exception '请先保存草稿并确认发布授权'; end if;
      if cms_private.childhood_covers(draft_doc->'covers') is distinct from draft_doc->'covers'
        then raise exception '封面包含未发布或已撤回的照片，请先发布照片或移除对应封面'; end if;
      live_doc:=draft_doc;
    when 'unpublish' then live_doc:=null;
    else raise exception '请选择有效操作';
  end case;
  update cms_private.childhood_site set draft=draft_doc,live=live_doc,version=gen_random_uuid(),
     changed_by=auth.uid(),changed_at=clock_timestamp()
    where singleton=true and version=p_version;
  return jsonb_build_object('ok',true);
end $$;
revoke all on function cms_private.childhood_covers(jsonb),public.childhood_public_settings(),
  public.childhood_site_read(), public.childhood_site_write(text,uuid,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.childhood_public_settings() to anon,authenticated;
grant execute on function public.childhood_site_read(),public.childhood_site_write(text,uuid,jsonb,boolean) to authenticated;

-- Immutable, non-public originals from browser migrations. No public media path,
-- overwrite, listing by visitors, or client-side physical deletion.
insert into storage.buckets(id,name,public,allowed_mime_types)
values ('childhood-originals','childhood-originals',false,array['image/jpeg','image/webp','image/png']);
create policy childhood_originals_admin_read on storage.objects for select to authenticated
  using (bucket_id='childhood-originals' and (select public.cms_is_admin()));
create policy childhood_originals_admin_insert on storage.objects for insert to authenticated
  with check (bucket_id='childhood-originals' and (select public.cms_is_admin()) and name ~ '^[0-9a-f]{64}$');
notify pgrst,'reload schema';
commit;
