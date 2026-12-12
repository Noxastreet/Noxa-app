-- Allow an explicitly re-invited driver to rejoin the same Group Drive.
-- Keep the existing participant row so the primary key remains stable; only
-- departed/removed non-host rows may be reactivated.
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
  reactivated_participant_id uuid;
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
    )
    on conflict (drive_session_id, user_id) do update
    set
      status = excluded.status,
      joined_at = now(),
      left_at = null
    where public.drive_participants.role = 'participant'
      and public.drive_participants.status in ('left', 'removed')
    returning user_id into reactivated_participant_id;

    if reactivated_participant_id is null then
      raise exception 'Driver is already in this Group Drive';
    end if;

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
  )
  on conflict (drive_session_id, user_id) do update
  set
    status = 'accepted',
    joined_at = now(),
    left_at = null
  where public.drive_participants.role = 'participant'
    and public.drive_participants.status in ('left', 'removed')
  returning user_id into reactivated_participant_id;

  if reactivated_participant_id is null then
    raise exception 'Driver is already in this Group Drive';
  end if;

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

-- A participant row is reactivated only while the host's new invitation is
-- pending. Keep identity and role immutable; joined_at may advance only for
-- this explicitly authorized rejoin transition.
create or replace function private.noxa_prepare_drive_participant_update()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  is_authorized_rejoin boolean;
begin
  is_authorized_rejoin := old.role = 'participant'
    and old.status in ('left', 'removed')
    and new.status in ('accepted', 'active')
    and exists (
      select 1
      from public.drive_invitations as invitation
      join public.drive_sessions as session
        on session.id = invitation.drive_session_id
      where invitation.drive_session_id = new.drive_session_id
        and invitation.invited_user_id = new.user_id
        and invitation.invited_by = session.host_id
        and invitation.status = 'invited'
    );

  if new.drive_session_id is distinct from old.drive_session_id
    or new.user_id is distinct from old.user_id
    or new.role is distinct from old.role
  then
    raise exception 'Group Drive participant identity and role are immutable';
  end if;

  if new.joined_at is distinct from old.joined_at and not is_authorized_rejoin then
    raise exception 'Group Drive joined_at may change only on an authorized rejoin';
  end if;

  if old.status in ('left', 'removed')
    and new.status is distinct from old.status
    and not is_authorized_rejoin
  then
    raise exception 'A former Group Drive participant needs a new host invitation to rejoin';
  end if;

  if new.status = 'active' and not exists (
    select 1
    from public.drive_sessions
    where drive_sessions.id = new.drive_session_id
      and drive_sessions.status = 'active'
  ) then
    raise exception 'A participant becomes active only with the Group Drive';
  end if;

  if new.status in ('left', 'removed') and not exists (
    select 1
    from public.drive_sessions
    where drive_sessions.id = new.drive_session_id
      and drive_sessions.status in ('draft', 'scheduled', 'active')
  ) then
    raise exception 'A participant cannot transition after the Group Drive ends';
  end if;

  if old.role = 'host' and not (
    new.status = old.status
    or (old.status = 'accepted' and new.status = 'active')
  ) then
    raise exception 'The Group Drive host cannot leave or be removed';
  end if;

  if old.role = 'participant' and new.status is distinct from old.status and not (
    (old.status = 'accepted' and new.status in ('active', 'left', 'removed'))
    or (old.status = 'active' and new.status in ('left', 'removed'))
    or is_authorized_rejoin
  ) then
    raise exception 'Invalid Group Drive participant transition: % to %', old.status, new.status;
  end if;

  if new.status in ('left', 'removed') then
    new.left_at := coalesce(old.left_at, now());
  else
    new.left_at := null;
  end if;

  return new;
end;
$$;

revoke all on function private.noxa_prepare_drive_participant_update()
  from public, anon, authenticated, service_role;
