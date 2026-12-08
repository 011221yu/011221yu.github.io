const PREFIX='shangan-github-';
const CACHE=PREFIX+'v34-selection-memory';
const SHELL=['institution-engine.js','institution-ui.js','institution.css','gd-essay-memory.js','gd-essay-memory.css','vendor/wasm/openjpeg.wasm','vendor/wasm/openjpeg_nowasm_fallback.js','vendor/wasm/LICENSE_OPENJPEG','vendor/wasm/LICENSE_PDFJS_OPENJPEG','essay-sprint-data.js','essay-sprint.js','essay-sprint.css','mobile-runtime.js','foundation-week.js','practice-engine.js','study-layout.css','study-layout.js','essay-core.js','essay-writing.js','essay-applied.js','essay-curriculum.js','essay-catalog.js','essay-engine.js','essay-ui.js','cloud-migrate.js','vendor/cloudbase.min.js','cloud-config.js','sync-engine.js','cloud-sync.js','./','index.html','data-store.js','planner-engine.js','job-engine.js','question-recognizer.js','pdf-importer.js','gd-sprint.js','reading-cards.js','gd-study-ui.js','idiom-engine.js','idiom-ui.js','national-curriculum.js','national-engine.js','national-ui.js','vendor/pdf.min.mjs','vendor/pdf.worker.min.mjs','local-materials.js','migration-help.js','manifest.webmanifest','icon.svg'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(SHELL.map(path=>new Request(new URL(path,self.location.href),{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith(PREFIX)&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim())));
async function appDocument(response){
 // Default-domain prefetches can cache Content-Disposition: attachment. Only our own app HTML is a document.
 if(!response||!response.ok||!/^attachment(?:\s*;|$)/i.test(response.headers.get('Content-Disposition')||'')||!/^text\/html\b/i.test(response.headers.get('Content-Type')||''))return response;
 const html=await response.clone().text();
 if(!html.includes('<title>上岸工作台</title>')||!html.includes('<script src="mobile-runtime.js"></script>'))return response;
 const headers=new Headers(response.headers);headers.delete('Content-Disposition');headers.delete('Content-Length');headers.delete('Content-Encoding');headers.set('Content-Type','text/html; charset=utf-8');
 return new Response(html,{status:response.status,statusText:response.statusText,headers});
}
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url);if(event.request.method!=='GET'||url.origin!==location.origin||!url.href.startsWith(self.registration.scope))return;
 const canonical=SHELL.map(path=>new URL(path,self.location.href).href).find(path=>new URL(path).pathname===url.pathname),navigation=event.request.mode==='navigate';
 // The update button's connectivity check must see the real response, not an offline fallback.
 if(!navigation&&event.request.cache==='no-store')return;
 if(!canonical&&!navigation)return;
 event.respondWith((async()=>{
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);
  try{let response=await fetch(event.request,{cache:navigation?'no-store':'no-cache',signal:controller.signal});if(navigation)response=await appDocument(response);if(response.ok){const cached=response.clone();event.waitUntil(caches.open(CACHE).then(c=>c.put(canonical||new URL('index.html',self.location.href).href,cached)))}return response}
  catch(e){let hit=await caches.match(canonical||event.request,{ignoreSearch:true})||(navigation?await caches.match(new URL('index.html',self.location.href).href):null);if(navigation)hit=await appDocument(hit);return hit||new Response('当前离线，此内容尚未缓存。请联网后点刷新。',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}})}
  finally{clearTimeout(timer)}
 })());
});
