#!/usr/bin/env node

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { PGlite } from '@electric-sql/pglite';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, '..');
const baseSql = fs.readFileSync(
  path.join(repoRoot, 'supabase/migrations/20260819080201_group_drive_phase_1.sql'),
  'utf8',
);
const lobbySql = fs.readFileSync(
  path.join(repoRoot, 'supabase/migrations/20260819201500_group_drive_phase_1_lobby_safety.sql'),
  'utf8',
);
const quickSql = fs.readFileSync(
  path.join(repoRoot, 'supabase/migrations/20260927120358_drive_together_quickflow.sql'),
  'utf8',
);
const activeCancelGuardSql = fs.readFileSync(
  path.join(repoRoot, 'supabase/migrations/20260927173821_drive_together_active_cancel_guard.sql'),
  'utf8',
);
const sharedDestinationSql = fs.readFileSync(
  path.join(repoRoot, 'supabase/migrations/20260928154656_drive_together_shared_destination.sql'),
  'utf8',
);

const ids = {
  host: '11111111-1111-4111-8111-111111111111',
  friend: '22222222-2222-4222-8222-222222222222',
  secondFriend: '33333333-3333-4333-8333-333333333333',
  outsider: '44444444-4444-4444-8444-444444444444',
  blocked: '55555555-5555-4555-8555-555555555555',
};

let checks = 0;
function pass(label) {
  checks += 1;
  console.log(`PASS ${String(checks).padStart(2, '0')} — ${label}`);
}

async function asRole(db, role, userId, operation) {
  await db.exec(`set role ${role}`);
  if (userId) {
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [userId]);
  } else {
    await db.exec("select set_config('request.jwt.claim.sub', '', false)");
  }
  try {
    return await operation();
  } finally {
    await db.exec('reset role');
    await db.exec("select set_config('request.jwt.claim.sub', '', false)");
  }
}

async function scalar(db, query, params = []) {
  const result = await db.query(query, params);
  assert.equal(result.rows.length, 1, `Expected one row for: ${query}`);
  const values = Object.values(result.rows[0]);
  assert.equal(values.length, 1, `Expected one column for: ${query}`);
  return values[0];
}

async function expectError(label, operation, pattern) {
  try {
    await operation();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    assert.match(message, pattern, `${label}: unexpected error: ${message}`);
    pass(label);
    return;
  }
  assert.fail(`${label}: expected the operation to fail`);
}

const bootstrapSql = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;

  create schema auth;
  create schema private;

  create or replace function auth.uid()
  returns uuid
  language sql
  stable
  set search_path = ''
  as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
  $$;

  grant usage on schema auth to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;

  create table public.profiles (
    id uuid primary key,
    display_name text,
    username text,
    avatar_url text
  );

  create table public.crews (
    id uuid primary key,
    name text not null
  );

  create table public.crew_members (
    crew_id uuid not null references public.crews(id) on delete cascade,
    user_id uuid not null references public.profiles(id) on delete cascade,
    primary key (crew_id, user_id)
  );

  create table public.follows (
    follower_id uuid not null references public.profiles(id) on delete cascade,
    following_id uuid not null references public.profiles(id) on delete cascade,
    primary key (follower_id, following_id)
  );

  create table public.user_blocks (
    blocker_id uuid not null references public.profiles(id) on delete cascade,
    blocked_id uuid not null references public.profiles(id) on delete cascade,
    primary key (blocker_id, blocked_id)
  );

  create or replace function private.noxa_users_blocked(first_user uuid, second_user uuid)
  returns boolean
  language sql
  stable
  security definer
  set search_path = ''
  as $$
    select exists (
      select 1
      from public.user_blocks
      where (blocker_id = first_user and blocked_id = second_user)
         or (blocker_id = second_user and blocked_id = first_user)
    );
  $$;

  revoke all on function private.noxa_users_blocked(uuid, uuid)
    from public, anon, authenticated, service_role;
  grant usage on schema private to authenticated;
  grant execute on function private.noxa_users_blocked(uuid, uuid)
    to authenticated;

  create publication supabase_realtime;

  insert into public.profiles (id, display_name, username) values
    ('${ids.host}', 'Host', 'host'),
    ('${ids.friend}', 'Friend', 'friend'),
    ('${ids.secondFriend}', 'Second Friend', 'secondfriend'),
    ('${ids.outsider}', 'Outsider', 'outsider'),
    ('${ids.blocked}', 'Blocked', 'blocked');

  insert into public.follows (follower_id, following_id) values
    ('${ids.host}', '${ids.friend}'),
    ('${ids.friend}', '${ids.host}'),
    ('${ids.host}', '${ids.secondFriend}'),
    ('${ids.secondFriend}', '${ids.host}'),
    ('${ids.host}', '${ids.blocked}'),
    ('${ids.blocked}', '${ids.host}');

  insert into public.user_blocks (blocker_id, blocked_id)
  values ('${ids.blocked}', '${ids.host}');
