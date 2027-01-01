import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAdmin } from '@/hooks/useAdmin';
import { http } from '@/services/api/http';
import { readScreens, screenUrl } from '@/utils/appScreenshots';

type Entry = { revision:number; editor:string; actor:string; label:string; action:string; entity:string; risk:number; recorded:string; source:number|null; request_id:string };
type Snapshot = Record<string,string|number|null>;
type Preview = { archive:string|null; before:Snapshot|null; after:Snapshot|null; current:Snapshot|null; keys:string[]; head:number; entity:string; membership:boolean };
const box = 'min-w-0 rounded-lg border border-[var(--divider)] bg-[var(--bg-surface)] p-3';
const friendly = (key:string)=>key.replace(/^metadata\./,'').replace(/_/g,' ').replace(/^./,s=>s.toUpperCase());

function Value({field,value}:{field:string;value:Snapshot[string]|undefined}) {
  if (value==null || value==='') return <span>Empty</span>;
  const raw=String(value);
  let display=raw;
  let screens;
  if (/^[{[]/.test(raw)) {
    try {
      const parsed=JSON.parse(raw);
      display=JSON.stringify(parsed,null,2);
      if(field==='metadata.screenshots') screens=readScreens(parsed);
      if(field==='metadata') screens=readScreens(parsed.screenshots);
    } catch { /* Plain text */ }
  }
  return <>
    {/^(icon_url|og_image_url|thumbnail_url|preview_image)$/.test(field) && /^https:\/\/cdn\.miyomi\.app\//.test(raw) &&
      <img className="h-16 max-w-full object-contain" referrerPolicy="no-referrer" alt="Saved image" src={raw}/>}
    {screens?.map(s=><img key={s.id} alt={s.alt||'Screenshot'} className="inline-block h-24" src={screenUrl(s.id,true)}/>)}
    <div className="whitespace-pre-wrap max-h-48 overflow-auto [overflow-wrap:anywhere]">{display}</div>
  </>;
}

function Change({entry,done}:{entry:Entry;done:()=>void}) {
  const {isSuperAdmin}=useAdmin();
  const [data,setData]=useState<Preview>();
  const [selected,setSelected]=useState<string[]>([]);
  const [message,setMessage]=useState('');
  const [saving,setSaving]=useState(false);
  const path='/admin/history/'+entry.revision;
  useEffect(()=>{
    let live=true;
    http.get<Preview>(path,{preserveKeys:true}).then(d=>{if(live)setData(d)})
      .catch(()=>{if(live)setMessage('Couldn’t load this change.')});
    return ()=>{live=false};
  },[path]);
  if (!data) return <p role="status">{message||'Loading changes…'}</p>;
  const {before,after,current,keys,head,entity,membership}=data;
  const recreate=!current && !!before && head===entry.revision && entity!=='contributors';
  const canRestore=isSuperAdmin && before && (recreate || (current && !membership &&
    (current.status!=='deleted'||head===entry.revision)));
  async function restore() {
    setSaving(true);
    try {
      await http.post(path+'/restore',{head,keys:selected});
      done();
    } catch(e) { setMessage(e instanceof Error ? e.message : 'Couldn’t restore this version.'); }
    finally { setSaving(false); }
  }
  return <div className="py-3 text-sm">
    {isSuperAdmin && membership && current && !before && head===entry.revision &&
      <label className="block py-3"><input type="checkbox" checked={!!selected.length}
        onChange={e=>setSelected(e.target.checked?['remove_membership']:[])} /> Undo this group membership</label>}
    {canRestore && <p>Choose what to restore from before this change. Other fields stay as they are.</p>}
    {recreate && canRestore && <label className="block py-3"><input type="checkbox" checked={!!selected.length}
      onChange={e=>setSelected(e.target.checked?keys:[])} /> Recover the whole record</label>}
    {!keys.length && <p>No content fields changed.</p>}
    {keys.map(k=><section key={k} className="border-t border-[var(--divider)] py-2">
      <label className="flex min-h-11 items-center gap-2 font-semibold">
        {canRestore && current && before[k]!==current[k] && !(k==='status' && before.status==='deleted') &&
          <input type="checkbox" className="size-5" checked={selected.includes(k)} disabled={saving}
            onChange={e=>setSelected(e.target.checked?[...selected,k]:selected.filter(v=>v!==k))}/>}
        {friendly(k)}
      </label>
      <div className="grid gap-2 md:grid-cols-3">
        {([['Before',before],['After',after],['Now',current]] as const).map(([title,row])=>
          <div key={title} className={box}>
            <strong className="block mb-2">{title}{title==='Before'&&selected.includes(k)?' → Restore':''}</strong>
            {k==='icon_url' && title==='Before' && before?.icon_url &&
              (data.archive?<><b>Archived copy</b><Value field={k} value={data.archive}/></>:<p>Original URL only</p>)}
            {row?<Value field={k} value={row[k]}/>:'No record'}
          </div>)}
      </div>
      {current && current[k]!==after?.[k] && <p className="mt-2 font-medium">Changed again since this revision. Restoring replaces the current value.</p>}
    </section>)}
    {!!selected.length && <div className={box}>
      <b>Restore preview</b>
      {selected.map(k=><div key={k} className="my-2"><strong>{friendly(k)}</strong>{k!=='remove_membership' && <Value field={k} value={k==='icon_url' && data.archive || before?.[k]}/>}</div>)}
      <button className={box} disabled={saving} onClick={restore}>{saving?'Restoring…':'Confirm restore'}</button>
    </div>}
    <p role="status">{message}</p>
  </div>;
}

export function AdminHistoryPage(){
  const {isAdmin}=useAdmin();
  const [params,setParams]=useSearchParams();
  const [rows,setRows]=useState<Entry[]>([]);
  const [open,setOpen]=useState<number>();
  const [reload,setReload]=useState(0);
  const [status,setStatus]=useState('');
  const [receipt,setReceipt]=useState('');
  const offset=Number(params.get('offset'))||0;
  useEffect(()=>{
    if(!isAdmin)return;
    let active=true;
    setOpen(undefined);setRows([]);setStatus('Loading history…');
    http.get<Entry[]>('/admin/history?'+params.toString(),{preserveKeys:true}).then(items=>{
      if(active){setRows(items);setStatus(items.length?'':'No matching changes.')}
    }).catch(()=>{if(active)setStatus('History unavailable. Try again.');});
    return ()=>{active=false};
  },[params,reload,isAdmin]);
  if(!isAdmin)return <p>Admin access required.</p>;
  const page=(offset:number)=>setParams({...Object.fromEntries(params),offset:String(offset)});
  return <main className="min-w-0 space-y-4 text-[var(--text-primary)]">
    <h1 className="font-bold text-2xl">Change History</h1>
    <form key={params.toString()} className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5" onSubmit={e=>{
      e.preventDefault();setParams(new URLSearchParams(Array.from(new FormData(e.currentTarget),([k,v])=>[k,String(v)] as [string,string])));
    }}>
      {['search','actor','date'].map((k,i)=><label key={k}>{['Listing or ID','Editor','Date (UTC)'][i]}
        <input className={box+' block w-full'} type={i===2?'date':'search'} name={k} defaultValue={params.get(k)||''}/></label>)}
      <label>Action<select className={box+' block w-full'} name="action" defaultValue={params.get('action')||''}>
        <option value="">All actions</option>{['edit','approve','delete','restore','create'].map(k=><option key={k} value={k}>{friendly(k)}</option>)}
      </select></label>
      <button className={box+' self-end font-semibold'}>Search history</button>
    </form>
    <button className="underline min-h-11" onClick={()=>setParams({})}>Clear filters</button>
    <div role="status">{receipt} {status}</div>
    {rows.map(row=><article key={row.revision} className={box+' [overflow-wrap:anywhere]'}>
      <button className="w-full text-left py-1" aria-expanded={open===row.revision} onClick={()=>setOpen(open===row.revision?undefined:row.revision)}>
        <span className="text-xs">{friendly(row.entity)} · #{row.revision} · {new Date(row.recorded).toLocaleString()}</span>
        <strong className="block my-1">{row.label} · {friendly(row.action)} {row.source?'from #'+row.source:''}</strong>
        {row.editor} {row.risk?' · Link changed':''} · <span className="underline">{open===row.revision?'Close':'Review'}</span>
      </button>
      {open===row.revision && <>
        <button className="underline min-h-11" onClick={()=>setParams({request:row.request_id})}>All changes in this save</button>
        <Change entry={row} done={()=>{setReceipt('Restored and recorded as a new revision.');setReload(v=>v+1)}}/>
      </>}
    </article>)}
    <div className="flex gap-3">
      {offset>0 && <button className={box} onClick={()=>page(Math.max(0,offset-40))}>Newer</button>}
      {rows.length===40 && <button className={box} onClick={()=>page(offset+40)}>Older</button>}
    </div>
  </main>;
}
