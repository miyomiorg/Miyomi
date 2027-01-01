import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { http } from '@/services/api/http';

type Alert = { actor:string; editor:string; edits:number; removals:number; links:number };
export function HistoryAlerts() {
  const [items,setItems]=useState<Alert[]|null>([]);
  useEffect(()=>{
    let live=true;
    http.get<Alert[]>('/admin/history/alerts').then(rows=>{if(live)setItems(rows)})
      .catch(()=>{if(live)setItems(null)});
    return ()=>{live=false};
  },[]);
  if (!items) return <p role="status">Couldn’t check recent catalog activity.</p>;
  if (!items.length) return null;
  return <section className="mb-5 rounded-xl border border-amber-500/50 p-4">
    <h2 className="font-semibold">Review recent changes · Last 15 minutes</h2>
    {items.map(row=><Link key={row.actor} className="block py-2 underline break-words"
      to={'/admin/history?actor='+encodeURIComponent(row.actor)}>
      {row.editor} · {row.edits} saves · {row.removals} deletions · {row.links} link changes
    </Link>)}
  </section>;
}
