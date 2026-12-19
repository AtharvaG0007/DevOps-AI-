import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'

// PostgreSQL only. No network connections, provider secrets or hosted test accounts.
test('Supabase migrations and authorization', async t => {
  const db = new PGlite({ extensions: { pgcrypto } })
  t.after(() => db.close())
  const rows = async (sql, ...args) => (await db.query(sql, args)).rows
  const scalar = async (...args) => Object.values((await rows(...args))[0])[0]
  const deny = (sql, ...args) => assert.rejects(rows(sql,...args), { code: '42501' })
  async function login(id) {
    await db.exec('reset role; set role authenticated')
    await rows("select set_config('request.jwt.claim.sub',$1,false)", id)
  }
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create table auth.users(id uuid primary key default gen_random_uuid(), email text);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth to anon,authenticated,service_role;
    alter default privileges in schema public grant all on tables to anon,authenticated,service_role;
    alter default privileges in schema public grant execute on functions to anon,authenticated,service_role;
  `)
  const migrations = new URL('../migrations/',import.meta.url)
  for (const file of (await readdir(migrations)).filter(f => f.endsWith('.sql')).sort()) {
    await db.exec(await readFile(new URL(file,migrations),'utf8'))
    if (file.startsWith('002_')) {
      await db.exec("insert into auth.users(email) values ('legacy@example.invalid')")
    }
  }

  await t.test('RLS enabled and service RPCs unavailable to browser roles', async () => {
    assert.deepEqual(await rows("select tablename from pg_tables where schemaname='public' and not rowsecurity"),[])
    for (const role of ['anon','authenticated']) {
      for (const rpc of ['save_provider_credential(uuid,uuid,text,text,jsonb)','consume_mcp_request(uuid,uuid)','claim_investigation(uuid)','enqueue_investigation(uuid,uuid,uuid,text,text)','finish_investigation(uuid,uuid,jsonb,jsonb,text)']) {
        assert.equal(await scalar("select has_function_privilege($1,$2,'execute')",role,rpc),false)
      }
    }
    assert.equal(await scalar("select has_function_privilege('anon','create_workspace(text)','execute')"),false)
  })

  await t.test('queue ownership, lease and persistence', async () => {
    await db.exec('begin')
    try { await db.exec(await readFile(new URL('queue.sql',import.meta.url),'utf8')) }
    finally { await db.exec('rollback') }
  })

  const [a,b,c] = (await rows("insert into auth.users(email) values ('a@example.invalid'),('b@example.invalid'),('c@example.invalid') returning id")).map(r => r.id)
  const wa = await scalar('select id from workspaces where created_by=$1',a)
  const wb = await scalar('select id from workspaces where created_by=$1',b)
  const pa = await scalar("insert into projects(workspace_id,name) values ($1,'A') returning id",wa)
  await rows("insert into notifications(workspace_id,message) values ($1,'owner only')",wa)
  await t.test('profile backfill, signup trigger, isolation and workspace creation', async () => {
    assert.equal(await scalar('select count(*)::int from profiles'),4)
    await login(a)
    assert.equal(await scalar('select count(*)::int from profiles'),1)
    assert.equal(await scalar("select role from workspace_members where workspace_id=$1",wa),'owner')
    assert.equal(await scalar("select count(*)::int from workspaces"),1)
    assert.equal(await scalar('select id from projects'),pa)
    assert.equal(await scalar("update workspaces set name='Updated' where id=$1 returning name",wa),'Updated')
    await rows("update profiles set display_name='Alice' where id=$1",a)
    assert.equal(await scalar('select display_name from profiles'),'Alice')
    await deny("update workspaces set created_by=$1",b)
    await deny("select * from integration_credentials")
    await deny("select * from api_tokens")
    await deny("update integrations set status='connected'")
    await deny("insert into projects(workspace_id,name) values ($1,'spoof')",wa)
    await deny("insert into investigations(workspace_id,title,question) values ($1,'spoof','?')",wa)
    await login(b)
    for (const table of ['projects','notifications','audit_logs']) {
      assert.deepEqual(await rows('select * from '+table+' where workspace_id=$1',wa),[])
    }
    const created = await scalar("select create_workspace('Second')")
    assert.equal(await scalar('select role from workspace_members where workspace_id=$1',created),'owner')
  })
  await t.test('membership rules resist escalation and revoke access immediately', async () => {
    await login(b)
    await deny("select set_workspace_member($1,$2,'admin')",wa,b)
    await login(a)
    await deny("select remove_workspace_member($1,$2)",wa,a)
    await rows("select set_workspace_member($1,$2,'admin')",wa,b)
    await login(b)
    await deny("select set_workspace_member($1,$2,'admin')",wa,c)
    await deny("select remove_workspace_member($1,$2)",wa,a)
    await rows("select set_workspace_member($1,$2,'member')",wa,c)
    await login(c)
    assert.equal(await scalar("select message from notifications"),'owner only')
    await deny("select set_workspace_member($1,$2,'admin')",wa,c)
    await login(b)
    await rows('select remove_workspace_member($1,$2)',wa,c)
    await login(c)
    assert.deepEqual(await rows('select * from projects'),[])
  })
  await t.test('service-role inserts still enforce project tenant and integration constraints', async () => {
    await db.exec("reset role; reset request.jwt.claim.sub; set role service_role")
    await assert.rejects(rows("insert into investigations(workspace_id,project_id,title,question) values ($1,$2,'case','?')",wb,pa),{code:'23503'})
    const link = "insert into integrations(workspace_id,provider,status,external_account_id) values ($1,'github','connected','42')"
    await rows(link,wa)
    await assert.rejects(rows(link,wb),{code:'23505'})
    await rows("insert into api_tokens(workspace_id,name,token_hash) select $1,'test',i::text from generate_series(1,10) i",wa)
    const create = "insert into api_tokens(workspace_id,name,token_hash) values($1,'test','extra')"
    await assert.rejects(rows(create,wa),{code:'23514'})
    await rows("update api_tokens set revoked_at=now() where token_hash='1'")
    await rows(create,wa)
  })

  await t.test('MCP meters a workspace across tokens and checks revocation and expiry', async () => {
    await db.exec('reset role; set role service_role')
    const consume = 'select consume_mcp_request($1,$2)'
    const token = await scalar("select id from api_tokens where token_hash='extra'")
    const other = await scalar("select id from api_tokens where token_hash='2'")
    const revoked = await scalar("select id from api_tokens where token_hash='1'")
    assert.equal(await scalar(consume,token,wb),false)
    assert.equal(await scalar(consume,revoked,wa),false)
    await rows("update api_tokens set expires_at=now() where token_hash='3'")
    assert.equal(await scalar("select consume_mcp_request(id,workspace_id) from api_tokens where token_hash='3'"),false)
    for (let i=0;i<60;i++) assert.equal(await scalar(consume,i%2 ? token : other,wa),true)
    assert.equal(await scalar(consume,token,wa),false)
    assert.equal(await scalar("select count(*)::int from usage_records where event_type='mcp_request'"),60)
    await rows("update usage_records set created_at=now()-interval '61 seconds' where workspace_id=$1",wa)
    assert.equal(await scalar(consume,token,wa),true)
    await rows('update api_tokens set revoked_at=now() where id=$1',token)
    assert.equal(await scalar(consume,token,wa),false)
  })

  await t.test('verified provider writes require workspace authority and do not log ciphertext', async () => {
    await db.exec('reset role; set role service_role')
    const save = "select save_provider_credential($1,$2,'vercel',$3,$4)"
    await deny(save,wa,c,'test-envelope',{})
    await rows(save,wa,a,'test-envelope',{team:'dev'})
    assert.equal(await scalar("select metadata->>'team' from integrations where provider='vercel'"),'dev')
    await rows(save,wa,a,'second-envelope',{})
    assert.equal(await scalar("select encrypted_value from integration_credentials where provider='vercel_token'"),'second-envelope')
    await rows(save,wa,a,null,{})
    assert.equal(await scalar("select status from integrations where provider='vercel'"),'disconnected')
    assert.equal(await scalar("select count(*)::int from integration_credentials"),0)
    assert.equal(await scalar("select count(*)::int from audit_logs a where to_jsonb(a)::text like '%envelope%'"),0)
  })

  await t.test('children inherit tenant visibility and failures notify members without exposing errors', async () => {
    await db.exec('reset role; set role service_role')
    const job = await scalar("insert into investigations(workspace_id,project_id,title,question) values($1,$2,'Build','Why?') returning id",wa,pa)
    const evidence = await scalar("insert into investigation_evidence(investigation_id,source,label) values($1,'github','test') returning id",job)
    await rows("insert into investigation_events(investigation_id,event) values($1,'queued')",job)
    await rows(`insert into investigation_findings(investigation_id,evidence_ids,probable_cause,interpretation,confidence,actions,limitations)
      values($1,array[$2::uuid],'Timeout','Inspect CI',0.5,'{}','{}')`,job,evidence)
    const failure = await scalar("insert into investigations(workspace_id,title,question) values($1,'Deploy','Why?') returning id",wa)
    await rows("update investigations set status='failed',failure_reason='private detail' where id=$1",failure)
    for (const [user,count] of [[a,1],[c,0]]) {
      await login(user)
      for (const table of ['investigation_events','investigation_evidence','investigation_findings']) {
        assert.equal(await scalar('select count(*)::int from '+table+' where investigation_id=$1',job),count)
      }
      const notices = await rows("select message from notifications where message like $1",'%'+failure+'%')
      assert.equal(notices.length,count)
      assert.equal(JSON.stringify(notices).includes('private detail'),false)
    }
  })
})
