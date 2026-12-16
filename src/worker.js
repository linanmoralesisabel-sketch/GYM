// SETS. · Cloudflare Worker
// Sirve la app (carpeta public/), guarda tus entrenos cifrados en KV detrás de un código de acceso,
// guarda aparte las fotos y vídeos de los ejercicios (también cifrados) y manda el recordatorio de entrenar.

const DATA_KEYS = new Set(['gym']);
const SESSION_DAYS = 14;          // la sesión dura 14 días: no te pide el código entre serie y serie
const COOKIE = 'gym_s';
const MAX_MEDIA = 24 * 1024 * 1024; // KV admite hasta 25 MiB por valor
const DEFAULT_TZ_MIN = 240;       // Dubái (UTC+4) si la app aún no ha dicho su zona horaria

// app anterior (Supabase): solo para traer tus datos
const OLD_SUPABASE_URL = 'https://mhvmsfumaoqxemsypgus.supabase.co';
const OLD_SUPABASE_KEY = 'sb_publishable_6PR7QAGyCD8kNgBZQVej8Q_FQtRyf-1';
const OLD_SYNC_ID = 'isabel-rutina-gym';

const enc = new TextEncoder(), dec = new TextDecoder();

/* ---------- utilidades ---------- */
function toB64(u8){ let s=''; for(let i=0;i<u8.length;i+=0x8000) s+=String.fromCharCode.apply(null,u8.subarray(i,i+0x8000)); return btoa(s); }
function fromB64(s){ const b=atob(s), u=new Uint8Array(b.length); for(let i=0;i<b.length;i++) u[i]=b.charCodeAt(i); return u; }
const b64url = u8 => toB64(u8).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const json = (data, status=200, headers={}) => new Response(JSON.stringify(data), {status, headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...headers}});
const text = (body, status=200) => new Response(body, {status, headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}});
function safeEq(a,b){ if(a.length!==b.length) return false; let r=0; for(let i=0;i<a.length;i++) r|=a.charCodeAt(i)^b.charCodeAt(i); return r===0; }
function cookieOf(req,name){ const m=(req.headers.get('Cookie')||'').match(new RegExp('(?:^|;\\s*)'+name+'=([^;]+)')); return m?m[1]:null; }
const localNow = tzMin => new Date(Date.now()+tzMin*60e3); // usar los métodos getUTC* sobre esto
const ymd = d => d.toISOString().slice(0,10);

/* ---------- cifrado (AES-GCM 256, clave solo en Cloudflare) ---------- */
let aesKey=null, macKey=null;
async function aes(env){ return aesKey ??= await crypto.subtle.importKey('raw', fromB64(env.DATA_KEY), 'AES-GCM', false, ['encrypt','decrypt']); }
async function hmac(env){ return macKey ??= await crypto.subtle.importKey('raw', enc.encode(env.SESSION_KEY), {name:'HMAC',hash:'SHA-256'}, false, ['sign']); }
async function encryptBytes(env,u8){ const iv=crypto.getRandomValues(new Uint8Array(12)); const ct=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv}, await aes(env), u8)); const out=new Uint8Array(12+ct.length); out.set(iv); out.set(ct,12); return out; }
async function decryptBytes(env,u8){ return new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:u8.subarray(0,12)}, await aes(env), u8.subarray(12))); }
async function encrypt(env,str){ return toB64(await encryptBytes(env, enc.encode(str))); }
async function decrypt(env,s){ return dec.decode(await decryptBytes(env, fromB64(s))); }
async function sign(env,msg){ return b64url(new Uint8Array(await crypto.subtle.sign('HMAC', await hmac(env), enc.encode(msg)))); }
async function getSecret(env,key){ const v=await env.KV.get(key); return v==null?null:decrypt(env,v); }
async function putSecret(env,key,str,opts){ await env.KV.put(key, await encrypt(env,str), opts); }

