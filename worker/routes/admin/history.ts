import { readScreens, screenKey } from '../../../src/utils/appScreenshots.ts';
import { retainLogo } from '../../lib/catalog-logo.ts';
import { Hono } from 'hono';
import { fail, ok, pagination, requireMinRole, requireSuperAdmin, type AppEnv } from '../../lib/http.ts';
import { auditBatch } from '../../lib/catalog-audit.ts';
import { catalog, listings } from '../../lib/catalog-fields.ts';
import { readingRecord } from '../../lib/blog-reading.ts';

export const historyRouter = new Hono<AppEnv>();
historyRouter.use('*', requireMinRole('admin'));

const summary = `h.revision,h.actor,coalesce(a.display_name,h.actor) AS editor,h.entity,h.item,h.label,
  h.action,h.source,h.risk,h.recorded,h.request_id`;
const from = ' FROM catalog_history h LEFT JOIN admins a ON a.id=h.actor ';
historyRouter.get('/', async c => {
  const { limit, offset } = pagination(c, 40);
  const conditions: string[] = [];
  const values: string[] = [];
  for (const [key, expr] of [
    ['search', "instr(lower(h.label||' '||h.item||' '||coalesce(json_extract(previous,'$.name'),'')||' '||coalesce(json_extract(previous,'$.title'),'')),lower(?))"],
    ['actor', "instr(lower(coalesce(a.display_name,'')||' '||h.actor),lower(?))"],
    ['entity','h.entity=?'], ['action','h.action=?'], ['date','substr(h.recorded,1,10)=?'], ['request','h.request_id=?'],
  ]) {
    const value = c.req.query(key)?.trim();
    if (value) { conditions.push(expr); values.push(value.slice(0,160)); }
  }
  const where = conditions.length ? ' WHERE '+conditions.join(' AND ') : '';
  const rows = await c.env.DB.prepare('SELECT '+summary+from+where+' ORDER BY revision DESC LIMIT ? OFFSET ?')
    .bind(...values, limit, offset).all();
  return ok(c, rows.results);
});

historyRouter.get('/alerts', async c => {
  const rows = await c.env.DB.prepare(`SELECT h.actor,coalesce(a.display_name,h.actor) editor,
    count(distinct request_id) edits,count(distinct case when action='delete' then request_id end) removals,
    count(distinct case when risk=1 then request_id end) links,max(recorded) latest ${from}
    WHERE recorded>=strftime('%Y-%m-%dT%H:%M:%fZ','now','-15 minutes')
    GROUP BY h.actor HAVING edits>=10 OR removals>=3 OR links>0 ORDER BY latest DESC LIMIT 10`).bind().all();
  return ok(c, rows.results);
});

type Row = Record<string,string | number | null>;
type EventRow = { archive:string|null; entity:string; item:string; previous:string|null; following:string|null; revision:number };
// Restore screenshots and install links independently of newer metadata.
function expand(row:Row) {
  const copy={...row};
  const obj=JSON.parse(String(copy.metadata ?? '{}')) ?? {};
  if (Array.isArray(obj) || typeof obj !== 'object') throw Error('Unexpected metadata');
  delete copy.metadata;
  for(const k of Object.keys(obj)) copy['metadata.'+k]=JSON.stringify(obj[k]);
  return copy;
}

async function preview(db:D1Database, revision:string) {
  const [event] = (await db.prepare('SELECT '+summary+',previous,following,archive'+from+'WHERE revision=?')
    .bind(revision).all<EventRow>()).results;
  if (!event) return;
  const { entity, item } = event;
  const fields = catalog.get(entity);
  if (!fields) return;
  const before:Row|null = event.previous && JSON.parse(event.previous);
  const after:Row|null = event.following && JSON.parse(event.following);
  const membership = !fields.includes('id');
  const ids = membership ? fields : ['id'];
  const selector = ids.map(k => k+'=?').join(' AND ');
  const params = membership ? ids.map(k => (before ?? after)![k]) : [item];
  const [heads, items] = await db.batch<Row>([
    db.prepare('SELECT max(revision) head FROM catalog_history WHERE entity=? AND item=?').bind(entity,item),
    db.prepare(`SELECT ${fields.join(',')} FROM ${entity} WHERE ${selector}`).bind(...params),
  ]);
  const current = items.results[0] ?? null;
  const head = heads.results[0].head;
  if(before && after && current && fields.includes('metadata')) {
    try {
      const [old,changed,now]=[before,after,current].map(expand);
      const keys=Array.from(new Set([...Object.keys(old),...Object.keys(changed)]))
        .filter(k=>!['id','updated_at','created_at'].includes(k) && old[k]!==changed[k]);
      return { archive:event.archive,before:old,after:changed,current:now,head,keys,membership,selector,params,fields,entity,item };
    } catch { /* Legacy malformed metadata stays a single field. */ }
  }
  const keys = fields.filter(k => !['id','created_at','updated_at'].includes(k) && before?.[k] !== after?.[k]);
  return { archive:event.archive, before, after, current, head, keys, membership, selector, params, fields, entity, item };
}

