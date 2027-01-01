import assert from 'node:assert/strict';
import type { DatabaseSync } from 'node:sqlite';
import { signSession } from '../worker/lib/auth.ts';

export async function verifyRecovery(db:DatabaseSync, request:(p:string,i?:RequestInit)=>Promise<Response>, owner:string, secret:string) {
  const call = (path:string, method='GET', data?:unknown, Cookie=owner) => request('/api/admin/'+path,{
    method, headers:{ Cookie,'Content-Type':'application/json' },body: JSON.stringify(data),
  });
  db.exec(`INSERT INTO admins(id,email,totp_secret) VALUES ('mod','test@invalid.test','fixture');
    INSERT INTO user_roles(id,user_id,role) VALUES('rm','mod','moderator');
    INSERT INTO moderator_permissions(id,user_id,resource,can_read,can_write,can_delete)
      VALUES('pm','mod','apps',1,1,1),('pe','mod','extensions',1,1,1)`);
  const mod='miyomi_session='+await signSession({sub:'mod'},secret,600);
  const admin='miyomi_session='+await signSession({sub:'adm2'},secret,600);
  assert.equal((await call('history','GET',undefined,mod)).status,403);
  assert.equal((await call('users/mod/role','PUT',{role:'super_admin'},mod)).status,403);
  assert.throws(()=>db.exec("UPDATE apps SET name='not authorized' WHERE id='app-1'"),/audit required/);
  assert.throws(()=>db.exec("DELETE FROM catalog_history"),/protected history/);
  assert.ok(db.prepare("SELECT 1 FROM catalog_history WHERE action='approve' AND actor='admin'").get());
  for(const [kind,slug,id] of [['apps','app','app-1'],['extensions','ext','ext-1']]){
    const path=kind+'/'+slug;
    const update=await call(path,'PUT',{repoUrl:'https://changed.test',actor:'fake'},mod);
    assert.equal(update.status,200,await update.text());
    const event=(await (await call('history?actor=mod&entity='+kind,'GET',undefined,admin)).json()).data[0];
    assert.equal(event.actor,'mod');
    assert.equal(event.risk,1);
    const preview='history/'+event.revision;
    const target=preview+'/restore';
    const body={head:event.revision,keys:['repo_url']};
    for(const cookie of [admin,mod]) assert.equal((await call(target,'POST',body,cookie)).status,403);
    assert.equal((await call(path,'PUT',{description:'Keep this'},mod)).status,200);
    assert.equal((await call(target,'POST',body)).status,409);
    body.head=(await (await call(preview)).json()).data.head;
    assert.equal((await call(target,'POST',{...body,keys:['id']})).status,400);
    assert.equal((await call(target,'POST',body)).status,200);
    const current=()=>db.prepare('SELECT * FROM '+kind+' WHERE id=?').get(id)!;
    assert.equal(current().description,'Keep this');
    assert.equal(current().repo_url,null);
    assert.equal((await call(target,'POST',body)).status,409);
    const count=()=>db.prepare("SELECT (SELECT count(*) FROM comments)+(SELECT count(*) FROM ratings) n").get()!.n;
    const n=count();
    assert.equal((await call(path,'DELETE',undefined,mod)).status,200);
    if(kind==='apps'){
      assert.equal((await call('groups/grp','PUT',{appIds:[]})).status,200);
      assert.ok(db.prepare("SELECT 1 FROM app_group_memberships WHERE app_id='app-1' AND group_id='grp'").get());
    }
    assert.equal(count(),n);
    assert.equal(current().status,'deleted');
    assert.equal((await request('/api/'+path)).status,404);
    const del=db.prepare("SELECT revision FROM catalog_history WHERE item=? ORDER BY revision DESC").get(id)!.revision;
    assert.equal((await call('history/'+del+'/restore','POST',{keys:['status'],head:del})).status,200);
    assert.equal(current().status,'approved');
    assert.equal((await request('/api/'+path)).status,200);
  }
  const alerts=(await (await call('history/alerts')).json()).data;
  assert.equal(alerts.filter(a=>a.actor==='mod').length,1);
  assert.equal(alerts.find(a=>a.actor==='mod').links,2);
  assert.equal((await call('groups/grp','PUT',{extensionIds:['ext-1']})).status,200);
  const [added]=(await (await call('history?entity=extension_group_memberships')).json()).data;
  assert.equal((await call('history/'+added.revision+'/restore','POST',{head:added.revision,keys:['remove_membership']})).status,200);
  assert.equal(db.prepare("SELECT 1 FROM extension_group_memberships WHERE extension_id='ext-1'").get(),undefined);
  const [removed]=(await (await call('history?entity=extension_group_memberships')).json()).data;
  assert.equal((await call('history/'+removed.revision+'/restore','POST',{head:removed.revision,keys:['extension_id','group_id']})).status,200);
  assert.ok(db.prepare("SELECT 1 FROM extension_group_memberships WHERE extension_id='ext-1'").get());
  db.exec("CREATE TRIGGER fail_test BEFORE INSERT ON catalog_history BEGIN SELECT RAISE(ABORT,'fixture'); END;");
  const failed=await call('apps/app','PUT',{description:'discard'},mod);
  assert.equal(failed.status,500);
  assert.equal(db.prepare("SELECT description FROM apps WHERE id='app-1'").get()!.description,'Keep this');
  assert.equal(db.prepare('SELECT * FROM catalog_context').get(),undefined);
  db.exec('DROP TRIGGER fail_test');
  for (const isActive of [false,true]){
    assert.equal((await call('users/mod/active','PATCH',{isActive})).status,200);
    assert.equal((await call('apps/app','GET',undefined,mod)).status,401);
  }
}
