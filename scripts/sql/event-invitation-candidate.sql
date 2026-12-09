-- Staged migration candidate, NOT part of supabase/migrations.
-- Validate against staging and generate a migration with Supabase CLI before deployment.
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (
  kind in ('follow','crew_invite','drive_invite','event_chat_message','event_invite',
    'post_comment','post_reply','post_like','comment_like')
);

create table public.event_invitations (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  invited_by uuid not null references public.profiles(id) on delete cascade,
  invited_user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted','declined')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  unique (event_id, invited_user_id),
  check (invited_by <> invited_user_id)
);
create index event_invitations_sender_time_idx on public.event_invitations(invited_by,created_at desc);
create index event_invitations_recipient_idx on public.event_invitations(invited_user_id,created_at desc);
alter table public.event_invitations enable row level security;
revoke all on public.event_invitations from public, anon, authenticated;
grant select on public.event_invitations to authenticated;
grant select,insert,update,delete on public.event_invitations to service_role;
create policy event_invitations_read_own on public.event_invitations
  for select to authenticated using (
    invited_user_id = (select auth.uid()) or invited_by = (select auth.uid())
  );

-- Public upcoming events only for the initial release. No change to event visibility.
create function public.noxa_invite_event_driver(target_event_id uuid, target_driver_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := (select auth.uid());
  event_row public.events%rowtype;
  invite_id uuid;
  notice_id uuid;
  actor_name text;
begin
  if actor is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if target_driver_id is null or target_driver_id = actor then return 'not_eligible'; end if;
  -- Serialize all sends by this host to enforce limits under concurrent requests.
  perform pg_advisory_xact_lock(hashtextextended('event-invites:' || actor::text, 0));
  select * into event_row from public.events where id = target_event_id for update;
  if not found or event_row.creator_id <> actor or not event_row.is_public
     or event_row.status <> 'scheduled' or event_row.starts_at <= now() then
    return 'not_eligible';
  end if;
  if not exists (select 1 from public.follows where follower_id = actor and following_id = target_driver_id)
     or not exists (select 1 from public.follows where follower_id = target_driver_id and following_id = actor)
     or exists (select 1 from public.user_blocks where
       (blocker_id = actor and blocked_id = target_driver_id)
       or (blocker_id = target_driver_id and blocked_id = actor)) then return 'not_eligible'; end if;
  if exists (select 1 from public.event_invitations where event_id = target_event_id and invited_user_id = target_driver_id) then return 'already_invited'; end if;
  if exists (select 1 from public.event_attendees where event_id = target_event_id and user_id = target_driver_id and response = 'going') then return 'already_going'; end if;
  if (select count(*) from public.event_invitations where event_id = target_event_id) >= 50
     or (select count(*) from public.event_invitations where invited_by = actor and created_at >= now() - interval '24 hours') >= 100 then
    return 'limit_reached';
  end if;
  insert into public.event_invitations(event_id,invited_by,invited_user_id)
    values (target_event_id,actor,target_driver_id) returning id into invite_id;
  select coalesce(nullif(btrim(display_name),''),nullif(btrim(username),''),'A NOXA driver')
    into actor_name from public.profiles where id = actor;
  notice_id := private.noxa_enqueue_notification(
    target_driver_id,actor,'event_invite','events','Event invitation',
    coalesce(actor_name,'A NOXA driver') || ' invited you to ' || event_row.title || '.',
    jsonb_build_object('event_id',target_event_id,'event_invitation_id',invite_id),
    'event_invite:' || invite_id::text
  );
  if notice_id is null then
    -- Do not leave an invitation behind if the shared outbox rejected it.
    delete from public.event_invitations where id = invite_id;
    return 'not_eligible';
  end if;
  return 'sent';
end;
$$;
revoke all on function public.noxa_invite_event_driver(uuid,uuid) from public, anon, authenticated, service_role;
grant execute on function public.noxa_invite_event_driver(uuid,uuid) to authenticated;

create function public.noxa_respond_to_event_invitation(target_invitation_id uuid, accept boolean)
returns text language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := (select auth.uid());
  invite public.event_invitations%rowtype;
  event_row public.events%rowtype;
begin
  if actor is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if accept is null then return 'unavailable'; end if;
  select * into invite from public.event_invitations
    where id = target_invitation_id and invited_user_id = actor for update;
  if not found or invite.status <> 'pending' then return 'unavailable'; end if;
  if accept then
    select * into event_row from public.events where id = invite.event_id for share;
    if not found or not event_row.is_public or event_row.creator_id <> invite.invited_by
       or event_row.status <> 'scheduled' or event_row.starts_at <= now()
       or exists (select 1 from public.user_blocks where
         (blocker_id = actor and blocked_id = invite.invited_by)
         or (blocker_id = invite.invited_by and blocked_id = actor)) then return 'unavailable'; end if;
    -- Serialize with the existing capacity trigger. Avoid INSERT on already-going
    -- rows because a BEFORE INSERT capacity trigger could reject a no-op conflict.
    perform pg_advisory_xact_lock(hashtextextended(invite.event_id::text, 0));
    if exists (select 1 from public.event_attendees where event_id = invite.event_id and user_id = actor) then
      update public.event_attendees set response = 'going'
        where event_id = invite.event_id and user_id = actor and response <> 'going';
    else
      insert into public.event_attendees(event_id,user_id,response) values (invite.event_id,actor,'going');
    end if;
  end if;
  update public.event_invitations set status = case when accept then 'accepted' else 'declined' end,
    responded_at = now() where id = invite.id;
  return case when accept then 'accepted' else 'declined' end;
end;
$$;
revoke all on function public.noxa_respond_to_event_invitation(uuid,boolean) from public, anon, authenticated, service_role;
grant execute on function public.noxa_respond_to_event_invitation(uuid,boolean) to authenticated;
