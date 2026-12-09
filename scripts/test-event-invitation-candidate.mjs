import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
const ids = Object.fromEntries(['host','friend','other','blocked','outsider','event','privateEvent','pastEvent','fullEvent'].map((name,i)=>[name,'00000000-0000-4000-8000-'+String(i+1).padStart(12,'0')]));
const {host,friend,other,blocked,outsider,event,privateEvent,pastEvent,fullEvent}=ids;
const sql = path => fs.readFileSync(path,'utf8');
const scalar=async(q,args=[])=>Object.values((await db.query(q,args)).rows[0])[0];
async function asUser(user, callback) {
  await db.exec('set role authenticated');
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[user]);
  try { return await callback(); }
  finally { await db.exec('reset role'); await db.exec("select set_config('request.jwt.claim.sub','',false)"); }
}
const send=(user,e,target)=>asUser(user,()=>scalar('select public.noxa_invite_event_driver($1,$2)',[e,target]));
const respond=(user,id,accept)=>asUser(user,()=>scalar('select public.noxa_respond_to_event_invitation($1,$2)',[id,accept]));

try {
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth; create schema private;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
    $$;
    grant usage on schema auth to authenticated,anon;
    create table public.profiles(id uuid primary key,display_name text,username text);
    create table public.events(id uuid primary key,creator_id uuid not null references public.profiles(id),title text not null,is_public boolean not null,status text not null,starts_at timestamptz not null,capacity integer);
    create table public.event_attendees(event_id uuid references public.events(id),user_id uuid references public.profiles(id),response text not null,primary key(event_id,user_id));
    create table public.follows(follower_id uuid,following_id uuid,primary key(follower_id,following_id));
    create table public.user_blocks(blocker_id uuid,blocked_id uuid);
    create table public.notifications(id uuid primary key default gen_random_uuid(),user_id uuid,actor_id uuid,kind text,category text,title text,body text,data jsonb,dedupe_key text unique);
    create function private.noxa_enqueue_notification(target uuid, actor uuid, k text, c text, t text,b text,d jsonb,dk text) returns uuid language plpgsql as $$
      declare result uuid;
      begin
        if target=actor or exists(select 1 from public.user_blocks where (blocker_id=target and blocked_id=actor) or (blocker_id=actor and blocked_id=target)) then return null; end if;
        insert into public.notifications(user_id,actor_id,kind,category,title,body,data,dedupe_key) values(target,actor,k,c,t,b,d,dk) on conflict(dedupe_key) do nothing returning id into result;
        return result;
      end $$;
  `);
  // Production capacity trigger, not a mock of the acceptance constraint.
  await db.exec(sql('supabase/migrations/20260714224647_harden_event_experience.sql'));
  await db.exec(sql('scripts/sql/event-invitation-candidate.sql'));
  for(const user of [host,friend,other,blocked,outsider]) await db.query('insert into public.profiles values ($1,$2,null)',[user,user]);
  for(const [id,pub,future,capacity] of [[event,true,true,null],[privateEvent,false,true,null],[pastEvent,true,false,null],[fullEvent,true,true,1]]) {
    await db.query("insert into public.events values($1,$2,'Synthetic event',$3,'scheduled',now()+($4::int * interval '1 day'),$5)",[id,host,pub,future?1:-1,capacity]);
  }
  for(const user of [friend,other,blocked]) {
    await db.query('insert into public.follows values($1,$2),($2,$1)',[host,user]);
  }
  await db.query('insert into public.user_blocks values($1,$2)',[blocked,host]);
  assert.equal(await send(friend,event,other),'not_eligible','only host may invite');
  assert.equal(await send(host,event,host),'not_eligible','no self-invite');
  assert.equal(await send(host,event,outsider),'not_eligible','mutual follow required');
  assert.equal(await send(host,event,blocked),'not_eligible','blocked pair rejected');
  assert.equal(await send(host,privateEvent,friend),'not_eligible','private event excluded');
  assert.equal(await send(host,pastEvent,friend),'not_eligible','past event excluded');
  assert.equal(await send(host,event,friend),'sent');
  assert.equal(await send(host,event,friend),'already_invited');
  assert.equal(await scalar('select count(*)::int from public.notifications'),1);
  const invitation = await scalar('select id from public.event_invitations where event_id=$1 and invited_user_id=$2',[event,friend]);
  const notice=(await db.query('select user_id,kind,category,data from public.notifications')).rows[0];
  assert.deepEqual(notice,{user_id:friend,kind:'event_invite',category:'events',data:{event_id:event,event_invitation_id:invitation}});
  assert.equal(await asUser(outsider,()=>scalar('select count(*)::int from public.event_invitations')),0);
  assert.equal(await asUser(friend,()=>scalar('select count(*)::int from public.event_invitations')),1);
  assert.equal(await respond(outsider,invitation,true),'unavailable');
  assert.equal(await scalar('select count(*)::int from public.event_attendees'),0,'invitation must not add attendance');
  assert.equal(await respond(friend,invitation,true),'accepted');
  assert.equal(await scalar('select response from public.event_attendees where event_id=$1 and user_id=$2',[event,friend]),'going');
  assert.equal(await respond(friend,invitation,true),'unavailable');
  assert.equal(await send(host,event,other),'sent');
  const second=await scalar('select id from public.event_invitations where event_id=$1 and invited_user_id=$2',[event,other]);
  assert.equal(await respond(other,second,false),'declined');
  assert.equal(await scalar('select count(*)::int from public.event_attendees where user_id=$1',[other]),0);
  await db.query("insert into public.event_attendees values($1,$2,'going')",[fullEvent,host]);
  assert.equal(await send(host,fullEvent,friend),'sent');
  const full=await scalar('select id from public.event_invitations where event_id=$1 and invited_user_id=$2',[fullEvent,friend]);
  await assert.rejects(()=>respond(friend,full,true),/event capacity reached/);
  assert.equal(await scalar('select status from public.event_invitations where id=$1',[full]),'pending');
  await db.query("update public.events set status='cancelled' where id=$1",[fullEvent]);
  assert.equal(await respond(friend,full,true),'unavailable');
  assert.equal(await respond(friend,full,false),'declined');
  await db.exec('set role anon');
  try { await assert.rejects(()=>scalar('select public.noxa_invite_event_driver($1,$2)',[event,friend]),/permission denied/); }
  finally { await db.exec('reset role'); }
  console.log('Event invitation SQL candidate: PASS (isolated PGlite, production capacity trigger)');
} finally { await db.close(); }
