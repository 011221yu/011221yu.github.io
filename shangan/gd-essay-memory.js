/* One private memory pack, using the existing planner, IndexedDB and account sync. */
(function(root){
 'use strict';
 const KEY='gd-essay-memory-v1',VERSION='gd-memory-20261123',START='2026-11-23';
 const categories=[['essay','范文','提纲＋重点段',35,1],['ending','高分结尾','一段完整收束',10,1],['format','公文格式','一种用途与结构',12,1],['norm','规范表达','材料口语转准确表达',18,6],['hot','热点词实战','短材料概括与迁移',22,6],['accum','日积月累','能用上的完整句',15,3]];
 const selectionRows=categories.slice(3).map(([id,label,detail],i)=>({id,label,detail,minutes:[6,6,4][i],quota:[4,3,2][i]}));
 const isSelectionCard=c=>selectionRows.some(r=>r.id===c.category)&&!c.incomplete;
 const fullEdition=p=>typeof p?.edition==='string'&&/^selection-\d{8}$/.test(p.edition);
 const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&!isNaN(Date.parse(d+'T00:00:00Z'));
 const addDays=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
 function validate(p){
  const fail=()=>{throw Error('资料包不完整或格式不支持，原有资料保留')};
  if(p?.format!==KEY||p.version!==1||!Array.isArray(p.cards)||p.cards.length<6||p.cards.length>3000||!Array.isArray(p.sources)||p.sources.length<16||p.sources.length>24)fail();
  if(p.edition!==undefined&&(typeof p.edition!=='string'||p.edition.length>40))fail();
  const sourceIds=new Set(),ids=new Set(),counts={};
  for(const s of p.sources){if(!/^gdessay-\d{2}$/.test(s.id)||sourceIds.has(s.id)||typeof s.name!=='string'||s.name.length>180||!Number.isInteger(s.pages)||s.pages<1||s.pages>500||!/^[a-f0-9]{64}$/.test(s.sha256))fail();sourceIds.add(s.id)}
  for(const c of p.cards){if(!/^(essay|ending|format|norm|hot|accum)-\d{3,4}$/.test(c.id)||ids.has(c.id)||!categories.some(x=>x[0]===c.category)||!c.id.startsWith(c.category+'-')||!['title','prompt','answer','use','boundary','kind'].every(k=>typeof c[k]==='string'&&c[k].length<12000)||!c.title.trim()||!c.answer.trim()||!Array.isArray(c.points)||c.points.length>12||!c.points.every(x=>typeof x==='string'&&x.length<2000)||!Array.isArray(c.refs)||!c.refs.length||c.refs.length>10||typeof c.core!=='boolean')fail();for(const r of c.refs){const s=p.sources.find(x=>x.id===r.source);if(!s||!Number.isInteger(r.page)||r.page<1||r.page>s.pages||typeof r.locator!=='string'||r.locator.length>300)fail()}ids.add(c.id);counts[c.category]=(counts[c.category]||0)+1}
  if(categories.some(([id])=>!counts[id]))fail();
  const nationalIds=new Set();if(p.nationalMemory!==undefined){if(!Array.isArray(p.nationalMemory)||p.nationalMemory.length!==30)fail();for(const m of p.nationalMemory){if(!/^enf-\d{2}$/.test(m.articleId)||Number(m.articleId.slice(4))<1||Number(m.articleId.slice(4))>30||nationalIds.has(m.articleId)||!['title','paragraph','use','boundary','kind'].every(k=>typeof m[k]==='string'&&m[k].length<2000)||!m.paragraph.trim()||!Array.isArray(m.keywords)||m.keywords.length<3||m.keywords.length>6||!m.keywords.every(x=>typeof x==='string'&&x.length<100)||typeof m.gdEligible!=='boolean')fail();nationalIds.add(m.articleId)}}
  for(const c of p.cards)if(c.nationalId&&!nationalIds.has(c.nationalId))fail();
  if(!p.texts||typeof p.texts!=='object'||Array.isArray(p.texts)||!p.images||typeof p.images!=='object'||Array.isArray(p.images))fail();
  for(const s of p.sources){const ps=p.texts[s.id];if(!Array.isArray(ps)||ps.length!==s.pages)fail();for(const [i,v] of ps.entries())if(v.page!==i+1||typeof v.text!=='string'||v.text.length>60000)fail()}
  for(const [k,v] of Object.entries(p.images))if(!/^gdessay-\d{2}:\d+$/.test(k)||!sourceIds.has(k.split(':')[0])||!/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(v)||v.length>1800000)fail();
  return p;
 }
 function checkEdition(previous,next){
  if(fullEdition(previous)&&(!fullEdition(next)||next.edition<previous.edition))throw Error('这份资料包较旧，本机全量版已保留');
  return next;
 }
 function allocation(minutes){
  const total=Math.max(0,Math.min(150,Math.floor(Number(minutes)||0))),review=Math.min(20,Math.floor(total*.16)),fresh=total-review,sum=112;
  const rows=categories.map(([id,label,detail,weight,max])=>({id,label,detail,minutes:Math.floor(fresh*weight/sum),quota:0,max}));
  let spare=fresh-rows.reduce((n,r)=>n+r.minutes,0);for(const r of rows)if(spare-->0)r.minutes++;
  for(const r of rows)r.quota=r.minutes<1?0:r.id==='essay'?1:Math.min(r.max,Math.max(1,Math.floor(r.minutes/({norm:2,hot:3,accum:4}[r.id]||r.minutes))));
  return {total,review,rows};
 }
 function adapt(plan,exam='2026-12-06'){
  if(plan.date<START||plan.date>=exam)return plan;
  const prior=plan.tasks.filter(x=>x.module==='申论'),isExam=plan.date==='2026-11-29'||plan.tasks.some(t=>t.kind==='paper');
  if(isExam)return {...plan,gdMemoryVersion:VERSION};
  const minutes=Math.min(Math.round((plan.used||plan.available||0)*.3),plan.essayBudget??prior.reduce((n,t)=>n+t.minutes,0)),budget=allocation(minutes).total;
  const tasks=plan.tasks.filter(x=>x.module!=='申论');if(budget)tasks.push({id:`gd:${plan.date}:essay-memory`,date:plan.date,kind:'essay-memory',module:'申论',source:'工作台',title:'广东申论二｜今日六项记忆',minutes:budget,details:'范文、结尾、格式、规范表达、热点实战、日积月累；先回忆，再核对。'});
  const used=tasks.reduce((n,t)=>n+t.minutes,0);
  return {...plan,tasks,used,remaining:Math.max(0,plan.available-used),essayBudget:budget,gdMemoryVersion:VERSION,gdMemoryOriginalTasks:plan.gdMemoryOriginalTasks||prior,stage:'行测冲刺＋广东申论二记忆',timeline:root.ShanganFoundation?.timeline(tasks,plan.studyWindows||[])||plan.timeline};
 }
 function daily({date,exam='2026-12-06',minutes,cards=[],progress={},days={},saved}){
  const a=allocation(minutes),active=date>=START&&date<exam&&a.total>0&&date!=='2026-11-29',reviewOnly=date>=addDays(exam,-2),known=new Set(cards.map(x=>x.id));
  if(!active)return {...a,newIds:[],reviewIds:[],mode:'rest'};
  const prev=saved&&saved.version===VERSION;
  const due=cards.filter(c=>progress[c.id]?.learnedAt<date&&progress[c.id]?.nextReview&&progress[c.id].nextReview<=date).sort((x,y)=>progress[x.id].nextReview.localeCompare(progress[y.id].nextReview));
  const reviewCost=c=>c.category==='essay'?5:['format','ending'].includes(c.category)?2:1;
  const select=(list,limit)=>{const out=[];let cost=0;for(const c of list){if(cost+reviewCost(c)>limit)continue;out.push(c.id);cost+=reviewCost(c)}return out};
  if(prev&&saved.minutes===a.total)return {...a,mode:saved.mode,newIds:saved.newIds.filter(id=>known.has(id)),reviewIds:saved.reviewIds.filter(id=>known.has(id))};
  const reviewIds=select(due,reviewOnly?a.total:a.review),carried=[...new Set(Object.keys(days).filter(d=>d<date).sort().flatMap(d=>days[d].newIds||[]))],newIds=[];
  if(!reviewOnly)for(const r of a.rows){const already=(prev?saved.newIds:[]).filter(id=>known.has(id)&&cards.find(c=>c.id===id).category===r.id&&progress[id]?.lastStudy===date);const frozen=(prev?saved.newIds:[]).filter(id=>known.has(id)&&cards.find(c=>c.id===id).category===r.id&&!progress[id]?.learnedAt);const pool=cards.filter(c=>c.category===r.id&&!progress[c.id]?.learnedAt&&!frozen.includes(c.id)).sort((x,y)=>{const a=carried.indexOf(x.id),b=carried.indexOf(y.id);return (a<0?9999:a)-(b<0?9999:b)||Number(y.core)-Number(x.core)||(x.order??999)-(y.order??999)});newIds.push(...already,...[...frozen,...pool.map(c=>c.id)].slice(0,Math.max(0,r.quota-already.length)))}
  if(reviewOnly&&!reviewIds.length)reviewIds.push(...select(cards.filter(c=>progress[c.id]?.learnedAt),a.total));
  return {...a,mode:reviewOnly?'review':'new',newIds,reviewIds};
 }
 function selectionDay({date,cards,progress,days,saved,edition}){
  const pool=cards.filter(isSelectionCard),byId=new Map(pool.map(c=>[c.id,c]));
  const plan={total:20,review:4,rows:selectionRows,mode:'selection',version:edition||'selection-preview'};
  if(saved?.version===plan.version&&saved.mode===plan.mode)return {...plan,newIds:saved.newIds.filter(id=>byId.has(id)),reviewIds:saved.reviewIds.filter(id=>byId.has(id))};
  const carry=new Set(Object.keys(days).filter(d=>d<date&&days[d].mode==='selection').sort().flatMap(d=>days[d].newIds));
  const newIds=selectionRows.flatMap(row=>{
   const done=(saved?.newIds||[]).filter(id=>byId.get(id)?.category===row.id&&progress[id]?.lastStudy===date);
   const unused=pool.filter(c=>c.category===row.id&&!progress[c.id]?.learnedAt);
   unused.sort((a,b)=>Number(!!b.sourceEntry)-Number(!!a.sourceEntry)||Number(carry.has(b.id))-Number(carry.has(a.id))||(a.order??0)-(b.order??0));
   return [...done,...unused.slice(0,Math.max(0,row.quota-done.length)).map(c=>c.id)];
  });
  const reviewIds=pool.filter(c=>progress[c.id]?.lastStudy<date&&progress[c.id]?.nextReview<=date).sort((a,b)=>progress[a.id].nextReview.localeCompare(progress[b.id].nextReview)).slice(0,plan.review).map(c=>c.id);
  return {...plan,newIds,reviewIds};
 }
 root.GdEssayMemory={KEY,VERSION,START,categories,validate,checkEdition,allocation,adapt,daily,selectionDay,addDays};
 if(typeof document==='undefined')return;
 let pack=null,view='today',category='essay',selected='',revealed=false,queue=[],cursor=0,legacy=false,message='',libraryPage=0,search='';
 const oldRender=essayRender,oldBuild=GongkaoPlanner.buildDay,oldEnsure=ensureDayPlan,oldToday=renderToday,oldTask=taskHTML;
 const exam=()=>state.examTargets.find(t=>t.id==='guangdong')?.date||'2026-12-06';
 const selection=()=>date()>='2026-12-08';
 const record=()=>{const r=essayRecord();return r.gdMemory||(r.gdMemory={version:1,progress:{},days:{},notes:{}})};
 const byId=id=>pack?.cards.find(c=>c.id===id),date=()=>dateKey(today0);
 root.GdEssayMemory.nationalMemory=()=>pack?.nationalMemory||[];
 root.GdEssayMemory.managePack=()=>{legacy=false;view='manage';selected='';openPage('essay')};
 root.GdEssayMemory.openNational=function(id,mode='memory'){legacy=false;view='national';selected='';if(id)root.EssaySprintArchive?.select(id,mode);else root.EssaySprintArchive?.reset();openPage('essay')};
 root.GdEssayMemory.useNational=function(id){const c=pack?.cards.find(c=>c.nationalId===id),p=today(),d=record().days[date()];if(!c||p.mode!=='new'||!d)return false;const at=d.newIds.findIndex(k=>byId(k)?.category==='essay');if(at<0||complete(d.newIds[at]))return false;d.newIds[at]=c.id;persist();legacy=false;view='card';queue=[c.id];cursor=0;selected=c.id;revealed=false;openPage('essay');renderToday();return true};
 const complete=id=>record().progress[id]?.lastStudy===date();
 function today(){
  const r=record(),d=date(),t=ensureDayPlan().tasks.find(x=>x.kind==='essay-memory'),saved=r.days[d];
  const input={date:d,cards:pack?.cards||[],progress:r.progress,days:r.days,saved};
  const p=selection()?selectionDay({...input,edition:pack?.edition}):daily({...input,exam:exam(),minutes:t?.minutes||0});
  const version=p.version||VERSION;
  if(pack&&p.mode!=='rest'&&(saved?.version!==version||saved.minutes!==p.total||saved.mode!==p.mode)){
   r.days[d]={version,minutes:p.total,newIds:p.newIds,reviewIds:p.reviewIds,mode:p.mode};
   persist();
  }
  if(pack&&t){
   const ids=[...new Set([...p.newIds,...p.reviewIds])],done=!!ids.length&&ids.every(complete);
   if(!!state.done[t.id]!==done){state.done[t.id]=done;persist()}
  }
  return p;
 }
 GongkaoPlanner.buildDay=args=>adapt(oldBuild(args),exam());
 ensureDayPlan=function(d=today0,force=false){const k=dateKey(d);if(k>=START&&k<exam()&&state.planner.days[k]?.gdMemoryVersion!==VERSION)force=true;return oldEnsure(d,force)};
 taskHTML=function(t){const row=ensureDayPlan().tasks.find(x=>x.id===t.id);return row?.kind==='essay-memory'?`<div class="task gm-home-task"><div class="task-main"><b>${esc(row.title)}</b><p>${row.minutes}分钟 · ${state.done[row.id]?'今日已学习，可回看':'范文、结尾、格式与表达'}</p><button class="btn primary" data-gm-home>开始今日申论记忆</button></div></div>`:oldTask(t)};
 renderToday=function(){const p=pack?today():null;oldToday();$('#essayTodayStart')?.closest('article')?.remove();if(selection()){
  const ids=[...new Set([...(p?.newIds||[]),...(p?.reviewIds||[])])];
  $('#today').insertAdjacentHTML('beforeend',`<article class="card"><h2>选调申论每日积累</h2><p>${pack?`${ids.filter(complete).length}/${ids.length} 已学习 · 约20分钟`:'规范表达、热点词实战、日积月累'}</p><button class="btn primary" data-gm-home>打开今日积累</button></article>`);
 }$$('[data-gm-home]').forEach(b=>b.onclick=essayOpen);for(const n of $$('#today .essay-muted'))if(n.textContent.includes('基础'))n.remove();const h=$('#today .hero p');if(h&&ensureDayPlan().tasks.some(t=>t.kind==='essay-memory'))h.textContent='先完成行测，再做广东申论二记忆。申论控制在净学习时间的三成内，按今日可用时长缩放。'};
 titles.essay=['广东申论二','每日记忆 · 先理解，再回忆，最后学会用'];
 essayOpen=function(){legacy=false;view='today';selected='';openPage('essay')};essayNav.onclick=essayOpen;
 const status=()=>message?`<p role="status" class="gm-status">${esc(message)}</p>`:'';
 function header(){const p=today();return `<article class="card gm-header" data-study-header="1"><h2>${selection()?'选调申论每日积累':'广东申论二'}</h2><p>${selection()?'每日约20分钟 · 规范表达、热点词实战、日积月累':p.total?'先行测，后申论 · 今日'+p.total+'分钟':'今天可自主回看'}</p><nav class="gm-tabs" aria-label="申论记忆导航">${[['today','今日记忆'],['library','全部记忆'],['formats','公文格式'],['manage','资料管理'],['national','国考30篇']].map(([id,label])=>`<button class="btn ${view===id?'primary':''}" data-gm-tab="${id}" aria-current="${view===id?'page':'false'}">${label}</button>`).join('')}</nav>${status()}</article>`}
 function sourceManage(){
  const coverage=pack?.selectionCoverage;
  const counts=Object.fromEntries(selectionRows.map(({id})=>[id,pack?.cards.filter(c=>c.category===id&&c.sourceEntry&&!c.incomplete).length]));
  return `<article class="card"><h2>申论记忆私人包</h2>
   <p>${coverage?`规范表达 ${counts.norm}张 · 热点词实战 ${counts.hot}条 · 日积月累 ${counts.accum}条`:pack?`${pack.cards.length}张记忆卡 · ${pack.sources.length}份资料已载入`:'选择申论记忆私人包，导入后就能开始。'}</p>
   <div class="gm-actions"><label class="btn primary">${pack?'更新资料包':'导入申论记忆包'}<input data-gm-file type="file" accept=".json,.gz,application/json,application/gzip" hidden></label><button class="btn" data-gm-cloud>去私人同步</button>${pack?'<button class="btn" data-gm-upload>上传这份记忆包</button>':''}</div>
   <p role="status" id="gmImportStatus"></p>
   <details><summary>资料范围与原册缺页</summary>
   ${coverage?'<p>热点词原册缺第255、261–269、271–279、281–289和308条。第401条在末页截断，可在全部记忆回看已有片段。</p>':''}
   <p>旧笔记、复习进度和国考范文随原有入口继续使用。</p><button class="btn" data-gm-legacy>旧资料与练笔记录</button></details></article>`;
 }
 function overview(){
  const p=today(),ids=[...new Set([...p.newIds,...p.reviewIds])],done=ids.filter(complete).length;
  const isDaily=p.mode==='selection'||p.mode==='new';
  const heading=p.mode==='selection'?'今天的积累':p.mode==='review'?'考前两天 · 回忆与复盘':'每日六项记忆';
  return `<article class="card gm-daily"><div class="gm-heading"><h2>${heading}</h2><span>${date()} · ${done}/${ids.length} 已学习</span></div>
   ${p.mode==='rest'?'<p>今天可自主回看。</p>':''}
   ${p.mode==='selection'&&!fullEdition(pack)?'<p>当前是旧精选包。<button class="btn" data-gm-tab="manage">更新资料包</button></p>':''}
   ${p.reviewIds.length?`<button class="gm-row gm-review" data-gm-review><span><strong>复习到期内容</strong><span>${p.reviewIds.length}条 · ${p.mode==='review'?p.total:p.review}分钟以内</span></span><span aria-hidden="true">›</span></button>`:''}
   ${p.rows.map(r=>{
    const list=p.newIds.filter(id=>byId(id)?.category===r.id),n=list.filter(complete).length;
    const number=String(categories.findIndex(x=>x[0]===r.id)+1).padStart(2,'0');
    const progress=isDaily&&list.length?`${list.length}条 · ${r.minutes}分钟 · ${n}/${list.length} 已学习`:'自主回看';
    return `<button class="gm-row" data-gm-start="${r.id}"><span class="gm-number">${number}</span><span><strong>${r.label}</strong><span>${progress}</span></span><span aria-hidden="true">›</span></button>`;
   }).join('')}
   <details class="gm-plan"><summary>学习方法</summary><p>看材料提示，先自己说一句，再展开核对。今天没学完的内容顺延。</p></details></article>`;
 }
 const PAGE_SIZE=32;
 function libraryCards(cat,query){return pack.cards.filter(c=>c.category===cat&&(!query||[c.title,c.prompt,c.answer,c.kind,...c.points,...c.refs.map(r=>r.locator)].some(s=>s.includes(query))));}
 function libraryRows(cat,query){
  const all=libraryCards(cat,query),pages=Math.max(1,Math.ceil(all.length/PAGE_SIZE));
  libraryPage=Math.min(pages-1,Math.max(0,libraryPage));
  const list=all.slice(libraryPage*PAGE_SIZE,(libraryPage+1)*PAGE_SIZE);
  return `<p role="status">${all.length} 条</p>${list.map(c=>`<button class="gm-row" data-gm-card="${c.id}"><span><strong>${esc(c.title)}</strong><span>${c.incomplete?'原资料仅存片段':c.sourceEntry?esc(c.refs[0].locator):record().progress[c.id]?.lastStudy?'上次学习 '+esc(record().progress[c.id].lastStudy):c.core?'核心记忆':'拓展回看'}</span></span><span aria-hidden="true">›</span></button>`).join('')}
  ${pages>1?`<div class="gm-actions gm-paging"><button class="btn" data-gm-library-step="-1" ${!libraryPage?'disabled':''}>上一页</button><span>${libraryPage+1} / ${pages}</span><button class="btn" data-gm-library-step="1" ${libraryPage+1===pages?'disabled':''}>下一页</button></div>`:''}`;
 }
 function library(formats=false){
  const cat=formats?'format':category;
  return `<article class="card"><h2>${formats?'公文格式':'全部记忆'}</h2>${formats?'':`<label class="gm-select">类别<select id="gmCategory">${categories.map(([id,label])=>`<option value="${id}" ${cat===id?'selected':''}>${label}</option>`).join('')}</select></label><label class="gm-select">搜索<input class="field" id="gmSearch" type="search" value="${esc(search)}" placeholder="词句或原书编号"></label>`}<div id="gmLibraryRows">${libraryRows(cat,formats?'':search)}</div></article>`;
 }
 function cardView(){const c=byId(selected);if(!c)return '<article class="card"><h2>这一组已完成</h2><button class="btn primary" data-gm-tab="today">回今日记忆</button></article>';const r=record(),p=r.progress[c.id];return `<article class="card gm-reader"><div class="gm-heading"><button class="btn" data-gm-back>‹ 返回</button><span>${categories.find(x=>x[0]===c.category)[1]}${queue.length?' · '+(cursor+1)+'/'+queue.length:''}</span></div><h2 tabindex="-1" id="gmCardTitle">${esc(c.sourceEntry&&!revealed?categories.find(x=>x[0]===c.category)[1]:c.title)}</h2><div class="gm-cue">${esc(c.prompt)}</div>${revealed?`<div class="gm-answer">${esc(c.answer)}</div>${c.points.length?`<h3>记忆提纲</h3><ol class="gm-points">${c.points.map(x=>`<li>${esc(x)}</li>`).join('')}</ol>`:''}<details class="gm-use"><summary>怎样用于作答 / 资料出处</summary><p>${esc(c.use)}</p>${c.boundary?`<p>${esc(c.boundary)}</p>`:''}<p>${esc(c.kind)} · ${c.refs.map(x=>esc(pack.sources.find(s=>s.id===x.source).name)+' 第'+x.page+'页'+(x.locator?' · '+esc(x.locator):'')).join('；')}</p>${c.category==='format'?'<p>考试书写按题干身份、对象和要求确定格式，不背机械的字号、版记和空行。</p>':''}${c.refs.map(x=>`<button class="btn" data-gm-source="${x.source}:${x.page}">查看第${x.page}页</button>`).join('')}<div id="gmSource"></div></details><label class="gm-note">我的关键词（可留空）<textarea id="gmNote" rows="2" maxlength="4000">${esc(r.notes[c.id]||'')}</textarea></label><div class="gm-grade"><button class="btn" data-gm-grade="fuzzy">再复习</button><button class="btn primary" data-gm-grade="remembered">记住了</button></div>${p?.lastStudy===date()?`<p class="gm-status">今天已学习 · ${p.lastResult==='remembered'?'本次记住':'已放入下一学习日复习'}</p>`:''}`:'<button class="btn primary gm-reveal" id="gmReveal">展开背诵内容</button>'}<div class="gm-actions gm-paging"><button class="btn" id="gmPrevious" ${cursor<=0?'disabled':''}>上一条</button><button class="btn" id="gmNext" ${cursor>=queue.length-1?'disabled':''}>下一条</button></div></article>`}
 function openCards(ids){queue=ids;cursor=Math.max(0,ids.findIndex(id=>!complete(id)));selected=ids[cursor]||'';view='card';revealed=false;essayRender();$('#gmCardTitle')?.focus();}
 function showSource(key){const [sid,number]=key.split(':'),n=Number(number),entry=pack.texts[sid]?.find(x=>x.page===n),img=pack.images[key],node=$('#gmSource');node.replaceChildren();if(img){const im=document.createElement('img');im.src=img;im.alt=pack.sources.find(s=>s.id===sid).name+'第'+n+'页';node.append(im)}else{const p=document.createElement('p');p.className='gm-source-text';p.textContent=entry?.text||'此页为图片模板，请核对原文件。';node.append(p)}}
 function sourceBrowser(){return `<article class="card"><details><summary>阅读${pack.sources.length}份原资料</summary><label class="gm-select">资料<select id="gmOriginalSource">${pack.sources.map(s=>`<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></label><label class="gm-select">页码<input class="field" id="gmOriginalPage" type="number" min="1" max="87" value="1"></label><div class="gm-actions"><button class="btn primary" id="gmOriginalRead">查看原页</button><button class="btn" id="gmOriginalPrev">上一页</button><button class="btn" id="gmOriginalNext">下一页</button></div><p id="gmOriginalLabel" role="status"></p><div id="gmSource"></div></details></article>`}
 function archiveMarkup(){const r=essayRecord(),rows=[];for(const [key,items]of [['段落练笔',r.readingDays],['原题作答',r.practice],['国考笔记',r.nationalSprint?.notes],['旧笔记',r.memos]])for(const [id,v]of Object.entries(items||{})){const text=typeof v==='string'?v:[v?.draft,v?.rewrite,v?.note].filter(x=>typeof x==='string'&&x.trim()).join('\n\n');if(text)rows.push({title:key+' · '+id,text})}return `<article class="card"><details><summary>旧练笔与国考笔记 · ${rows.length}项</summary>${rows.map(x=>`<details><summary>${esc(x.title)}</summary><p class="gm-source-text">${esc(x.text)}</p></details>`).join('')||'<p>本机还没有旧练笔文字，原记录键和资料包均保留。</p>'}</details></article>`}
 function render(){if(essaySection.classList.contains('active')){$('#pageTitle').textContent=view==='national'?'国考申论':selection()?'选调申论每日积累':'广东申论二';$('#pageSub').textContent=view==='national'?'行政执法类 · 范文阅读与记忆':'每日记忆 · 先理解，再回忆，最后学会用'}if(view==='national'&&root.EssaySprintArchive)return root.EssaySprintArchive.render();if(legacy){oldRender();const b=document.createElement('button');b.className='btn';b.textContent='‹ 返回省考记忆';b.onclick=()=>{legacy=false;view='today';essayRender()};essaySection.prepend(b);return}essaySection.classList.add('gm-workbench');essaySection.innerHTML=header()+(!pack?sourceManage()+archiveMarkup():view==='card'?cardView():view==='library'?library():view==='formats'?library(true):view==='manage'?sourceManage()+sourceBrowser()+archiveMarkup():overview());bind();}
 essayRender=render;
 function move(n){if(cursor+n<0||cursor+n>=queue.length)return;cursor+=n;selected=queue[cursor];revealed=false;essayRender();$('#gmCardTitle')?.focus()}
 function bind(){
  $$('[data-gm-tab]').forEach(b=>b.onclick=()=>{view=b.dataset.gmTab;selected='';message='';if(view==='national')root.EssaySprintArchive?.reset();essayRender()});
  $$('[data-gm-start]').forEach(b=>b.onclick=()=>{const cat=b.dataset.gmStart,p=today(),ids=p.newIds.filter(id=>byId(id)?.category===cat);if(ids.length)openCards(ids);else{category=cat;libraryPage=0;search='';view=cat==='format'?'formats':'library';essayRender()}});
  $('[data-gm-review]')?.addEventListener('click',()=>openCards(today().reviewIds));
  const rows=$('#gmLibraryRows');
  rows?.addEventListener('click',e=>{
   const next=e.target.closest('[data-gm-library-step]'),button=e.target.closest('[data-gm-card]');
   if(next){libraryPage+=Number(next.dataset.gmLibraryStep);rows.innerHTML=libraryRows(category,search);rows.scrollIntoView({block:'start'});}
   if(button){
    const c=byId(button.dataset.gmCard);
    queue=libraryCards(c.category,view==='formats'?'':search).map(x=>x.id);
    cursor=queue.indexOf(c.id);selected=c.id;view='card';revealed=false;essayRender();
   }
  });
  $('#gmCategory')?.addEventListener('change',e=>{category=e.target.value;libraryPage=0;search='';essayRender()});
  $('#gmSearch')?.addEventListener('input',e=>{search=e.target.value.trim();libraryPage=0;rows.innerHTML=libraryRows(category,search)});
  $('#gmReveal')?.addEventListener('click',()=>{revealed=true;essayRender()});
  $('[data-gm-back]')?.addEventListener('click',()=>{view='today';selected='';essayRender()});
  $('#gmPrevious')?.addEventListener('click',()=>move(-1));$('#gmNext')?.addEventListener('click',()=>move(1));
  $('#gmNote')?.addEventListener('input',e=>{record().notes[selected]=e.target.value;persist()});
  $$('[data-gm-source]').forEach(b=>b.onclick=()=>{const c=byId(selected);if(c?.nationalId)root.GdEssayMemory.openNational(c.nationalId,'original');else showSource(b.dataset.gmSource)});
  if($('#gmOriginalRead')){const show=(delta=0)=>{const sid=$('#gmOriginalSource').value,s=pack.sources.find(s=>s.id===sid),n=Math.min(s.pages,Math.max(1,(Number($('#gmOriginalPage').value)||1)+delta));$('#gmOriginalPage').value=n;$('#gmOriginalPage').max=s.pages;$('#gmOriginalPrev').disabled=n===1;$('#gmOriginalNext').disabled=n===s.pages;$('#gmOriginalLabel').textContent=s.name+' · '+n+'/'+s.pages+(pack.images[sid+':'+n]?' · 原页图':' · 识别文本');showSource(sid+':'+n)};$('#gmOriginalRead').onclick=()=>show();$('#gmOriginalPrev').onclick=()=>show(-1);$('#gmOriginalNext').onclick=()=>show(1);$('#gmOriginalSource').onchange=()=>{$('#gmOriginalPage').value=1;show()}}
  $$('[data-gm-grade]').forEach(b=>b.onclick=()=>{const r=record();r.progress[selected]=GongkaoIdioms.grade(r.progress[selected],b.dataset.gmGrade,date());const nationalId=byId(selected)?.nationalId;if(nationalId)root.EssaySprintArchive?.gradeMemory(nationalId,b.dataset.gmGrade);const p=today(),ids=[...new Set([...p.newIds,...p.reviewIds])],t=ensureDayPlan().tasks.find(t=>t.kind==='essay-memory');if(t&&ids.length&&ids.every(complete))state.done[t.id]=true;persist();renderToday();message=b.dataset.gmGrade==='fuzzy'?'已加入下一学习日复习':'已保存本次回忆结果';if(cursor<queue.length-1)move(1);else{view='today';essayRender()}});
  $('[data-gm-file]')?.addEventListener('change',async e=>{const file=e.target.files[0];if(!file)return;const status=$('#gmImportStatus');e.target.disabled=true;try{if(cloudBusy)throw Error('请等私人同步完成再导入');if(file.size>64*1024*1024)throw Error('资料包超过64MB，请选择本次提供的私人包');status.textContent='正在检查并保存…';let raw=file;if(file.name.endsWith('.gz')){const reader=file.stream().pipeThrough(new DecompressionStream('gzip')).getReader(),chunks=[];let size=0;try{while(true){const x=await reader.read();if(x.done)break;size+=x.value.byteLength;if(size>90*1024*1024)throw Error('解压后资料过大');chunks.push(x.value)}}finally{await reader.cancel().catch(()=>{})}raw=new Blob(chunks)}const next=validate(JSON.parse(await raw.text())),previous=await GongkaoLocalMaterials.readPackage(KEY);checkEdition(previous,next);if(previous&&previous.edition!==next.edition)await cloudLocal('put','package-backup:'+KEY,previous);await GongkaoLocalMaterials.writePackage(KEY,next);pack=next;message='记忆包已保存本机，可开始今日学习';view='today';if(typeof cloudLoadFiles==='function')cloudLoadFiles().catch(()=>{});essayRender();renderToday()}catch(error){status.textContent='导入未完成：'+error.message;e.target.disabled=false;e.target.value=''}});
  $$('[data-gm-cloud]').forEach(b=>b.onclick=()=>{openPage('cloud');cloudRender()});
  $('[data-gm-upload]')?.addEventListener('click',async()=>{openPage('cloud');try{await cloudUpload(KEY)}catch(e){cloudStatus(e.message)}});
  $('[data-gm-legacy]')?.addEventListener('click',()=>{legacy=true;essayView='library';essayRender()});
 }
 cloudNames[KEY]='申论记忆包（选调与广东）';
 cloudNames['essay-sprint-v1']='国考执法范文（旧资料）';
 root.validateEssaySprintPack=async function(p){const hash='d7bf7a02bc34b6596c75ea05eb743b0b56cf54d419e24fcdda4fbfc0c48d0c8a';if(p?.format!=='essay-sprint-pdf-v1'||!(p.pdf instanceof Blob)||p.pdf.size>40*1024*1024||p.sha256!==hash||await cloudDigest(p.pdf)!==hash)throw Error('旧国考PDF完整性校验未通过，原资料保留');return p};
 document.addEventListener('shangan:daychange',()=>{if(selection()&&view==='card'){view='today';selected='';if(essaySection.classList.contains('active'))essayRender()}});
 GongkaoLocalMaterials.readPackage(KEY).then(p=>{if(p){pack=validate(p);if(selection())renderToday()}if(essaySection.classList.contains('active'))essayRender()}).catch(e=>{message='记忆包未载入：'+e.message;if(essaySection.classList.contains('active'))essayRender()});
 renderAll();
})(globalThis);