historyRouter.get('/:revision', async c => {
  const data = await preview(c.env.DB,c.req.param('revision'));
  if (!data) return fail(c,404,'Change not found');
  const { before,after,current,head,keys,entity,membership } = data;
  return ok(c,{ archive:data.archive,before,after,current,head,keys,entity,membership });
});

historyRouter.post('/:revision/restore', requireSuperAdmin(), async c => {
  const input = await c.req.json().catch(() => null);
  const revision = c.req.param('revision');
  if (!/^\d+$/.test(revision) || !Array.isArray(input?.keys)) return fail(c,400,'Select fields to restore');
  const db = c.env.DB;
  const data = await preview(db,revision);
  if (!data) return fail(c,404,'Change not found');
  const { before, current, head, keys, entity, item, fields, selector, params, membership } = data;
  const selected = [...new Set<string>(input.keys)];
  if (head !== input.head) return fail(c,409,'This item changed. Reopen the preview.');
  if (membership && current && !before && head===Number(revision) &&
      selected.length===1 && selected[0]==='remove_membership') {
    const remove=db.prepare(`DELETE FROM ${entity} WHERE ${selector} AND
      (SELECT max(revision) FROM catalog_history WHERE entity=? AND item=?)=?`)
      .bind(...params,entity,item,head);
    const [result]=await auditBatch(c,[remove],Number(revision));
    return result.meta.changes ? ok(c,{restored:true}) : fail(c,409,'Membership changed. Reopen the preview.');
  }
  if (!before || selected.length===0 || selected.some(k=>!keys.includes(k))) return fail(c,400,'Invalid selection');
  if (selected.includes('icon_url') && current) {
    if (data.archive) before.icon_url=data.archive;
    await retainLogo(c,{iconUrl:current.icon_url,status:current.status},before.icon_url);
  }
  if (selected.includes('metadata.screenshots') && before['metadata.screenshots']) {
    const screens=readScreens(JSON.parse(String(before['metadata.screenshots'])));
    if (!screens || !c.env.MIYOMI_MEDIA) return fail(c,409,'Screenshot storage is unavailable.');
    const bucket=c.env.MIYOMI_MEDIA;
    for (const {id} of screens) {
      const files=await Promise.all([bucket.head(screenKey(id)),bucket.head(screenKey(id,true))]);
      if (files.some(file=>!file || file.customMetadata?.app!==item))
        return fail(c,409,'A saved screenshot is missing or belongs to another listing.');
    }
  }
  const guard = '(SELECT max(revision) FROM catalog_history WHERE entity=? AND item=?)=?';
  const version = [entity,item,head];
  let write:D1PreparedStatement;
  if (!current) {
    if (listings.includes(entity) || entity==='contributors' || selected.length!==keys.length ||
        Number(revision)!==head) return fail(c,409,'Cannot recreate this record');
    write=db.prepare(`INSERT INTO ${entity}(${fields.join(',')}) SELECT ${fields.map(()=>'?').join(',')} WHERE ${guard}`)
      .bind(...fields.map(k=>before[k]),...version);
  } else {
    if (membership || (current.status==='deleted' && (!selected.includes('status') || Number(revision)!==head))
      || (before.status==='deleted' && selected.includes('status'))) return fail(c,409,'Use the latest deletion to recover this item');
    const columns=selected.filter(k=>fields.includes(k));
    const metadata=selected.filter(k=>k.startsWith('metadata.'));
    if (metadata.length) {
      const obj:Record<string,unknown>=Object.create(null);
      for(const [key,value] of Object.entries(current)){
        if(key.startsWith('metadata.')) obj[key.slice(9)]=JSON.parse(String(value));
      }
      for(const k of metadata){
        if(before[k]===undefined) delete obj[k.slice(9)];
        else obj[k.slice(9)]=JSON.parse(String(before[k]));
      }
      before.metadata=Object.keys(obj).length ? JSON.stringify(obj) : null;
      columns.push('metadata');
    }
    const changes=columns.map(k=>k+'=?');
    if (fields.includes('updated_at')) changes.push("updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')");
    write=db.prepare(`UPDATE ${entity} SET ${changes.join(',')} WHERE ${selector} AND ${guard}`)
      .bind(...columns.map(k=>before[k]),...params,...version);
  }
  const ops=[write];
  if (entity==='blog_posts' && selected.includes('content')) {
    const record=readingRecord(item,String(before.content));
    ops.push(db.prepare(`INSERT INTO settings(key,value,is_sensitive) SELECT ?,?,1 WHERE changes()>0
      ON CONFLICT(key) DO UPDATE SET value=excluded.value,is_sensitive=1`).bind(record.key,JSON.stringify(record.value)));
  }
  try {
    const [result]=await auditBatch(c,ops,Number(revision));
    if (!result.meta.changes) return fail(c,409,'This item changed. Reopen the preview.');
    return ok(c,{ restored:true });
  } catch {
    return fail(c,409,'Restore failed. Check for a conflicting slug, missing relation or changed permissions.');
  }
});
