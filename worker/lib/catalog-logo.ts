import type { Context } from 'hono';
import type { AppEnv } from './http.ts';

const origins = new Set(['https://raw.githubusercontent.com','https://avatars.githubusercontent.com',
  'https://user-images.githubusercontent.com','https://play-lh.googleusercontent.com','https://i.ibb.co',
  'https://i.imgur.com','https://cdn.miyomi.app']);
const limit = 1024 * 1024;

// Copy previously public raster logos only. No redirects, credentials or active content.
export async function copyLogo(icon:string, bucket:R2Bucket) {
  const url = new URL(icon);
  if (url.username || url.password || url.hash || !origins.has(url.origin) ||
      url.pathname.startsWith('/catalog/archive/')) return;
  const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(3500)});
  if (!response.ok || !response.body || Number(response.headers.get('Content-Length'))>limit) {
    await response.body?.cancel();
    return;
  }
  const reader=response.body.getReader();
  const bytes=new Uint8Array(limit);
  let offset=0;
  for (;;) {
    const {done,value}=await reader.read();
    if (done) break;
    if(offset+value.byteLength>limit){await reader.cancel();return;}
    bytes.set(value,offset); offset+=value.length;
  }
  const magic=(...prefix:number[])=>prefix.every((n,i)=>n===bytes[i]);
  const ext=magic(137,80,78,71,13,10,26,10)?'png':magic(255,216,255)?'jpeg':
    magic(82,73,70,70)&&String.fromCharCode(...bytes.slice(8,12))==='WEBP'?'webp':null;
  if (!ext || offset<24 || response.headers.get('content-type')?.split(';')[0]!=='image/'+ext) return;
  const key='catalog/archive/'+crypto.randomUUID()+'.'+ext;
  const object=await bucket.put(key,bytes.slice(0,offset),{
    onlyIf:{etagDoesNotMatch:'*'},
    httpMetadata:{contentType:'image/'+ext,cacheControl:'public,max-age=31536000,immutable'},
  });
  if(object)return 'https://cdn.miyomi.app/'+key;
}

export async function retainLogo(c:Context<AppEnv>, row:unknown, next?:unknown) {
  const {iconUrl:icon,status}=row as {iconUrl?:string;status?:string};
  if(!icon || icon===next || status!=='approved' || !c.env.MIYOMI_MEDIA)return;
  try {
    const archive=await copyLogo(icon,c.env.MIYOMI_MEDIA);
    if(archive)c.set('catalogLogo',{icon,archive});
  } catch {
    // Unavailable external sources must not block removal. Show URL-only in review.
    console.warn('[history] Could not preserve external logo bytes');
  }
}
