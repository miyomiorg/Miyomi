import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { unstable_splitSqlQuery } from 'wrangler';
import { app } from '../worker/index.ts';
import { signSession } from '../worker/lib/auth.ts';
import { catalogMigration } from './catalog-migration.ts';

// Disposable bindings only. No Wrangler configuration or remote resources.
const mf = new Miniflare(convertV4MiniflareOptions({name:'local',compatibilityDate:'2026-01-01',modules:true, script:'export default {}', d1Databases:['DB'],r2Buckets:['MIYOMI_MEDIA']}));
const originalFetch=globalThis.fetch;
try {
  const DB=await mf.getD1Database('DB');
  const MIYOMI_MEDIA=await mf.getR2Bucket('MIYOMI_MEDIA');
  const run=async (sql:string)=>DB.batch(unstable_splitSqlQuery(sql).map(q=>DB.prepare(q)));
  const dir=new URL('../worker/db/drizzle/',import.meta.url);
  for(const file of readdirSync(dir).filter(f=>f.endsWith('.sql')).sort())await run(readFileSync(new URL(file,dir),'utf8'));
  await run(`INSERT INTO admins(id,email,totp_secret) VALUES('owner','owner@test.invalid','fixture');
    INSERT INTO user_roles(id,user_id,role) VALUES('r','owner','super_admin');
    INSERT INTO apps(id,name,slug,status,icon_url) VALUES('a','First','first','approved','https://raw.githubusercontent.com/example/test/main/logo.png');
    INSERT INTO ratings(item_type,item_id,voter_id,score) VALUES('app','a','private',5);`);
  await run(catalogMigration());
  const SESSION_SECRET=crypto.randomUUID();
  const Cookie='miyomi_session='+await signSession({sub:'owner'},SESSION_SECRET,600);
  const env={DB,MIYOMI_MEDIA,SESSION_SECRET,SITE_URL:'https://miyomi.test'};
  const call=async (path:string,method='GET',body?:unknown)=>{
    const response=await app.request('https://miyomi.test/api/admin/'+path,{
      method,headers:{Cookie,'Content-Type':'application/json'},body:JSON.stringify(body)
    },env);
    const result=await response.json();
    assert.ok(response.ok,JSON.stringify(result));
    return result.data;
  };
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aJkAAAAASUVORK5CYII=','base64');
  globalThis.fetch=async(url,...args)=>String(url).startsWith('https://raw.githubusercontent.com/example/')
    ? new Response(png,{headers:{'Content-Type':'image/png'}}) : originalFetch(url,...args);
  await call('apps/first','PUT',{iconUrl:'https://example.org/new.png',repoUrl:'https://example.org/project',name:'Second'});
  const [event]=await call('history?search=first');
  const preview=await call('history/'+event.revision);
  assert.equal(preview.before.name,'First');
  assert.ok(preview.archive?.startsWith('https://cdn.miyomi.app/catalog/archive/'));
  const file=await MIYOMI_MEDIA.get(new URL(preview.archive).pathname.slice(1));
  assert.deepEqual(Buffer.from(await file!.arrayBuffer()),png);
  await call('history/'+event.revision+'/restore','POST',{head:preview.head,keys:['icon_url','name']});
  const restored=await call('apps/first');
  assert.equal(restored.iconUrl,preview.archive);
  assert.equal(restored.repoUrl,'https://example.org/project');
  const shot=crypto.randomUUID();
  for (const suffix of ['','-thumb']) await MIYOMI_MEDIA.put('apps/screens/'+shot+suffix+'.webp',png,{customMetadata:{owner:'owner',app:'a'}});
  await call('apps/first','PUT',{screenshots:[{id:shot}]});
  await call('apps/first','PUT',{screenshots:[]});
  const [removed]=await call('history');
  await call('apps/first','PUT',{developmentStatus:'suspended',metadata:{newer:'keep'}});
  const {head}=await call('history/'+removed.revision);
  await call('history/'+removed.revision+'/restore','POST',{head,keys:['metadata.screenshots']});
  const recovered=await call('apps/first');
  assert.equal(recovered.metadata.screenshots[0].id,shot);
  assert.equal(recovered.metadata.newer,'keep');
  await call('apps/first','DELETE');
  const [del]=await call('history?action=delete');
  await call('history/'+del.revision+'/restore','POST',{head:del.revision,keys:['status']});
  assert.equal((await call('apps/first')).status,'approved');
  assert.equal(await DB.prepare("SELECT score FROM ratings WHERE item_id='a'").first('score'),5);
  assert.equal(await DB.prepare('SELECT count(*) AS n FROM catalog_context').first('n'),0);
  console.log('PASS local D1 and R2, selective restore and protected deletion');
} finally {
  globalThis.fetch=originalFetch;
  await mf.dispose();
}