/* ---------- sesión y código de acceso ---------- */
async function newToken(env){ const exp=Date.now()+SESSION_DAYS*864e5; return `${exp}.${await sign(env,'session:'+exp)}`; }
async function authed(env,req){ const t=cookieOf(req,COOKIE); if(!t) return false; const [exp,sig]=t.split('.'); if(!exp||!sig||Number(exp)<Date.now()) return false; return safeEq(sig, await sign(env,'session:'+exp)); }
const sessionCookie = (token,maxAge) => `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
async function lockState(env){ const raw=await env.KV.get('auth:lock'); return raw?JSON.parse(raw):{fails:0,until:0}; }
async function login(env,req){
  if(!env.ACCESS_CODE) return json({error:'Falta configurar el código de acceso (secreto ACCESS_CODE).'},500);
  const lock=await lockState(env);
  if(lock.until>Date.now()) return json({error:'locked', until:lock.until},429);
  let code=''; try{ code=String((await req.json()).code||'').replace(/\s+/g,''); }catch(e){}
  const real=String(env.ACCESS_CODE).replace(/\s+/g,'');
  const ok = safeEq(await sign(env,'code:'+code), await sign(env,'code:'+real));
  if(!ok){
    const fails=lock.fails+1;
    // 5 fallos: 15 min de bloqueo; cada fallo extra lo duplica (máximo 24 h)
    const until = fails>=5 ? Date.now()+Math.min(24*3600e3, 15*60e3*2**(fails-5)) : 0;
    await env.KV.put('auth:lock', JSON.stringify({fails,until}), {expirationTtl:7*86400});
    return json({error:'wrong', left:Math.max(0,5-fails), until},401);
  }
  await env.KV.delete('auth:lock');
  return json({ok:true},200,{'Set-Cookie':sessionCookie(await newToken(env), SESSION_DAYS*86400)});
}

/* ---------- datos (un único documento con ejercicios, entrenos y rutinas) ---------- */
async function getData(env,key){ const v=await getSecret(env,'d:'+key); return v==null?text('',404):text(v); }
async function putData(env,key,req){
  const body=await req.text();
  try{ JSON.parse(body); }catch(e){ return json({error:'JSON no válido'},400); }
  if(body.length>20*1024*1024) return json({error:'Demasiado grande'},413);
  // copia de seguridad diaria del valor anterior (se guarda 30 días)
  const prev=await env.KV.get('d:'+key), bk=`bak:${key}:${ymd(new Date())}`;
  if(prev && !(await env.KV.get(bk))) await env.KV.put(bk, prev, {expirationTtl:30*86400});
  await putSecret(env,'d:'+key,body);
  return json({ok:true, at:Date.now()});
}

/* ---------- fotos y vídeos (binario cifrado, un valor por archivo) ---------- */
const MEDIA_ID = /^[A-Za-z0-9_-]{6,64}$/;
async function getMedia(env,id){
  const {value,metadata}=await env.KV.getWithMetadata('m:'+id,{type:'arrayBuffer'});
  if(!value) return json({error:'No existe'},404);
  const body=await decryptBytes(env,new Uint8Array(value));
  // los ids nunca se reutilizan: el navegador puede guardarlo para siempre
  return new Response(body,{headers:{'Content-Type':(metadata&&metadata.type)||'application/octet-stream','Cache-Control':'private, max-age=31536000, immutable'}});
}
async function putMedia(env,id,req){
  const type=(req.headers.get('Content-Type')||'').split(';')[0].trim();
  if(!/^(image|video)\/[a-z0-9.+-]+$/i.test(type)) return json({error:'Solo fotos o vídeos'},415);
  const buf=new Uint8Array(await req.arrayBuffer());
  if(!buf.length) return json({error:'Archivo vacío'},400);
  if(buf.length>MAX_MEDIA) return json({error:'El archivo pesa demasiado (máx. 24 MB)'},413);
  await env.KV.put('m:'+id, await encryptBytes(env,buf), {metadata:{type, size:buf.length, at:Date.now()}});
  return json({ok:true,id});
}
async function deleteMedia(env,id){
  // no se borra al momento: caduca en 30 días, igual que las copias de seguridad de los datos
  const {value,metadata}=await env.KV.getWithMetadata('m:'+id,{type:'arrayBuffer'});
  if(value) await env.KV.put('m:'+id, value, {metadata:{...(metadata||{}), deletedAt:Date.now()}, expirationTtl:30*86400});
  return json({ok:true});
}

/* ---------- recordatorio de entrenar ---------- */
function trainedOn(data, day){ const s=(data.sessions||{})[day]; return Array.isArray(s) && s.some(x=>x && x.finished); }
function weekCount(data, now){
  // lunes de esta semana (hora local) hasta hoy
  const dow=(now.getUTCDay()+6)%7; let n=0;
  for(let i=0;i<=dow;i++){ const d=new Date(now.getTime()-i*864e5); if(trainedOn(data, ymd(d))) n++; }
  return n;
}
async function buildReminders(env){
  let data=null; try{ data=JSON.parse(await getSecret(env,'d:gym')||'null'); }catch(e){}
  if(!data || !data.settings) return [];
  const r=data.settings.reminder||{};
  if(!r.on) return [];
  const tz=Number.isFinite(data.settings.tzOffsetMin)?data.settings.tzOffsetMin:DEFAULT_TZ_MIN;
  const now=localNow(tz), today=ymd(now);
  const hour=Number.isFinite(r.hour)?r.hour:18;
  const days=Array.isArray(r.days)&&r.days.length?r.days:[1,2,3,4,5];
  if(now.getUTCHours()!==hour || !days.includes(now.getUTCDay())) return [];
  if(trainedOn(data,today)) return [];
  if(await env.KV.get('rem:'+today)) return [];
  await env.KV.put('rem:'+today,'1',{expirationTtl:3*86400});
  const goal=Number(data.settings.weeklyGoal)||3, done=weekCount(data,now);
  const planned=((data.sessions||{})[today]||[]).filter(s=>s&&!s.finished).length;
  const body = planned ? 'Ya tienes el entreno de hoy preparado. ¡A por ello!'
    : done>=goal ? `Ya llevas ${done} de ${goal} esta semana. Uno más y te superas.`
    : `Llevas ${done} de ${goal} entrenos esta semana.`;
  return [{title:'Hoy toca entrenar 💪', body, tag:'rem-'+today, url:'/#hoy'}];
}

/* ---------- web push (VAPID, sin contenido: el móvil pide el texto con su sesión) ---------- */
async function vapidHeader(env, endpoint, subject){
  const aud=new URL(endpoint).origin;
  const h=b64url(enc.encode(JSON.stringify({typ:'JWT',alg:'ES256'})));
  const p=b64url(enc.encode(JSON.stringify({aud, exp:Math.floor(Date.now()/1000)+12*3600, sub:subject})));
  const jwk=JSON.parse(env.VAPID_PRIVATE_JWK); delete jwk.key_ops; delete jwk.ext;
  const key=await crypto.subtle.importKey('jwk', jwk, {name:'ECDSA',namedCurve:'P-256'}, false, ['sign']);
  const sig=new Uint8Array(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'}, key, enc.encode(`${h}.${p}`)));
  return `vapid t=${h}.${p}.${b64url(sig)}, k=${env.VAPID_PUBLIC}`;
}
async function getSubs(env){ try{ return JSON.parse(await getSecret(env,'push:subs')||'[]'); }catch(e){ return []; } }
async function sendAll(env, items){
  if(!items.length) return {sent:0};
  await putSecret(env,'push:pending', JSON.stringify({items, at:Date.now()}), {expirationTtl:3*86400});
  const subs=await getSubs(env), keep=[], subject=(await env.KV.get('meta:origin'))||'https://gym.workers.dev';
  let sent=0;
  for(const s of subs){
    try{
      const r=await fetch(s.endpoint,{method:'POST',headers:{Authorization:await vapidHeader(env,s.endpoint,subject),TTL:'86400',Urgency:'high','Content-Length':'0'}});
      if(r.status===404||r.status===410) continue; // suscripción caducada
      if(r.ok) sent++;
      keep.push(s);
    }catch(e){ keep.push(s); }
  }
  if(keep.length!==subs.length) await putSecret(env,'push:subs',JSON.stringify(keep));
  return {sent, devices:keep.length};
}

/* ---------- router ---------- */
async function api(req, env, url){
  const p=url.pathname, method=req.method;
  if(p==='/api/login' && method==='POST') return login(env,req);
  if(p==='/api/logout' && method==='POST') return json({ok:true},200,{'Set-Cookie':sessionCookie('',0)});
  const ok=await authed(env,req);
  if(p==='/api/session'){ if(ok) return json({ok:true}); const l=await lockState(env); return json({error:'auth', until:l.until>Date.now()?l.until:0},401); }
  if(!ok) return json({error:'auth'},401);

  const m=p.match(/^\/api\/kv\/([A-Za-z]+)$/);
  if(m){ if(!DATA_KEYS.has(m[1])) return json({error:'Clave no permitida'},400); if(method==='GET') return getData(env,m[1]); if(method==='PUT') return putData(env,m[1],req); }

  const mm=p.match(/^\/api\/media\/([^/]+)$/);
  if(mm){
    if(!MEDIA_ID.test(mm[1])) return json({error:'Id no válido'},400);
    if(method==='GET') return getMedia(env,mm[1]);
    if(method==='PUT') return putMedia(env,mm[1],req);
    if(method==='DELETE') return deleteMedia(env,mm[1]);
  }

  // trae los datos de la app anterior (Supabase) desde el servidor: así no depende del navegador
  if(p==='/api/old-import' && method==='GET'){
    const u=`${OLD_SUPABASE_URL}/rest/v1/sets_app_data?id=eq.${encodeURIComponent(OLD_SYNC_ID)}&select=data`;
    let r;
    try{ r=await fetch(u,{headers:{apikey:OLD_SUPABASE_KEY, Accept:'application/json'}}); }
    catch(e){ return json({error:'No se pudo conectar con Supabase ('+e.message+'). Si llevas tiempo sin abrir la app anterior, Supabase pausa el proyecto: entra en supabase.com y pulsa "Restore project".'},502); }
    const body=await r.text();
    if(!r.ok) return json({error:`Supabase respondió ${r.status}: ${body.slice(0,200)}`},502);
    return new Response(body,{headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});
  }
  if(p==='/api/push/key') return json({key:env.VAPID_PUBLIC||null});
  if(p==='/api/push/subscribe' && method==='POST'){
    const {subscription}=await req.json(); if(!subscription||!subscription.endpoint) return json({error:'Suscripción no válida'},400);
    const subs=(await getSubs(env)).filter(s=>s.endpoint!==subscription.endpoint); subs.push({endpoint:subscription.endpoint, at:Date.now()});
    await putSecret(env,'push:subs',JSON.stringify(subs)); await env.KV.put('meta:origin', url.origin);
    return json({ok:true, devices:subs.length});
  }
  if(p==='/api/push/unsubscribe' && method==='POST'){ const {endpoint}=await req.json(); const subs=(await getSubs(env)).filter(s=>s.endpoint!==endpoint); await putSecret(env,'push:subs',JSON.stringify(subs)); return json({ok:true}); }
  if(p==='/api/push/test' && method==='POST') return json(await sendAll(env,[{title:'SETS.',body:'¡Los avisos funcionan! Te recordaré cuándo toca entrenar.',tag:'test',url:'/'}]));
  if(p==='/api/push/pending'){ try{ return json(JSON.parse(await getSecret(env,'push:pending')||'{"items":[]}')); }catch(e){ return json({items:[]}); } }
  return json({error:'No encontrado'},404);
}

export default {
  async fetch(req, env){
    const url=new URL(req.url);
    if(url.pathname.startsWith('/api/')){
      try{ return await api(req, env, url); }catch(e){ console.error(e); return json({error:'Error del servidor'},500); }
    }
    const res=await env.ASSETS.fetch(req);
    const h=new Headers(res.headers);
    h.set('X-Content-Type-Options','nosniff'); h.set('Referrer-Policy','same-origin'); h.set('X-Frame-Options','DENY');
    if(url.pathname==='/sw.js'||url.pathname==='/'||url.pathname.endsWith('.html')) h.set('Cache-Control','no-cache');
    return new Response(res.body,{status:res.status,headers:h});
  },
  async scheduled(event, env, ctx){
    ctx.waitUntil((async()=>{ await sendAll(env, await buildReminders(env)); })());
  }
};