`;

const db = await PGlite.create();

try {
  await db.exec(bootstrapSql);
  await db.exec(baseSql);
  await db.exec(lobbySql);
  await db.exec(quickSql);
  await db.exec(activeCancelGuardSql);
  await db.exec(sharedDestinationSql);
  pass('base, quick-flow, cancel guard, and shared-destination migrations compile together');

  const driveMode = await db.query(`
    select data_type, is_nullable, column_default
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'drive_sessions'
      and column_name = 'drive_mode'
  `);
  assert.equal(driveMode.rows.length, 1);
  assert.equal(driveMode.rows[0].data_type, 'text');
  assert.equal(driveMode.rows[0].is_nullable, 'NO');
  assert.match(String(driveMode.rows[0].column_default), /planned/);
  pass('drive_mode is additive and defaults existing planned drives safely');

  const quickRpc = await db.query(`
    select
      p.proname,
      p.prosecdef,
      p.proconfig,
      has_function_privilege('public', p.oid, 'execute') as public_execute,
      has_function_privilege('anon', p.oid, 'execute') as anon_execute,
      has_function_privilege('authenticated', p.oid, 'execute') as authenticated_execute
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'noxa_create_quick_drive',
        'noxa_get_my_pending_quick_drive_invitation',
        'noxa_get_quick_drive_invitation'
      )
    order by p.proname
  `);
  assert.equal(quickRpc.rows.length, 3);
  for (const row of quickRpc.rows) {
    assert.equal(row.prosecdef, true, `${row.proname} must be SECURITY DEFINER`);
    assert.ok(row.proconfig?.includes('search_path=""'));
    assert.equal(row.public_execute, false);
    assert.equal(row.anon_execute, false);
    assert.equal(row.authenticated_execute, true);
  }
  pass('quick RPC surface is authenticated and hardened');

  await expectError(
    'quick creation rejects non-mutual users',
    () => asRole(db, 'authenticated', ids.host, () =>
      scalar(db, 'select public.noxa_create_quick_drive($1)', [ids.outsider]),
    ),
    /mutual friend/i,
  );

  await expectError(
    'quick creation respects existing block privacy',
    () => asRole(db, 'authenticated', ids.host, () =>
      scalar(db, 'select public.noxa_create_quick_drive($1)', [ids.blocked]),
    ),
    /cannot be invited/i,
  );

  const created = await asRole(db, 'authenticated', ids.host, () =>
    scalar(db, 'select public.noxa_create_quick_drive($1)', [ids.friend]),
  );
  const driveId = created.drive_session_id;
  const invitationId = created.invitation_id;
  assert.ok(driveId);
  assert.ok(invitationId);

  const draftState = await db.query(
    `select drive_mode, status, route_version, route_geometry, scheduled_start_at
     from public.drive_sessions
     where id = $1`,
    [driveId],
  );
  assert.deepEqual(draftState.rows, [{
    drive_mode: 'quick',
    status: 'draft',
    route_version: 0,
    route_geometry: null,
    scheduled_start_at: null,
  }]);
  pass('one tap creates a route-free, schedule-free private quick session');

  const sameInvite = await asRole(db, 'authenticated', ids.host, () =>
    scalar(db, 'select public.noxa_create_quick_drive($1)', [ids.friend]),
  );
  assert.equal(sameInvite.drive_session_id, driveId);
  assert.equal(sameInvite.invitation_id, invitationId);
  pass('repeated tap is idempotent for the same pending friend');

  await expectError(
    'host cannot fork another pending quick invitation',
    () => asRole(db, 'authenticated', ids.host, () =>
      scalar(db, 'select public.noxa_create_quick_drive($1)', [ids.secondFriend]),
    ),
    /finish or cancel/i,
  );

  await expectError(
    'invitee cannot create a reciprocal pending quick session',
    () => asRole(db, 'authenticated', ids.friend, () =>
      scalar(db, 'select public.noxa_create_quick_drive($1)', [ids.host]),
    ),
    /already has a pending Drive Together invitation/i,
  );

  const quickPreview = await asRole(db, 'authenticated', ids.friend, () =>
    scalar(db, 'select public.noxa_get_quick_drive_invitation($1)', [invitationId]),
  );
  assert.equal(quickPreview.drive_session_id, driveId);
  assert.equal(quickPreview.host_id, ids.host);
  pass('only the invitee can resolve a pending quick invitation');

  const outsiderPreview = await asRole(db, 'authenticated', ids.outsider, () =>
    scalar(db, 'select public.noxa_get_quick_drive_invitation($1)', [invitationId]),
  );
  assert.equal(outsiderPreview, null);
  pass('quick invitation lookup does not disclose it to outsiders');

  const accepted = await asRole(db, 'authenticated', ids.friend, () =>
    scalar(
      db,
      'select public.noxa_respond_to_drive_invitation($1, true)',
      [invitationId],
    ),
  );
  assert.equal(accepted, true);

  const activeState = await db.query(
    `select
       status,
       route_version,
       route_geometry,
       scheduled_start_at,
       extract(epoch from (active_expires_at - started_at))::integer as active_seconds,
       (select count(*)::integer
        from public.drive_participants p
        where p.drive_session_id = drive_sessions.id and p.status = 'active') as active_participants
     from public.drive_sessions
     where id = $1`,
    [driveId],
  );
  assert.deepEqual(activeState.rows, [{
    status: 'active',
    route_version: 0,
    route_geometry: null,
    scheduled_start_at: null,
    active_seconds: 28800,
    active_participants: 2,
  }]);
  pass('Join automatically activates both drivers without route, Ready, Lobby, or Start');

  await expectError(
    'stale waiting UI cannot cancel an already-active quick drive',
    () => asRole(db, 'authenticated', ids.host, () =>
      scalar(db, 'select public.noxa_cancel_drive($1)', [driveId]),
    ),
    /must be ended, not cancelled/i,
  );

  const ended = await asRole(db, 'authenticated', ids.host, () =>
    scalar(db, 'select public.noxa_end_drive($1)', [driveId]),
  );
  assert.equal(ended, true);
  assert.equal(
    await scalar(db, 'select count(*)::integer from public.drive_sessions where id = $1', [driveId]),
    0,
  );
  pass('ending a quick drive deletes it instead of retaining History');

  const secondCreated = await asRole(db, 'authenticated', ids.host, () =>
    scalar(db, 'select public.noxa_create_quick_drive($1)', [ids.secondFriend]),
  );
  const declined = await asRole(db, 'authenticated', ids.secondFriend, () =>
    scalar(
      db,
      'select public.noxa_respond_to_drive_invitation($1, false)',
      [secondCreated.invitation_id],
    ),
  );
  assert.equal(declined, true);
  assert.equal(
    await scalar(db, 'select status from public.drive_sessions where id = $1', [secondCreated.drive_session_id]),
    'draft',
  );
  pass('declining one quick invitation does not destroy the room');

  const cancelledDraft = await asRole(db, 'authenticated', ids.host, () =>
    scalar(db, 'select public.noxa_cancel_drive($1)', [secondCreated.drive_session_id]),
  );
  assert.equal(cancelledDraft, true);
  assert.equal(
    await scalar(db, 'select count(*)::integer from public.drive_sessions where id = $1', [secondCreated.drive_session_id]),
    0,
  );
  pass('cancelling a waiting quick room deletes it instead of retaining History');

  const plannedId = await asRole(db, 'authenticated', ids.host, () =>
    scalar(
      db,
      "select public.noxa_create_drive_session('Planned Drive', null, null, null)",
    ),
  );
  const plannedInvitationId = await asRole(db, 'authenticated', ids.host, () =>
    scalar(
      db,
      'select public.noxa_invite_user_to_drive($1, $2, null)',
      [plannedId, ids.friend],
    ),
  );
  const plannedAccepted = await asRole(db, 'authenticated', ids.friend, () =>
    scalar(
      db,
      'select public.noxa_respond_to_drive_invitation($1, true)',
      [plannedInvitationId],
    ),
  );
  assert.equal(plannedAccepted, true);
  assert.equal(
    await scalar(db, 'select status from public.drive_sessions where id = $1', [plannedId]),
    'draft',
  );
  await expectError(
    'planned Group Drive still requires its calculated route',
    () => asRole(db, 'authenticated', ids.host, () =>
      scalar(db, 'select public.noxa_start_drive($1)', [plannedId]),
    ),
    /calculated start-to-end route/i,
  );

  await expectError(
    'shared-destination room rejects more than seven invitees',
    () => asRole(db, 'authenticated', ids.host, () =>
      scalar(
        db,
        `select public.noxa_create_quick_drive_with_destination(
          array[
            '60000000-0000-4000-8000-000000000001'::uuid,
            '60000000-0000-4000-8000-000000000002'::uuid,
            '60000000-0000-4000-8000-000000000003'::uuid,
            '60000000-0000-4000-8000-000000000004'::uuid,
            '60000000-0000-4000-8000-000000000005'::uuid,
            '60000000-0000-4000-8000-000000000006'::uuid,
            '60000000-0000-4000-8000-000000000007'::uuid,
            '60000000-0000-4000-8000-000000000008'::uuid
          ],
          40.6264,
          22.9484,
          'White Tower'
        )`,
      ),
    ),
    /2 to 8 drivers/i,
  );

  const sharedRoom = await asRole(db, 'authenticated', ids.host, () =>
    scalar(
      db,
      'select public.noxa_create_quick_drive_with_destination($1, $2, $3, $4)',
      [[ids.friend, ids.secondFriend], 40.6264, 22.9484, 'White Tower'],
    ),
  );
  const sharedDriveId = sharedRoom.drive_session_id;
  assert.ok(sharedDriveId);
  assert.equal(sharedRoom.invitation_ids.length, 2);

  const destinationState = await db.query(
    `select drive_mode, status, destination_label, destination_version, destination_updated_by
     from public.drive_sessions where id = $1`,
    [sharedDriveId],
  );
  assert.deepEqual(destinationState.rows, [{
    drive_mode: 'quick',
    status: 'draft',
    destination_label: 'White Tower',
    destination_version: 1,
    destination_updated_by: ids.host,
  }]);
  pass('shared destination is committed before invitations are accepted');

  const inviteRows = await db.query(
    `select id, invited_user_id
     from public.drive_invitations
     where drive_session_id = $1 and status = 'invited'
     order by invited_user_id`,
    [sharedDriveId],
  );
  const inviteByUser = new Map(inviteRows.rows.map((row) => [row.invited_user_id, row.id]));

  const declineOne = await asRole(db, 'authenticated', ids.secondFriend, () =>
    scalar(
      db,
      'select public.noxa_respond_to_drive_invitation($1, false)',
      [inviteByUser.get(ids.secondFriend)],
    ),
  );
  assert.equal(declineOne, true);
  assert.equal(
    await scalar(db, 'select status from public.drive_sessions where id = $1', [sharedDriveId]),
    'draft',
  );
  pass('one decline leaves a multi-driver room available');

  const firstAccept = await asRole(db, 'authenticated', ids.friend, () =>
    scalar(
      db,
      'select public.noxa_respond_to_drive_invitation($1, true)',
      [inviteByUser.get(ids.friend)],
    ),
  );
  assert.equal(firstAccept, true);
  assert.equal(
    await scalar(db, 'select status from public.drive_sessions where id = $1', [sharedDriveId]),
    'active',
  );
  pass('first acceptance automatically activates the shared-destination room');

  const lateInvitationId = await asRole(db, 'authenticated', ids.host, () =>
    scalar(
      db,
      'select public.noxa_invite_quick_drive_user($1, $2)',
      [sharedDriveId, ids.secondFriend],
    ),
  );
  assert.ok(lateInvitationId);

  const lateAccept = await asRole(db, 'authenticated', ids.secondFriend, () =>
    scalar(
      db,
      'select public.noxa_respond_to_drive_invitation($1, true)',
      [lateInvitationId],
    ),
  );
  assert.equal(lateAccept, true);
  assert.equal(
    await scalar(
      db,
      `select count(*)::integer from public.drive_participants
       where drive_session_id = $1 and status = 'active'`,
      [sharedDriveId],
    ),
    3,
  );
  pass('late join adds an active participant after the drive already started');

  const proposal = await asRole(db, 'authenticated', ids.friend, () =>
    scalar(
      db,
      'select public.noxa_propose_quick_drive_destination($1, $2, $3, $4)',
      [sharedDriveId, 40.6401, 22.9444, 'Aristotelous Square'],
    ),
  );
  assert.equal(proposal, true);
  assert.equal(
    await scalar(db, 'select destination_version from public.drive_sessions where id = $1', [sharedDriveId]),
    1,
  );
  assert.equal(
    await scalar(db, 'select proposed_destination_by from public.drive_sessions where id = $1', [sharedDriveId]),
    ids.friend,
  );
  pass('participant proposal does not change the canonical destination before host approval');

  const approved = await asRole(db, 'authenticated', ids.host, () =>
    scalar(
      db,
      'select public.noxa_respond_quick_drive_destination_proposal($1, true)',
      [sharedDriveId],
    ),
  );
  assert.equal(approved, true);

  const approvedDestination = await db.query(
    `select destination_label, destination_version, destination_updated_by, proposed_destination_by
     from public.drive_sessions where id = $1`,
    [sharedDriveId],
  );
  assert.deepEqual(approvedDestination.rows, [{
    destination_label: 'Aristotelous Square',
    destination_version: 2,
    destination_updated_by: ids.friend,
    proposed_destination_by: null,
  }]);
  pass('host approval atomically commits the latest proposal and increments destination version');

  const hostProgress = await asRole(db, 'authenticated', ids.host, () =>
    scalar(
      db,
      'select public.noxa_upsert_quick_drive_navigation_progress($1,$2,$3,$4,$5,$6,$7)',
      [sharedDriveId, 40.63, 22.95, 90, 2, 1450, 'moving'],
    ),
  );
  assert.equal(hostProgress.ended, false);

  for (const [userId, latitude, remaining] of [
    [ids.friend, 40.6399, 35],
    [ids.secondFriend, 40.6398, 28],
  ]) {
    const progress = await asRole(db, 'authenticated', userId, () =>
      scalar(
        db,
        'select public.noxa_upsert_quick_drive_navigation_progress($1,$2,$3,$4,$5,$6,$7)',
        [sharedDriveId, latitude, 22.9445, 180, 2, remaining, 'arrived'],
      ),
    );
    assert.equal(progress.ended, false);
  }

  const participantMetrics = await db.query(
    `select user_id, remaining_distance_meters::integer as remaining_distance_meters, route_destination_version
     from public.drive_location_state
     where drive_session_id = $1
     order by user_id`,
    [sharedDriveId],
  );
  assert.equal(participantMetrics.rows.length, 3);
  assert.ok(participantMetrics.rows.every((row) => row.route_destination_version === 2));
  pass('each participant publishes only their own remaining distance for the current destination version');

  const finalArrival = await asRole(db, 'authenticated', ids.host, () =>
    scalar(
      db,
      'select public.noxa_upsert_quick_drive_navigation_progress($1,$2,$3,$4,$5,$6,$7)',
      [sharedDriveId, 40.64005, 22.94442, 0, 2, 20, 'arrived'],
    ),
  );
  assert.equal(finalArrival.ended, true);
  assert.equal(
    await scalar(db, 'select count(*)::integer from public.drive_sessions where id = $1', [sharedDriveId]),
    0,
  );
  pass('all participants arriving automatically ends and deletes the quick room without History');

  // Candidate opt-in flow runs after the full legacy quick-drive regression.
  await db.exec(fs.readFileSync(path.join(repoRoot, 'supabase/migrations/20261210231412_quick_lobby_manual_start.sql'), 'utf8'));
  await db.exec(fs.readFileSync(path.join(repoRoot, 'supabase/migrations/20261211001414_pre_release_audit_fixes.sql'), 'utf8'));
  const rpcPerms = await db.query(`select
    has_function_privilege('anon','public.noxa_start_quick_lobby(uuid)','EXECUTE') anon_start,
    has_function_privilege('authenticated','public.noxa_start_quick_lobby(uuid)','EXECUTE') authenticated_start`);
  assert.deepEqual(rpcPerms.rows, [{anon_start:false, authenticated_start:true}]);
  pass('manual lobby start RPC grants authenticated access only');

  const lobbyRoom = await asRole(db, 'authenticated', ids.host, () =>
    scalar(db,'select public.noxa_create_quick_lobby_with_destination($1,$2,$3,$4)',
      [[ids.friend, ids.secondFriend],40.6264,22.9484,'Shared destination']));
  const lobbyId = lobbyRoom.drive_session_id;
  assert.equal(await scalar(db,'select quick_manual_start from public.drive_sessions where id=$1',[lobbyId]),true);
  await expectError('host cannot start alone',()=>asRole(db,'authenticated',ids.host,()=>
    scalar(db,'select public.noxa_start_quick_lobby($1)',[lobbyId])),/at least one driver/i);
  const lobbyInviteRows = await db.query('select id,invited_user_id from public.drive_invitations where drive_session_id=$1',[lobbyId]);
  const lobbyInvites = new Map(lobbyInviteRows.rows.map(r=>[r.invited_user_id,r.id]));
  assert.equal(await asRole(db,'authenticated',ids.friend,()=>scalar(db,
    'select public.noxa_respond_to_drive_invitation($1,true)',[lobbyInvites.get(ids.friend)])),true);
  assert.equal(await scalar(db,'select status from public.drive_sessions where id=$1',[lobbyId]),'draft');
  assert.equal(await scalar(db,'select count(*)::int from public.drive_participants where drive_session_id=$1 and status=\'accepted\'',[lobbyId]),2);
  assert.equal(await scalar(db,'select count(*)::int from public.drive_location_state where drive_session_id=$1',[lobbyId]),0);
  pass('acceptance joins the lobby without starting or creating location records');
  assert.equal(await asRole(db,'authenticated',ids.friend,()=>scalar(db,'select count(*)::int from public.drive_sessions where id=$1',[lobbyId])),1);
  assert.equal(await asRole(db,'authenticated',ids.outsider,()=>scalar(db,'select count(*)::int from public.drive_sessions where id=$1',[lobbyId])),0);
  pass('accepted guest can recover draft room, outsider cannot read it');
  for(const actor of [ids.friend,ids.outsider]) await expectError('non-host cannot start',()=>asRole(db,'authenticated',actor,()=>
    scalar(db,'select public.noxa_start_quick_lobby($1)',[lobbyId])),/unavailable/i);
  assert.equal(await asRole(db,'authenticated',ids.host,()=>scalar(db,'select public.noxa_propose_quick_drive_destination($1,$2,$3,$4)',[lobbyId,40.6401,22.9444,'Updated point'])),true);
  assert.equal(await scalar(db,'select destination_version from public.drive_sessions where id=$1',[lobbyId]),2);
  pass('host can update the common destination in the existing lobby');
  assert.equal(await asRole(db,'authenticated',ids.host,()=>scalar(db,'select public.noxa_start_quick_lobby($1)',[lobbyId])),true);
  const startedLobby=await db.query("select status,started_at::text,destination_version from public.drive_sessions where id=$1",[lobbyId]);
  assert.equal(startedLobby.rows[0].status,'active');
  assert.equal(startedLobby.rows[0].destination_version,2);
  assert.equal(await scalar(db,"select count(*)::int from public.drive_participants where drive_session_id=$1 and status='active'",[lobbyId]),2);
  assert.equal(await asRole(db,'authenticated',ids.host,()=>scalar(db,'select public.noxa_start_quick_lobby($1)',[lobbyId])),true);
  assert.deepEqual((await db.query("select status,started_at::text,destination_version from public.drive_sessions where id=$1",[lobbyId])).rows,startedLobby.rows);
  pass('host starts the same room atomically, duplicate Start does not reset the drive');
  assert.equal(await asRole(db,'authenticated',ids.secondFriend,()=>scalar(db,'select public.noxa_respond_to_drive_invitation($1,true)',[lobbyInvites.get(ids.secondFriend)])),true);
  assert.equal(await scalar(db,"select count(*)::int from public.drive_participants where drive_session_id=$1 and status='active'",[lobbyId]),3);
  pass('late invitation joins the already-active room');

  const firstJoin = await db.query('select joined_at::text from public.drive_participants where drive_session_id=$1 and user_id=$2', [lobbyId, ids.friend]);
  assert.equal(await asRole(db,'authenticated',ids.friend,()=>scalar(db,'select public.noxa_leave_drive($1)',[lobbyId])),true);
  assert.equal(await scalar(db,"select status from public.drive_participants where drive_session_id=$1 and user_id=$2",[lobbyId,ids.friend]),'left');
  const rejoinInvite = await asRole(db,'authenticated',ids.host,()=>scalar(db,'select public.noxa_invite_quick_drive_user($1,$2)',[lobbyId,ids.friend]));
  assert.equal(await asRole(db,'authenticated',ids.friend,()=>scalar(db,'select public.noxa_respond_to_drive_invitation($1,true)',[rejoinInvite])),true);
  const rejoined = await db.query('select status,left_at,joined_at::text from public.drive_participants where drive_session_id=$1 and user_id=$2', [lobbyId, ids.friend]);
  assert.equal(rejoined.rows.length,1);
  assert.equal(rejoined.rows[0].status,'active');
  assert.equal(rejoined.rows[0].left_at,null);
  assert.ok(rejoined.rows[0].joined_at >= firstJoin.rows[0].joined_at);
  pass('an explicitly re-invited driver rejoins the same active room without a duplicate participant row');

  assert.equal(await asRole(db,'authenticated',ids.host,()=>scalar(db,'select public.noxa_end_drive($1)',[lobbyId])),true);

  const legacyRoom=await asRole(db,'authenticated',ids.host,()=>scalar(db,'select public.noxa_create_quick_drive_with_destination($1,$2,$3,$4)',[[ids.friend],40.6264,22.9484,'Legacy']));
  assert.equal(await scalar(db,'select quick_manual_start from public.drive_sessions where id=$1',[legacyRoom.drive_session_id]),false);
  assert.equal(await asRole(db,'authenticated',ids.friend,()=>scalar(db,'select public.noxa_respond_to_drive_invitation($1,true)',[legacyRoom.invitation_ids[0]])),true);
  assert.equal(await scalar(db,'select status from public.drive_sessions where id=$1',[legacyRoom.drive_session_id]),'active');
  pass('previous builds keep the legacy first-join auto-start behavior');
  assert.equal(await asRole(db,'authenticated',ids.host,()=>scalar(db,'select public.noxa_end_drive($1)',[legacyRoom.drive_session_id])),true);

  console.log(`\nDrive Together quick-flow local database smoke: PASS (${checks} checks)`);
  console.log('Production and hosted Supabase were not contacted.');
} finally {
  await db.close();
}


/* Exercise the production room subscription with a deferred HTTP snapshot. */
{
  const { default: ts } = await import('typescript');
  const handlers = new Map();
  const requests = [];
  let removed = 0;
  let ended = 0;
  const versions = [];
  const roomId = 'synthetic-room';
  const channel = {
    on(_kind, filter, callback) {
      handlers.set(filter.event, callback);
      return this;
    },
    subscribe(callback) {
      handlers.set('status', callback);
      return this;
    },
  };
  const query = {
    select() { return this; },
    eq() { return this; },
    maybeSingle() {
      return new Promise((resolve) => requests.push(resolve));
    },
  };
  const fakeSupabase = {
    from() { return query; },
    channel() { return channel; },
    async removeChannel() { removed += 1; },
  };
  const filename = 'src/features/group-drive/runtime/quickRoomRealtime.ts';
  const output = ts.transpileModule(fs.readFileSync(path.join(repoRoot, filename), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    fileName: filename,
  }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', output)(
    (id) => {
      assert.equal(id, '@/src/lib/supabase');
      return { supabase: fakeSupabase };
    },
    module, module.exports,
  );
  const row = (version) => ({
    id: roomId, status: 'active', host_id: 'synthetic-host',
    destination_latitude: 1, destination_longitude: 1,
    destination_label: 'Synthetic destination', destination_version: version,
    destination_updated_by: null, destination_updated_at: null,
    proposed_destination_latitude: null, proposed_destination_longitude: null,
    proposed_destination_by: null, proposed_destination_at: null,
  });
  const flush = () => new Promise((resolve) => setImmediate(resolve));
  const pending = module.exports.subscribeToQuickDriveRoomState(roomId, {
    onState: (room) => versions.push(room.destination.version),
    onEnded: () => { ended += 1; },
    onError: (error) => { throw error; },
  });
  assert.equal(requests.length, 1);
  handlers.get('UPDATE')();
  handlers.get('UPDATE')();
  handlers.get('status')('SUBSCRIBED');
  assert.equal(requests.length, 1, 'No concurrent HTTP reads');
  requests[0]({ data: row(1), error: null });
  const teardown = await pending;
  try {
    assert.equal(requests.length, 2, 'Updates during a read trigger one immediate follow-up');
    requests[1]({ data: row(2), error: null });
    await flush();
    assert.deepEqual(versions, [1, 2]);
    handlers.get('DELETE')({ old: { id: 'other-room' } });
    assert.equal(requests.length, 2, 'Unrelated deletion must not affect current room');
    handlers.get('DELETE')({ old: { id: roomId } });
    assert.equal(ended, 0, 'Deletion event alone is not authoritative');
    assert.equal(requests.length, 3);
    requests[2]({ data: null, error: null });
    await flush();
    assert.equal(ended, 1);
    assert.equal(removed, 1);
    handlers.get('UPDATE')();
    assert.equal(requests.length, 3, 'Closed room ignores late events');
    console.log('Quick room reconciliation regression: PASS');
  } finally {
    await teardown();
  }
}
