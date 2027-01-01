// D1 triggers for migration 0012. Generate once and apply as a unit during a catalog write pause.
import { catalog, listings } from '../worker/lib/catalog-fields.ts';

export function catalogMigration() {
  const statements = [`
CREATE TRIGGER history_keep BEFORE DELETE ON catalog_history BEGIN SELECT RAISE(ABORT,'protected history'); END;
CREATE TRIGGER history_lock BEFORE UPDATE ON catalog_history BEGIN SELECT RAISE(ABORT,'protected history'); END;
`];
  for (const [table, columns] of catalog) {
    const listing = listings.includes(table);
    const json = (row: string) => 'json_object(' + columns.map(k => `'${k}',${row}."${k}"`).join(',') + ')';
    const label = columns.find(k => ['name','title','question'].includes(k));
    const changed = (names: string[]) => names.map(k => `OLD."${k}" IS NOT NEW."${k}"`).join(' OR ') || '0';
    for (const op of ['INSERT','UPDATE','DELETE']) {
      const add = op === 'INSERT', remove = op === 'DELETE', edit = op === 'UPDATE';
      const row = remove ? 'OLD' : 'NEW';
      const key = columns.includes('id') ? row+'.id' : json(row);
      const checks = [];
      if (listing && remove) checks.push("SELECT RAISE(ABORT,'use recoverable deletion');");
      if (listing && edit) checks.push(`SELECT RAISE(ABORT,'restore required') WHERE OLD.status='deleted' AND (SELECT operation FROM catalog_context)!='restore';`);
      if (listing && !remove) checks.push(`SELECT RAISE(ABORT,'invalid status') WHERE NEW.status='deleted' AND (SELECT operation FROM catalog_context)!='delete';`);
      let risk = changed(columns.filter(k => /^(download|auto|manual|source|repo|upstream|website)_url$/.test(k)));
      if(table==='extensions') risk += " OR json_extract(CASE WHEN json_valid(OLD.metadata) THEN OLD.metadata END,'$.install_urls') IS NOT json_extract(CASE WHEN json_valid(NEW.metadata) THEN NEW.metadata END,'$.install_urls')";
      const action = listing && edit ? "WHEN NEW.status='deleted' THEN 'delete'" : '';
      const when = edit ? 'WHEN '+changed(columns) : '';
      statements.push(`
CREATE TRIGGER audit_${table}_${op} AFTER ${op} ON ${table} ${when}
BEGIN
  SELECT RAISE(ABORT,'catalog audit required') WHERE NOT EXISTS(SELECT 1 FROM catalog_context);
  ${checks.join('\n  ')}
  INSERT INTO catalog_history(actor,request_id,entity,item,label,action,previous,following,source,archive,risk)
  SELECT actor,request_id,'${table}',${key},${label ? `${row}."${label}"` : key},
    CASE WHEN operation='restore' THEN 'restore' ${action}
      WHEN operation='approve' THEN 'approve' ELSE '${add?'create':remove?'delete':'edit'}' END,
    ${add?'NULL':json('OLD')},${remove?'NULL':json('NEW')},source,${edit && columns.includes('icon_url') ? "CASE WHEN OLD.icon_url=icon THEN archive END" : 'NULL'},${edit ? risk : 0}
  FROM catalog_context;
END;`);
    }
  }
  return statements.join('\n');
}
if (process.argv[1]?.endsWith('catalog-migration.ts')) console.log(catalogMigration());
