-- Opt-in manual lobby start. Validate on staging before deploying with the new app.
-- Existing clients/rooms retain automatic first-join behavior. New clients use
-- the versioned create RPC below and require an explicit host Start.
alter table public.drive_sessions
  add column if not exists quick_manual_start boolean not null default false;

create or replace function public.noxa_create_quick_lobby_with_destination(
  target_user_ids uuid[], destination_latitude double precision,
  destination_longitude double precision, destination_label text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  created jsonb;
  created_id uuid;
begin
  if actor is null then raise exception 'Authentication required'; end if;

  -- Reuse existing validated creation (mutual friends, blocks, capacity,
  -- deterministic profile locks, private room, canonical destination).
  -- The flag update and creation are part of the same transaction.
  created := public.noxa_create_quick_drive_with_destination(
    target_user_ids, destination_latitude, destination_longitude, destination_label
  );
  created_id := (created->>'drive_session_id')::uuid;
  if exists (
    select 1 from public.drive_participants p
    join public.drive_sessions s on s.id = p.drive_session_id
    where p.user_id = actor and p.status = 'accepted'
      and s.drive_mode = 'quick' and s.status = 'draft'
      and s.quick_manual_start and s.id <> created_id
  ) then
    raise exception 'Finish or leave the current Drive Together lobby first';
  end if;
  update public.drive_sessions set quick_manual_start = true
    where id = created_id and host_id = actor and status = 'draft';
  if not found then raise exception 'Drive Together lobby could not be created'; end if;
  return created;
end;
$$;
revoke all on function public.noxa_create_quick_lobby_with_destination(uuid[], double precision, double precision, text) from public, anon, authenticated;
grant execute on function public.noxa_create_quick_lobby_with_destination(uuid[], double precision, double precision, text) to authenticated;

create or replace function public.noxa_respond_to_drive_invitation(
  target_invitation_id uuid,
  accept_invitation boolean
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  target_drive_session_id uuid;
  current_session public.drive_sessions%rowtype;
  current_invitation public.drive_invitations%rowtype;
  conflicting_user_id uuid;
  participant_count integer;
begin
  if actor is null
    or target_invitation_id is null
    or accept_invitation is null
  then
    raise exception 'Authentication required';
  end if;

  select drive_invitations.drive_session_id
  into target_drive_session_id
  from public.drive_invitations
  where drive_invitations.id = target_invitation_id;

  if target_drive_session_id is null then
    return false;
  end if;

  select *
  into current_session
  from public.drive_sessions
  where drive_sessions.id = target_drive_session_id
  for update;

  select *
  into current_invitation
  from public.drive_invitations
  where drive_invitations.id = target_invitation_id
  for update;

  if current_invitation.id is null
    or current_invitation.drive_session_id <> current_session.id
    or current_invitation.invited_user_id <> actor
    or current_invitation.status <> 'invited'
  then
    return false;
  end if;

  if (
    current_session.drive_mode = 'planned'
    and current_session.status not in ('draft', 'scheduled')
  ) or (
    current_session.drive_mode = 'quick'
    and current_session.status not in ('draft', 'active')
  ) then
    raise exception 'This Group Drive invitation can no longer be accepted or declined';
  end if;

  if private.noxa_users_blocked(actor, current_session.host_id) then
    raise exception 'This Group Drive invitation is unavailable';
  end if;

  if not accept_invitation then
    update public.drive_invitations
    set status = 'declined'
    where id = current_invitation.id;
    return true;
  end if;

  if current_session.drive_mode = 'quick' then
    perform profiles.id
    from public.profiles
    where profiles.id in (current_session.host_id, actor)
    order by profiles.id
    for update;

    select active_participant.user_id
    into conflicting_user_id
    from public.drive_participants as active_participant
    join public.drive_sessions as active_session
      on active_session.id = active_participant.drive_session_id
    where active_participant.user_id = actor
      and active_participant.drive_session_id <> current_session.id
      and active_participant.status = 'active'
      and active_session.status = 'active'
    limit 1;

    if conflicting_user_id is not null then
      raise exception 'A driver is already active in another Group Drive';
    end if;

    -- Accepted members of a manual lobby cannot accept a different quick room.
    -- Profile locks above serialize this check with manual lobby creation/start.
    if exists (
      select 1 from public.drive_participants p
      join public.drive_sessions s on s.id = p.drive_session_id
      where p.user_id = actor and p.status = 'accepted'
        and s.drive_mode = 'quick' and s.quick_manual_start
        and s.status = 'draft' and s.id <> current_session.id
    ) then
      raise exception 'Finish or leave the current Drive Together lobby first';
    end if;

    -- Legacy first-join auto-start must not activate a host who is already
    -- driving in a different session.
    if current_session.status = 'draft' and not current_session.quick_manual_start
      and exists (
        select 1 from public.drive_participants p
        join public.drive_sessions s on s.id = p.drive_session_id
        where p.user_id = current_session.host_id and p.status = 'active'
          and s.status = 'active' and s.id <> current_session.id
      )
    then
      raise exception 'A driver is already active in another Group Drive';
    end if;

    select count(*) into participant_count
    from public.drive_participants
    where drive_session_id = current_session.id
      and status in ('accepted', 'active');

    if participant_count >= 8 then
      raise exception 'Drive Together supports up to 8 drivers';
    end if;

    insert into public.drive_participants (
      drive_session_id,
      user_id,
      role,
      status
    ) values (
      current_session.id,
      actor,
      'participant',
      case when current_session.status = 'active' then 'active' else 'accepted' end
    );

    update public.drive_invitations
    set status = 'accepted'
    where id = current_invitation.id;

    if current_session.status = 'draft' and not current_session.quick_manual_start then
      update public.drive_sessions
      set
        status = 'active',
        started_at = now(),
        active_expires_at = now() + interval '8 hours',
        completed_at = null,
        end_reason = null
      where id = current_session.id;
    end if;

    return true;
  end if;

  insert into public.drive_participants (
    drive_session_id,
    user_id,
    role,
    status
  ) values (
    current_session.id,
    actor,
    'participant',
    'accepted'
  );

  update public.drive_invitations
  set status = 'accepted'
  where id = current_invitation.id;

  return true;
end;
$$;

revoke all on function public.noxa_respond_to_drive_invitation(uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.noxa_respond_to_drive_invitation(uuid, boolean)
  to authenticated;

-- Pending quick invitations may target a room that is already active.

create or replace function public.noxa_start_quick_lobby(target_drive_session_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  current_session public.drive_sessions%rowtype;
  accepted_count integer;
begin
  if actor is null or target_drive_session_id is null then raise exception 'Authentication required'; end if;
  select * into current_session from public.drive_sessions
    where id = target_drive_session_id for update;
  if current_session.id is null or current_session.host_id <> actor
    or current_session.drive_mode <> 'quick' or not current_session.quick_manual_start
  then raise exception 'Drive Together lobby is unavailable'; end if;

  -- Duplicate Start after a successful response loss is harmless.
  if current_session.status = 'active' then return true; end if;
  if current_session.status <> 'draft' then raise exception 'Drive Together lobby is unavailable'; end if;
  if current_session.destination_version <= 0
    or current_session.destination_latitude is null
    or current_session.destination_longitude is null
  then raise exception 'Choose a destination before starting the drive'; end if;

  select count(*)::integer into accepted_count from public.drive_participants
    where drive_session_id = current_session.id and status = 'accepted';
  if accepted_count < 2 or accepted_count > 8 then
    raise exception 'Invite at least one driver before starting';
  end if;
  if not exists (select 1 from public.drive_participants
    where drive_session_id = current_session.id and user_id = actor
      and role = 'host' and status = 'accepted')
  then raise exception 'Drive Together lobby is unavailable'; end if;

  -- Same ordering as the planned start RPC: serialize competing starts.
  perform profiles.id from public.profiles
    join public.drive_participants p on p.user_id = profiles.id
    where p.drive_session_id = current_session.id and p.status = 'accepted'
    order by profiles.id for update of profiles;
  if exists (
    select 1 from public.drive_participants p
    join public.drive_participants other on other.user_id = p.user_id
    join public.drive_sessions s on s.id = other.drive_session_id
    where p.drive_session_id = current_session.id and p.status = 'accepted'
      and other.drive_session_id <> current_session.id
      and other.status = 'active' and s.status = 'active'
  ) then raise exception 'A driver is already active in another Group Drive'; end if;
  if exists (
    select 1 from public.drive_participants p
    where p.drive_session_id = current_session.id and p.status = 'accepted'
      and p.user_id <> actor and private.noxa_users_blocked(actor, p.user_id)
  ) then raise exception 'One of the selected drivers can no longer be invited'; end if;
  update public.drive_sessions set status = 'active', started_at = now(),
    active_expires_at = now() + interval '8 hours', completed_at = null, end_reason = null
    where id = current_session.id;
  -- Existing transition trigger promotes accepted participants atomically.
  return true;
end;
$$;
revoke all on function public.noxa_start_quick_lobby(uuid) from public, anon, authenticated;
grant execute on function public.noxa_start_quick_lobby(uuid) to authenticated;
