'use strict';
const $=q=>document.querySelector(q), $$=q=>[...document.querySelectorAll(q)];
const paths={
 calendar:'M3 5h18v16H3zM3 10h18M8 3v4m8-4v4M8 14h2m4 0h2m-8 3h2',
 shelves:'M3 6 12 2 21 6 12 10Z M3 11 12 15 21 11 M3 16 12 20 21 16',
 home:'M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-8H9v8H4a1 1 0 0 1-1-1Z',
 library:'M3 3v18M8 3v18M13 4l3-1 5 17-3 1Z',
 heart:'M20 5a5.4 5.4 0 0 0-8 1 5.4 5.4 0 0 0-8-1C-2 11 7 18 12 21 17 18 26 11 20 5Z',
 history:'M3 5v5h5M3 10a9 9 0 1 1 1 7M12 7v5l4 2',
 watch:'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM10 9l5 3-5 3Z',
 seen:'M21 12a9 9 0 1 1-9-9 9 9 0 0 1 9 9M8 12l3 3 5-6',
 circle:'M21 12a9 9 0 1 1-9-9 9 9 0 0 1 9 9',
 settings:'M10 2h4l.7 2.5 2 .9L19 4.2l2.8 3.6-1.8 2 .2 2.3 2 1.5-1.4 4.2-2.7-.2-1.7 1.4-.3 2.5-4.5.6-1.1-2.3-2-.6-2.2 1.1-3.2-3.2 1-2.4-.7-2-2-1.2.9-4.3 2.6-.2 1.4-1.6L6 3.9ZM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0',
 scan:'M3 10a9 9 0 0 1 15-5l3 3m0-6v6h-6M21 14a9 9 0 0 1-15 5l-3-3m0 6v-6h6',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0M15 15l6 6',
 play:'M6 4v16l14-8Z',back:'M20 12H4M11 5l-7 7 7 7',right:'M9 5l7 7-7 7',left:'M15 5l-7 7 7 7',
 check:'M5 12l5 5L20 6',star:'M12 2l3 6.5 7 1-5 5 1 7-6-3.4-6 3.4 1-7-5-5 7-1Z',
 folder:'M3 5h7l2 3h9v12H3ZM12 12v5m-2.5-2.5h5',
 info:'M21 12a9 9 0 1 1-9-9 9 9 0 0 1 9 9M12 11v5M12 7.5v.2'
};
function el(tag,cls='',...kids){
 const n=document.createElement(tag);n.className=cls;
 n.append(...kids.filter(x=>x!=null));return n;
}
function icon(name,fill=false){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 svg.setAttribute('viewBox','0 0 24 24');
 svg.innerHTML='<path stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75" fill="'+(fill?'currentColor':'none')+'" d="'+paths[name]+'"/>';
 return svg;
}
function btn(cls,label,fn,...kids){
 const b=el('button',cls,...kids);b.title=label;b.setAttribute('aria-label',label);b.onclick=fn;return b;
}
const pill=(label,fn,primary=false,symbol)=>btn('pill '+(primary?'primary':'secondary'),label,fn,symbol?icon(symbol,symbol==='play'):null,label);
const view=$('#view'),input=$('input'),names={shelves:'系列合集',shelf:'合集详情',matching:'匹配中心',home:'首页',library:'媒体库',heart:'我的收藏',watch:'待看',seen:'已看完',history:'播放记录',settings:'设置',series:'番剧详情',search:'搜索结果'};
let db,all=[],episodes=[],page='home',slide=0,filter='全部',sort='默认排序',selected=-1,timer,loading=false,stamp='',lastPage='';
const watched=s=>s.eps.filter(e=>e.watched).length;
const latest=s=>Math.max(...s.eps.map(e=>e.added));
const size=n=>n>1073741824?(n/1073741824).toFixed(1)+' GB':Math.round(n/1048576)+' MB';
const pad=n=>String(n).padStart(2,'0');
const seasonNo=(s,n)=>s.seasons?.[n]?.seasonHint||n;
const seasonText=(s,n)=>'第 '+seasonNo(s,n)+' 季';
const label=e=>!e.season?e.name:e.ep?'第 '+pad(e.ep)+' 集':e.name;
const stampTime=n=>new Date(n*1000).toLocaleString('zh-CN',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
const route=r=>{input.value='';if(location.hash==='#'+r){render();scrollTo(0,0)}else location.hash=r};
function toast(s){clearTimeout(timer);$('#toast').textContent=s;timer=setTimeout(()=>$('#toast').textContent='',3300)}
function confirmBox(title,body,yes){
 const d=$('dialog');d.querySelector('h2').textContent=title;d.querySelector('p').textContent=body;
 d.querySelector('.secondary').onclick=()=>d.close();d.querySelector('.primary').onclick=()=>{d.close();yes()};d.showModal();
}
async function update(force=false){
 if(!force&&db&&(performance.now()-scrollAt<450||$('dialog[open]')||$('details[open]')))return;
 const r=await fetch('/library',{headers:!force&&db?{'X-LLK':db.token,'X-Version':db.rev}:{}});if(!r.ok)throw Error();
 const data=await r.json(),state=data.rev;if(!state)return;
 if(!force&&db&&(performance.now()-scrollAt<450||$('details[open]')||document.activeElement?.classList.contains('centerFilter')||stamp===state||$('dialog[open]')))return;
 const keepY=window.scrollY;db=data;stamp=state;all=db.shows;for(const s of all){s.extras=s.eps.filter(e=>!e.season);if(s.eps.some(e=>e.season))s.eps=s.eps.filter(e=>e.season);else s.extras=[]}episodes=all.flatMap(s=>s.eps.map(e=>({...e,s})));render();if(keepY)scrollTo(0,keepY);
}
async function doIt(op,id=0,value=false,message=''){
 if(loading)return toast('请等待当前操作完成');
 loading=true;
 if(['scan','folder','player'].includes(op))$('#scan').classList.add('busy');
 try{
  const r=await fetch('/action',{method:'POST',headers:{'X-LLK':db.token,'Content-Type':'application/json'},body:JSON.stringify({op,id,value})});
  if(op==='stop'&&r.ok){document.body.replaceChildren(el('div','note','LLK Media 已退出，可以关闭此窗口。'));return}
  if(r.status===403){await update(true);return toast('服务已重启，请重新操作')}
  const ans=await r.json();if(!r.ok)return toast(ans.error||'操作未完成');
  if(op==='reveal'||op==='openDir')return ans;
  if(op==='analyse')toast(ans.count?'已更新 '+ans.count+' 个合集':'全库分析完成，暂无新增合并');
  if(op==='covers')toast('已补齐 '+ans.count+' 张海报');
  if(!ans.cancel&&message)toast(message);
  await update(true);return ans;
 }catch{toast('无法连接 LLK Media，请重新启动本地程序')}
 finally{loading=false;$('#scan')?.classList.remove('busy')}
}
function play(e){
 if(!e?.ready)return toast('暂时无法播放，请检查文件是否完整');
 doIt('play',e.id,false,'已调用本地播放器 · '+label(e));
}
function image(url,title){const img=el('img');img.decoding='async';img.loading='lazy';img.alt=title;img.src=url.replace('/art/','/thumb/');return img}
function nav(){
 const n=$('nav');n.replaceChildren();
 for(const [key,count] of [['home'],['library',all.length],['shelves',db.shelves.length],['matching',seasonsToReview().filter(r=>!r.m.id).length],['heart',all.filter(s=>s.liked).length],['watch',episodes.filter(e=>!e.watched).length],['seen',episodes.filter(e=>e.watched).length],['history']]){
  if(key==='watch')n.append(el('small','','我的观看'));
  const a=el('a',page===key||page==='shelf'&&key==='shelves'?'on':'',icon(key==='matching'?'search':key),el('span','',names[key]),count!=null?el('em','',count):null);
  a.href='#'+key;a.title=names[key];a.onclick=()=>{input.value='';if(location.hash===a.hash)render()};n.append(a);
 }
 $('#heading').textContent=names[page]||'首页';
 $('#back').hidden=!['series','shelf'].includes(page);
 $('#prefs').className=page==='settings'?'on':'';
 $('#disk').replaceChildren(el('b','','本地媒体库'),all.length+' 部 · '+episodes.length+' 集 · '+size(episodes.reduce((n,e)=>n+e.size,0)+all.flatMap(s=>s.extras).reduce((a,e)=>a+e.size,0)));
}
function section(title,right){return el('div','section',el('h2','',title),right)}
function more(dest){return btn('more','查看全部',()=>route(dest),'查看全部',icon('right'))}
// A premiere belongs to a season, even when several seasons share one directory.
const airNames=['冬季','春季','夏季','秋季'];
const airMonths=['1–3 月','4–6 月','7–9 月','10–12 月'];
const airSort=['首播时间 · 新到旧','首播时间 · 旧到新'];
const airFilters=new Map();
function premiere(m){
 const date=m?.date||'';
 const match=/^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.exec(date);
 if(!match||new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date)return null;
 const year=match[1],index=Math.floor((+match[2]-1)/3);
 return {date,year,q:index+1,season:airNames[index],label:year+' '+airNames[index]}
}
function byPremiere(a,b,direction){
 const x=a.air,y=b.air;
 if(!x||!y)return Number(!x)-Number(!y);
 return (x.date===y.date?0:x.date<y.date?-1:1)*direction
}
function seasonCards(shows){
 return shows.flatMap(s=>Object.entries(s.seasons).map(([key,m])=>{
  const n=+key,eps=s.eps.filter(e=>e.season===n);
  return {...s,title:m.name||s.title,poster:m.poster||s.poster,meta:m,seasons:{[n]:m},eps,focus:n,air:premiere(m)}
 }).filter(x=>x.eps.length))
}
function airControls(state,years,count,flat){
 const bar=el('div','airBar'),year=el('select');
 year.setAttribute('aria-label','首播年份');
 year.add(new Option('全部年份','',false,!state.year));
 for(const y of years)year.add(new Option(y+' 年',y,false,state.year===y));
 year.onchange=()=>{state.year=year.value;render()};
 const tabs=el('div','airTabs');
 tabs.setAttribute('role','group');tabs.setAttribute('aria-label','首播季度');
 ['全年',...airNames].forEach((label,i)=>{
  const b=btn(i===state.q?'chosen':'',label,()=>{state.q=i;render()},label);
  b.setAttribute('aria-pressed',String(i===state.q));
  if(i)b.title=label+' · '+airMonths[i-1];
  tabs.append(b)
 });
 bar.append(el('span','airLabel',icon('calendar'),'首播'),year,tabs);
 if(state.year||state.q)bar.append(btn('airClear','清除首播筛选',()=>{state.year='';state.q=0;render()},'清除'));
 bar.append(el('span','airCount',flat?'按分季显示 · '+count+' 项':count+' 项'));
 return bar
}
function posterLine(s,seasons){
 const air=premiere(s.meta),timed=s.focus!=null&&airSort.includes(sort);
 const when=air?(timed?air.date+' · '+air.season:air.label):(s.focus!=null?'首播未知':'');
 const which=seasons.length===1?seasonText(s,seasons[0]):seasons.length+' 季';
 const line=el('span','sub airLine');
 if(when)line.append(el('span','airWhen',when));
 if(!when||seasons.length>1||seasonNo(s,seasons[0])>1)line.append(el('span','airPart',which));
 line.append(el('span','airLength',s.eps.length+' 集'));
 if(air)line.title='首播 '+air.date+' · '+air.season+' · '+which+' · '+s.eps.length+' 集';
 return line
}

function poster(s){
 const unseen=s.eps.length-watched(s);
 const tag=el('span',unseen?'flag':'flag done',unseen?String(unseen):icon('check'));tag.title=unseen?unseen+' 集待看':'已看完';
 const cover=el('div','poster',s.poster?image(s.poster,s.title):el('div','initial',s.title.slice(0,2)),tag);
 if(s.meta.score&&!db.ratingSync.hide){const badge=el('span','rating',icon('star',true),s.meta.score.toFixed(1));badge.title='Bangumi 评分';cover.append(badge)}
 const best=bestRated(s);
 if(best)cover.append(el('span','mineBadge','我评 '+best.total.toFixed(1)));
 if(unseen&&watched(s)){const l=el('div','line');l.style.width=watched(s)/s.eps.length*100+'%';cover.append(l)}
 const seasons=[...new Set(s.eps.map(e=>e.season))];
 return btn('tile',s.title,()=>route('series/'+s.id+(s.focus!=null?'/'+s.focus:'')),cover,el('span','title',s.title),
  posterLine(s,seasons));
}
function episode(e,s,detail=false){
 const still=btn('still','播放 '+s.title+' '+label(e),()=>play(e));
 const url=e.thumb||s.fanart||s.poster;
 if(url)still.append(image(url,e.name));
 still.append(el('span','playcap',icon('play',true)),el('span','number',e.ready?(e.ep?'S'+pad(seasonNo(s,e.season))+' · E'+pad(e.ep):'本地视频'):'暂不可用'));
 const mark=btn(e.watched?'round gold':'round',e.watched?'撤销已看完':'标为看完',()=>doIt('seen',e.id,!e.watched,e.watched?'已恢复待看':'已标记看完'),icon(e.watched?'seen':'circle'));
 const primary=btn('',e.name,()=>detail?play(e):route('series/'+s.id),el('span','title',detail?label(e):s.title),
  el('span','sub',detail?e.name.split('.').pop().toUpperCase()+' · '+size(e.size):label(e)+(page==='history'?' · '+stampTime(e.played):'')));
 return el('div','episode',still,el('div','epinfo',primary,btn('round reveal','在资源管理器中定位文件',()=>doIt('reveal',e.id),icon('folder')),mark));
}
function hero(s,detail=false){
 const m=detail?s.seasons[selected]:s.meta;
 if(detail)s={...s,eps:s.eps.filter(e=>e.season===selected),poster:m.poster||s.poster};
 const year=premiere(m)?.label||m.date?.slice(0,4)||s.year;
 const next=s.eps.find(e=>e.ready&&!e.watched)||s.eps.find(e=>e.ready);
 const box=el('div','hero'+(s.fanart?'':' fallback'));
 if(s.fanart||s.poster)box.style.setProperty('--art','url("'+(s.fanart||s.poster)+'")');
 if(!s.fanart&&s.poster){const pic=image(s.poster,s.title);pic.className='cover';box.append(pic)}
 const eps=s.eps,meta=el('div','meta');
 const season=[...new Set(eps.map(e=>e.season))];
 if(m.score&&!db.ratingSync.hide)meta.append(el('strong','grade',icon('star',true),m.score.toFixed(1),el('small','', 'Bangumi')));
 for(let part of [year,season.length===1?seasonText(s,season[0]):season.length+' 季','本地 '+eps.length+' 集',watched(s)===eps.length?'已看完':(eps.length-watched(s))+' 集待看'].filter(Boolean)){
  if(meta.children.length)meta.append(el('i'));meta.append(el('span','',part))
 }
 if(next)meta.append(el('span','format',next.name.split('.').pop().toUpperCase()));
 const like=btn('square'+(s.liked?' gold':''),s.liked?'取消收藏':'添加收藏',()=>doIt('like',s.id,!s.liked,s.liked?'已取消收藏':'已加入收藏'),icon('heart',!!s.liked));
 const actions=el('div','actions',pill(next?(next.watched?'重新播放':'播放 '+label(next)):'文件不可用',()=>play(next),true,'play'));
 if(!detail)actions.append(pill('查看详情',()=>route('series/'+s.id),false,'info'));
 if(detail&&eps.length)actions.append(pill('在资源管理器中打开',()=>doIt('openDir',eps[0].id),false,'folder'));
 actions.append(like);
 box.append(el('div','eyebrow',icon(detail?'library':'star',!detail),detail?'本地媒体库':'精选番剧'),
  el('h1',(m.name||s.title).length>14?'long':'',m.name||s.title),meta);
 if(m.genres?.length)box.append(el('div','genres',...m.genres.slice(0,4).map(g=>el('span','',g))));
 if(m.summary){
  const desc=btn('summary','查看完整简介',()=>intro(s,m),m.summary.replace(/\s+/g,' '));box.append(desc);
 }
 box.append(actions);
 return box;
}
function home(){
 if(!all.length){view.append(el('div','note',el('h2','','添加第一个媒体目录'),el('p','','选择包含番剧的文件夹，视频保留在原位置。'),pill('选择文件夹',()=>doIt('folder'),true,'folder')));return}
 const picks=[...all].sort((a,b)=>Number(!!b.fanart)-Number(!!a.fanart)||a.id-b.id).slice(0,8);
 slide=(slide+picks.length)%picks.length;
 const box=hero(picks[slide]);view.append(box);
 if(picks.length>1){
  const jump=i=>{slide=(i+picks.length)%picks.length;render()};
  const dots=el('div','dots',...picks.map((s,i)=>btn(slide===i?'active':'',s.title,()=>jump(i))));
  box.append(el('div','arrows',dots,btn('round','上一部',()=>jump(slide-1),icon('left')),btn('round','下一部',()=>jump(slide+1),icon('right'))))
 }
 const recent=[...all].sort((a,b)=>latest(b)-latest(a));
 view.append(section('最近添加',more('library')),el('div','wall home',...recent.slice(0,7).map(poster)));
 const played=episodes.filter(e=>e.played).sort((a,b)=>b.played-a.played);
 const pending=episodes.filter(e=>!e.watched&&e.ready);
 if(played.length)view.append(section('最近播放',more('history')),el('div','rail strip',...played.slice(0,8).map(e=>episode(e,e.s))));
 if(pending.length)view.append(section('待看剧集',more('watch')),el('div','rail strip',...pending.slice(0,12).map(e=>episode(e,e.s))));
}
function detail(s){
 if(!s)return view.append(el('div','note','未找到此番剧'));
 const seasons=[...new Set(s.eps.map(e=>e.season))];
 if(selected===-1&&location.hash.split('/')[2])selected=Number(location.hash.split('/')[2]);
 if(!seasons.includes(selected))selected=seasons.includes(1)?1:seasons[0];
 const group=s.eps.filter(e=>e.season===selected),done=group.every(e=>e.watched);
 view.append(hero(s,true),shelfTools(s,selected),profile(s,s.seasons[selected]),ratingBoard(s,s.seasons[selected]));
 const buttons=el('div','filters',...seasons.map(n=>btn(n===selected?'active':'',seasonText(s,n),()=>{selected=n;render()},seasonText(s,n))));
 const action=done?'本季恢复待看':'本季标为看完';
 buttons.append(el('div','gap'),btn('',action,()=>confirmBox(action,'将更新'+seasonText(s,selected)+'的 '+group.length+' 条本地观看标记。',()=>doIt('season',s.id,{season:selected,seen:!done})),action));
 buttons.style.marginTop='24px';view.append(buttons,el('div','rail',...group.map(e=>episode(e,s,true))));
 if(s.extras.length){
  const more=el('details','extras',el('summary','','特典与附加内容 · '+s.extras.length+' 个文件'));
  more.ontoggle=()=>{if(more.open&&!more.querySelector('.rail'))more.append(el('div','rail',...s.extras.map(e=>episode(e,s,true))))};
  view.append(more)
 }
}
let stopGrid=null,scrollAt=0,grouped=localStorage.getItem('llkGroup')!=='0';
window.addEventListener('scroll',()=>{scrollAt=performance.now()},{passive:true});
function grid(cls,data,draw){
 if(data.length<55)return el('div',cls,...data.map(x=>draw(x)));
 const root=el('div',cls+' windowGrid'),pool=new Map();
 let raf=0,cols=0,w=0,step=0,gap=0,first=-1,last=-1;
 const redraw=()=>{
  raf=0;if(!root.isConnected)return;
  const rect=root.getBoundingClientRect(),width=rect.width;
  if(!width)return;
  const wall=cls==='wall',small=innerWidth<=650,big=innerWidth>=1700;
  const spacing=small?(wall?9:10):16,min=wall?(big?185:158):(big?265:214);
  const count=small?(wall?3:2):Math.max(1,Math.floor((width+spacing)/(min+spacing)));
  if(w!==width||cols!==count){
   w=width;cols=count;gap=spacing;
   const cw=(w-gap*(cols-1))/cols;
   step=Math.ceil(cw*(wall?1.5:9/16)+(wall?53:52))+(small?16:21);
   root.style.height=(Math.ceil(data.length/cols)*step)+'px';
   root.style.setProperty('--cols',cols);root.style.setProperty('--spacing',gap+'px');
   for(const node of pool.values())node.remove();pool.clear();first=last=-1;
  }
  const start=Math.max(0,Math.floor(-rect.top/step)-3),end=Math.min(Math.ceil(data.length/cols),Math.ceil((innerHeight-rect.top)/step)+3);
  if(start===first&&end===last)return;
  first=start;last=end;
  for(const [i,row] of pool)if((i<start||i>=end)&&!row.contains(document.activeElement)){row.remove();pool.delete(i)}
  for(let i=start;i<end;i++){
   if(pool.has(i))continue;
   const row=el('div','windowRow',...data.slice(i*cols,(i+1)*cols).map(x=>draw(x)));
   row.style.top=(step*i)+'px';pool.set(i,row);
   root.insertBefore(row,pool.get(i+1)||[...pool].filter(([j])=>j>i).sort((a,b)=>a[0]-b[0])[0]?.[1]||null)
  }
 };
 const queue=()=>{if(!raf)raf=requestAnimationFrame(redraw)};
 const resize=new ResizeObserver(queue);resize.observe(root);
 window.addEventListener('scroll',queue,{passive:true});window.addEventListener('resize',queue);
 stopGrid=()=>{resize.disconnect();cancelAnimationFrame(raf);window.removeEventListener('scroll',queue);window.removeEventListener('resize',queue)};
 root.paint=redraw;queue();return root
}
function members(g){
 return g.items.map(([id,n,kind])=>{
  const s=all.find(x=>x.id===id),m=s?.seasons[n];if(!m)return null;
  return {s,n,kind,m,title:m.name||s.title,art:m.poster||s.poster,eps:s.eps.filter(e=>e.season===n)}
 }).filter(Boolean)
}
function shelfCover(g){
 const items=members(g),cover=el('div','poster stack');
 const images=items.filter(x=>x.art).slice(0,3);
 if(images.length)images.forEach((x,i)=>{const pic=image(x.art,x.title);pic.style.zIndex=3-i;cover.append(pic)});
 else cover.append(el('div','initial',g.name.slice(0,2)));
 cover.append(el('span','shelfTag',(db.smart.auto[g.id]?'智能合集 · ':'合集 · ')+items.length));
 const start=items.map(x=>premiere(x.m)).filter(Boolean).sort((a,b)=>a.date.localeCompare(b.date))[0];
 return btn('tile',g.name,()=>route('shelf/'+g.id),cover,el('span','title',g.name),el('span','sub',(start?start.label+'起 · ':'')+items.reduce((a,x)=>a+x.eps.length,0)+' 集 · '+[...new Set(items.map(x=>x.kind))].join(' / ')))
}
function smartBar(){
 const a=db.smart;
 const top=el('div','smartTop',el('div','',el('h2','',icon('shelves'),'智能系列',el('small',a.enabled?'active':'',a.enabled?'自动归组中':'已暂停')),
  el('p','',a.total+' 个分季 · Bangumi 关联 '+a.cached+' / '+a.subjects+(a.busy?' · 正在补查':!a.online?' · 仅使用本地资料':a.cached<a.subjects?' · 部分关联尚未获取':''))),
  el('div','shelfTools',pill(a.enabled?'暂停自动归组':'开启自动归组',()=>doIt('autoSeries',0,!a.enabled)),
   pill('重新分析',()=>a.enabled?doIt('analyse'):confirmBox('执行一次自动归组？','这次分析会合并高置信度系列，自动归组仍保持暂停。',()=>doIt('analyse')),false,'scan')));
 const box=el('section','smart',top);
 const links=el('div','smartLinks',el('span','','明确的续集、前传和番外自动归组，保留手动排序。'));
 const autos=db.shelves.filter(g=>a.auto[g.id]);
 if(autos.length)links.append(btn('','查看智能归组',()=>{
  const d=panel('智能归组 · '+autos.length);
  for(const g of autos)d.append(btn('candidate',g.name,()=>{d.close();route('shelf/'+g.id)},el('span','',g.name,el('small','smartSource',a.auto[g.id]))))
 },'查看智能归组 '+autos.length+' ›'));
 if(a.held+a.ignored)links.append(btn('','重置忽略记录',()=>confirmBox('恢复自动识别？','将重新考虑已移出的 '+a.held+' 个分季和已忽略的 '+a.ignored+' 条建议。',()=>doIt('resetSeries')),'重置忽略记录'));
 box.append(links);
 if(a.error)box.append(el('p','smartWarn',a.error));
 for(const id of a.changed)box.append(btn('smartWarn','检查归属',()=>route('shelf/'+id),'成员匹配已变更，请核对「'+db.shelves.find(g=>g.id===id)?.name+'」 ›'));
 if(a.choices.length){
  const review=el('details','smartReview',el('summary','','待确认 · '+a.choices.length+' 条关联建议'));
  for(const c of a.choices){
   const row=el('div','smartTop'),info=el('div','pair'),actions=el('div','shelfTools');
   c.titles.forEach((s,i)=>info.append(btn('',s,()=>route('series/'+c.keys[i].join('/')),s)));
   info.append(el('small','',c.reason));
   if(!c.conflict)actions.append(pill(c.targets.length?'加入合集':'合为系列',()=>doIt('joinSeries',0,c.pair,'已更新合集'),true));
   else for(const i of c.targets)actions.append(pill(db.shelves.find(g=>g.id===i)?.name||'查看合集',()=>route('shelf/'+i)));
   actions.append(pill('忽略',()=>doIt('skipSeries',0,c.pair)));
   row.append(info,actions);review.append(row)
  }
  box.append(review)
 }
 return box
}

function shelvesPage(){
 view.append(smartBar());
 view.append(section('全部合集 · '+db.shelves.length,pill('新建合集',()=>editShelf(),true)));
 view.append(db.shelves.length?grid('wall',db.shelves,shelfCover):el('div','note','新建合集，将各季、剧场版与外传放在一起。'))
}
const shelfSort=new Map();
function shelfDetail(g){
 if(!g)return view.append(el('div','note','找不到该合集'));
 const items=members(g),mode=shelfSort.get(g.id)||'合集顺序';
 const order=el('select');order.setAttribute('aria-label','合集排序');
 for(const label of ['合集顺序',...airSort])order.add(new Option(label,label,false,label===mode));
 order.onchange=()=>{shelfSort.set(g.id,order.value);render()};
 const head=el('section','collectionHead',el('div','eyebrow','系列合集  /  '+items.length+' 项'),el('h1','',g.name),
 el('p','',items.reduce((a,x)=>a+x.eps.length,0)+' 集 · 已看 '+items.reduce((a,x)=>a+watched(x),0)+' 集'),
 el('div','actions',pill('编辑合集',()=>editShelf(g),true),pill('所有合集',()=>route('shelves')),order));
 if(items[0]?.s.fanart)head.style.setProperty('--back','url("'+items[0].s.fanart+'")');
 view.append(head);
 if(db.smart.changed.includes(g.id))view.append(el('p','smartWarn','部分成员更改过匹配，请编辑合集核对归属。'));
 else if(db.smart.auto[g.id])view.append(el('p','smartWhy','智能归组依据  ·  '+db.smart.auto[g.id]));
 const list=el('div','shelfList');
 if(airSort.includes(mode)){
  for(const x of items)x.air=premiere(x.m);
  items.sort((a,b)=>byPremiere(a,b,mode===airSort[0]?-1:1))
 }
 items.forEach(({s,m,n,title,art,eps,kind},i)=>{
  const text=el('div','shelfText',el('small','',String(i+1).padStart(2,'0')+'   /   '+kind+'   ·   '+(premiere(m)?m.date+' · '+premiere(m).season:'首播未知')),
  el('h3','',title),el('p','',watched({eps})+' / '+eps.length+' 集已看'+(m.personal?' · 我评 '+m.personal.total:'')+(m.score&&!db.ratingSync.hide?' · ★ '+m.score.toFixed(1):'')),
  el('small','',s.localTitle));
  const card=btn('shelfItem',title,()=>route('series/'+s.id+'/'+n),art?image(art,title):null,text,el('b','','›'));
  list.append(card)
 });
 view.append(list);if(!items.length)view.append(el('div','note','成员暂不在库中，可通过编辑合集调整。'))
}
function shelfTools(s,n){
 const within=db.shelves.filter(g=>g.items.some(x=>x[0]===s.id&&x[1]===n));
 const row=el('section','shelfTools',...within.map(g=>pill('合集 · '+g.name,()=>route('shelf/'+g.id))));
 row.append(pill('＋ 加入合集',()=>{
  const d=panel('加入合集'),newItem=[s.id,n,'正篇'];
  d.append(el('p','',s.seasons[n].name||s.title),pill('新建合集',()=>{d.close();editShelf(null,newItem)},true));
  for(const g of db.shelves)if(!within.includes(g))d.append(btn('candidate',g.name,()=>{d.close();editShelf(g,newItem)},g.name+' · '+g.items.length+' 项'))
 }));
 return row
}
function editShelf(g=null,add=null){
 const d=panel(g?'编辑合集':'新建合集');d.classList.add('shelfEditor');
 const name=el('input','idInput'),query=el('input','idInput'),chosen=el('section','chosen'),found=el('section','found'),msg=el('p','error');
 name.value=g?.name||'';name.placeholder='合集名称';name.maxLength=64;query.placeholder='搜索番名、原名、目录或编号';
 const items=(g?.items||[]).map(x=>x.slice());if(add)items.push(add);
 const rows=seasonsToReview();
 const key=x=>x[0]+'/'+x[1];
 function results(){
  const q=query.value.trim().toLowerCase();
  found.replaceChildren();
  for(const r of rows){
   if(items.some(x=>key(x)===r.key)||![r.s.title,r.s.localTitle,r.m.name,r.m.original,r.m.id].join(' ').toLowerCase().includes(q))continue;
   const label=(r.m.name||r.s.title)+' · S'+r.n+' · '+(r.m.date?.slice(0,4)||'');
   const art=r.m.poster||r.s.poster;
   found.append(btn('findMember',label,()=>{
    items.push([r.s.id,r.n,/剧场版|^电影/.test(label)?'剧场版':/OVA|OAD/.test(label)?'OVA':'正篇']);paint();
   },art?image(art,label):null,el('span','',label,el('small','',r.s.localTitle)),el('b','','＋')))
  }
  if(!found.childElementCount)found.append(el('p','','没有可添加的分季'))
 }
 function paint(){
  chosen.replaceChildren();
  items.forEach((x,i)=>{
   const r=rows.find(y=>y.key===key(x)),sel=el('select');
   for(const k of ['正篇','剧场版','外传','OVA','特别篇','其他版本','其他'])sel.add(new Option(k,k,false,k===x[2]));
   sel.setAttribute('aria-label','分类');sel.onchange=()=>x[2]=sel.value;
   const move=j=>{if(j>=0&&j<items.length){[items[i],items[j]]=[items[j],items[i]];paint()}};
   const title=r?.m.name||r?.s.title||'离线条目 #'+key(x);
   const li=el('section','chosenItem',el('span','',(i+1)+'. '+title),sel,btn('','上移',()=>move(i-1),'↑'),btn('','下移',()=>move(i+1),'↓'),btn('','移出',()=>{items.splice(i,1);paint()},'×'));
   li.title=r?.s.localTitle||title;chosen.append(li)
  });
  if(!items.length)chosen.append(el('p','','请从下方添加分季，可调整类别和顺序。'));
  results()
 }
 async function commit(remove=false){
  const ok=await doIt(remove?'unshelf':'shelf',g?.id||0,{name:name.value.trim(),items},remove?'合集已解散':'合集已保存');
  if(ok){d.close();if(remove)route('shelves');else route('shelf/'+ok.id)}
  else msg.textContent='保存失败，请检查名称和成员后重试。'
 }
 const actions=el('footer','shelfTools');
 if(g)actions.append(btn('erase','解散合集',e=>{
  if(e.target.textContent==='确认解散')commit(true);else{e.target.textContent='确认解散';msg.textContent='保留文件和评分。解散后不再自动归组这些成员。'}
 },'解散合集'));
 actions.append(el('div','gap'),pill('取消',()=>d.close()),pill('保存合集',()=>{
  if(!name.value.trim()||!items.length){msg.textContent='请输入合集名称并至少选择一个分季。';return}
  commit()
 },true));
 d.append(name,chosen,query,found,msg,actions);query.oninput=results;paint();name.focus()
}

function library(){
 const state=airFilters.get(page)||{year:'',q:0};
 airFilters.set(page,state);
 const byDate=airSort.includes(sort),flat=!!(state.year||state.q||byDate);
 let entries=flat?seasonCards(all):all.slice(),query=input.value.trim().toLowerCase();
 const years=[...new Set(all.flatMap(s=>Object.values(s.seasons).map(m=>premiere(m)?.year)).filter(Boolean))].sort().reverse();
 if(state.year&&!years.includes(state.year))years.unshift(state.year);
 if(state.year)entries=entries.filter(s=>s.air?.year===state.year);
 if(state.q)entries=entries.filter(s=>s.air?.q===state.q);
 if(page==='heart')entries=entries.filter(s=>s.liked);
 if(query)entries=entries.filter(s=>s.extras.some(e=>e.name.toLowerCase().includes(query))||s.title.toLowerCase().includes(query)||s.localTitle?.toLowerCase().includes(query)||Object.values(s.seasons).some(m=>[m.name,m.original,m.director,m.studio,...(m.genres||[])].some(x=>x?.toLowerCase().includes(query)))||s.eps.some(e=>e.name.toLowerCase().includes(query)));
 const filters=el('div','filters libraryFilters');
 for(let name of ['全部','未开始','观看中','已看完','已评分','未评分'])filters.append(btn(filter===name?'active':'',name,()=>{filter=name;render()},name));
 const select=el('select');select.setAttribute('aria-label','排序');
 for(let t of ['默认排序',...airSort,'最近添加','名称排序','待看数量','我的评分',...axes,...(db.ratingSync.hide?[]:['Bangumi 评分','AniList 评分','MAL 评分','豆瓣评分'])])select.add(new Option(t,t,false,sort===t));
 select.onchange=()=>{sort=select.value;render()};filters.append(el('div','gap'),select);
 if(['已评分','未评分'].includes(filter))entries=entries.filter(s=>!!bestRated(s)===(filter==='已评分'));
 else if(filter!=='全部')entries=entries.filter(s=>(!watched(s)?'未开始':watched(s)===s.eps.length?'已看完':'观看中')===filter);
 if(byDate)entries.sort((a,b)=>byPremiere(a,b,sort===airSort[0]?-1:1)||a.title.localeCompare(b.title,'zh-CN')||a.focus-b.focus);
 if(sort==='最近添加')entries.sort((a,b)=>latest(b)-latest(a));
 if(sort==='我的评分'||axes.includes(sort))entries.sort((a,b)=>ratingKey(b,sort)-ratingKey(a,sort));
 const key={'AniList 评分':'ani','MAL 评分':'mal','豆瓣评分':'douban'}[sort];
 if(key&&!db.ratingSync.hide)entries.sort((a,b)=>(b.meta.extra[key]||0)-(a.meta.extra[key]||0));
 if(!db.ratingSync.hide&&sort==='Bangumi 评分')entries.sort((a,b)=>(b.meta.score||0)-(a.meta.score||0));
 if(sort==='名称排序')entries.sort((a,b)=>a.title.localeCompare(b.title,'zh-CN'));
 if(sort==='待看数量')entries.sort((a,b)=>b.eps.length-watched(b)-a.eps.length+watched(a));
 const canGroup=page==='library'&&!flat&&filter==='全部'&&sort==='默认排序';
 if(page==='library'){
  const toggle=btn(grouped&&canGroup?'active':'','合并系列',()=>{grouped=!(grouped&&canGroup);state.year='';state.q=0;localStorage.setItem('llkGroup',grouped?'1':'0');filter='全部';sort='默认排序';render()},grouped&&canGroup?'系列已合并':'合并系列');
  if(flat)toggle.title='清除筛选和排序，按系列合并';
  filters.insertBefore(toggle,select);
 }
 if(grouped&&canGroup){
  const seen=new Set(),output=[];
  for(const s of entries){
   const matched=db.shelves.filter(g=>g.items.some(x=>x[0]===s.id));
   for(const g of matched)if(!seen.has(g.id)){seen.add(g.id);output.push({shelf:g})}
   if(!matched.length||Object.keys(s.seasons).some(n=>!matched.some(g=>g.items.some(x=>x[0]===s.id&&x[1]===+n))))output.push(s)
  }
  entries=output
 }
 if(query&&!flat){
  const groups=db.shelves.filter(g=>g.name.toLowerCase().includes(query));
  entries=[...groups.map(shelf=>({shelf})),...entries]
 }
 view.append(filters,airControls(state,years,entries.length,flat),entries.length?grid('wall',entries,x=>x.shelf?shelfCover(x.shelf):poster(x)):el('div','note','当前筛选下没有番剧'));
}
function panel(title){
 const d=el('dialog','panel'),close=btn('round','关闭',()=>d.close(),'✕');
 d.append(el('div','row',el('h2','',title),close));
 d.onclose=()=>d.remove();
 document.body.append(d);
 d.showModal();return d;
}
function intro(s,m){
 const d=panel(m.name||s.title);
 d.append(el('p','original',m.original||''),el('p','story',m.summary||'暂无简介'));
 if(m.id)d.append(sourceLink(m));
}
function sourceLink(m){
 const a=el('a','bgmlink','Bangumi #'+m.id+' ↗');
 a.href='https://bgm.tv/subject/'+Number(m.id);a.target='_blank';a.rel='noopener noreferrer';return a;
}
const picks13=new Map();
let scope='未匹配',keyword='';
function seasonsToReview(){
 return all.flatMap(s=>Object.entries(s.seasons).map(([key,m])=>({s,n:+key,m,key:s.id+'/'+key})))
}
async function sendMatch(op,value){
 const r=await fetch('/action',{method:'POST',headers:{'X-LLK':db.token,'Content-Type':'application/json'},body:JSON.stringify({op,value})});
 if(!r.ok)throw Error((await r.json().catch(()=>({}))).error||'请求失败，请刷新页面重试');
 return r.json()
}
function matchDialog(s,m,n=selected,stage=false){
 const key=s.id+'/'+n,d=panel(stage?'选择候选条目':'更改匹配'),entry=el('input','idInput'),out=el('div','answers');
 d.classList.add('matcher');
 const name=s.localTitle;
 const sample=s.eps.find(e=>e.season===n)?.name||'';
 entry.placeholder='中文、日文、英文、罗马音或 Bangumi ID / 链接';
 entry.value=m.name||s.title;
 const hint=el('p','matchHint','第 '+n+' 季 · '+name+' · '+sample);
 const pick=async x=>{
  const job={series:s.id,season:n,bid:x.id,old:m.id||0,name:x.name};
  if(stage){if(!picks13.has(key)&&picks13.size>=100){out.prepend(el('p','error','请先提交已选的 100 项'));return}picks13.set(key,job);d.close();render();toast('已加入待确认列表');return}
  if(m.id&&m.id!==x.id&&!confirm('将本季从「'+m.name+'」更改为「'+x.name+'」并锁定？'))return;
  try{await sendMatch('batch',[job]);picks13.delete(key);d.close();toast('已提交关联，成功后自动锁定');await update(true)}
  catch(e){out.prepend(el('p','error',e.message))}
 };
 const search=async(q)=>{
  if(!q.trim())return entry.focus();
  go.disabled=true;out.replaceChildren(el('p','','正在查询 Bangumi…'));
  try{
   const {rows}=await sendMatch('lookup',q.trim());
   out.replaceChildren();
   if(!rows.length)out.append(el('p','','没有找到动画条目，请换用原名、简称或编号。'));
   for(const x of rows){
    const poster=x.poster?image(x.poster,x.name):el('span','');
    if(x.poster)poster.onerror=()=>poster.style.visibility='hidden';
    const info=el('section','answerInfo',el('h3','',x.name),el('small','',[x.original,x.date,x.platform,x.eps?x.eps+' 话':''].filter(Boolean).join(' · ')),el('p','',x.summary||'暂无简介'),sourceLink(x));
    out.append(el('article','answer',poster,info,pill(stage?'选用':'关联并锁定',()=>pick(x),true)))
   }
  }catch(e){out.replaceChildren(el('p','error','查询失败，请检查网络、条目编号或稍后重试。'))}
  finally{go.disabled=false}
 };
 const go=pill('搜索',()=>search(entry.value),true),byId=pill('查编号',()=>search(/^\d+$/.test(entry.value.trim())?'#'+entry.value.trim():entry.value));
 entry.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&!go.disabled)go.click()};
 d.append(hint,el('div','lookup',entry,go,byId),el('small','privacy','数字条目请用「查编号」。关键词发送到 Bangumi，英文和罗马音同时查询 AniList。'));
 if(m.id)d.append(el('p','','当前关联 · '+m.name+'  #'+m.id+(m.locked?' · 已锁定':'')));
 for(const x of m.choices||[])out.append(btn('candidate',x.name,()=>search('#'+x.id),x.name+' · '+x.year+'  #'+x.id+'  查看'));
 d.append(out);entry.focus();entry.select()
}
function matchCenter(){
 const rows=seasonsToReview(),missing=rows.filter(r=>!r.m.id);
 const pending=rows.filter(r=>picks13.has(r.key));
 const sets={'未匹配':missing,'待确认':pending,'已锁定':rows.filter(r=>r.m.locked),'全部':rows};
 const head=el('section','matchHead',el('h2','',missing.length?'还有 '+missing.length+' 个分季待匹配':'所有分季均已关联'),
 el('p','','已匹配 '+(rows.length-missing.length)+' / '+rows.length+' · '+all.length+' 个作品分组 · '+all.reduce((a,s)=>a+s.extras.length,0)+' 个附加文件'),
 el('small','',db.sync.active?'正在处理 '+db.sync.active+' · 排队 '+db.sync.waiting:'逐季选择候选，在「待确认」中批量保存。锁定后自动刷新只更新该条目。'));
 const tools=el('div','filters matchFilters');
 const input13=el('input','centerFilter');input13.placeholder='筛选本地番名、原名或 ID';input13.value=keyword;
 const list=el('section','matchList');
 function paint(){
  list.replaceChildren();
  const key=keyword.toLowerCase().trim();
  for(const {s,n,m,key:k} of sets[scope]){
   if(![s.title,s.localTitle,m.name,m.original,m.id,s.eps.find(e=>e.season===n)?.name].join(' ').toLowerCase().includes(key))continue;
   const job=picks13.get(k);
   const art=m.poster||s.poster||s.fanart;
   const title=el('section','matchInfo',btn('matchName',s.title,()=>route('series/'+s.id+'/'+n),m.name||s.title),el('small','',s.localTitle),
    el('small','',[('本地第 '+n+' 季'),s.eps.filter(e=>e.season===n).length+' 个文件',m.id?'#'+m.id:'尚未关联',m.locked?'已锁定':''].filter(Boolean).join(' · ')));
   if(job)title.append(el('b','','→ '+job.name+' #'+job.bid));
   if(m.error)title.append(el('small','error',m.error));
   const controls=el('div','matchControls',pill(job?'重新选择':'选择条目',()=>matchDialog(s,m,n,true)));
   if(job)controls.append(pill('撤回',()=>{picks13.delete(k);render()}));
   list.append(el('article','matchRow',art?image(art,s.title):el('div','matchFallback',s.title.slice(0,2)),title,controls))
  }
  if(!list.childElementCount)list.append(el('div','note',scope==='未匹配'&&!missing.length?'没有未匹配的分季。可在「全部」检查和修改已有匹配。':'没有符合条件的条目'))
 }
 input13.oninput=()=>{keyword=input13.value;paint()};
 for(const [name,set] of Object.entries(sets))tools.append(btn(scope===name?'active':'',name,()=>{scope=name;keyword='';render()},name+' '+set.length));
 tools.append(el('div','gap'),input13);
 if(pending.length)head.append(pill('确认 '+pending.length+' 项匹配',()=>confirmBox('确认关联并锁定？','将更新待确认列表中的 '+pending.length+' 项。保留文件、观看记录和个人评分。',async()=>{
  try{
   const {count}=await sendMatch('batch',pending.map(({key})=>{const {name,...job}=picks13.get(key);return job}));
   picks13.clear();scope='全部';keyword='';toast(count+' 项已加入更新队列');await update(true)
  }catch(e){toast(e.message)}
 }),true));
 view.append(head,tools,list);paint()
}

function profile(s,m){
 const card=el('div','profile');
 const body=el('div','facts');
 if(m.id){
  body.append(el('h3','',m.name),el('div','original',m.original));
  const fields=[['首播',m.date],['首播季度',premiere(m)?.label],['形式',m.platform],['正篇',m.total?m.total+' 话':''],['导演',m.director],['动画制作',m.studio],['评分',null]];
  const grid=el('div','factrow');
  for(const [k,v] of fields)if(v)grid.append(el('span','',el('small','',k),v));
  body.append(grid,el('div','credits',sourceLink(m),(m.locked?'已锁定 · 更新于 ':'更新于 ')+stampTime(m.updated)));
 }else body.append(el('h3','','尚未关联 Bangumi'));
 if(m.error)body.append(el('p','error',m.error));
 const controls=el('div','tools');
 if(m.summary)controls.append(pill('完整简介',()=>intro(s,m)));
 controls.append(pill('刷新资料',()=>doIt('sync',s.id,{season:selected},'已加入更新队列'),false,'scan'),pill('更改匹配',()=>matchDialog(s,m)));
 if(m.poster||s.poster)card.append(image(m.poster||s.poster,m.name||s.title));
 card.append(body,controls);return card;
}
const axes=['剧情逻辑','世界观与设定','人物塑造','作画与演出','娱乐性'];
function bestRated(s){return Object.values(s.seasons).map(m=>m.personal).filter(Boolean).sort((a,b)=>b.total-a.total)[0]}
function ratingKey(s,k){
 const i=axes.indexOf(k);
 return Math.max(0,...Object.values(s.seasons).map(m=>(i<0?m.personal?.total:m.personal?.parts[i])||0))
}
function scoreSettings(){
 const r=db.ratingSync;
 return el('div','pref',el('h2','','评分偏好'),el('p','',all.filter(bestRated).length+' 部已评分 · 分季保存到本机。海报和个人排序显示各季中最高分。'),
 el('p','',r.active?'更新评分中 · '+r.active+' · 等待 '+r.waiting+' 项':'评分缓存保存在本机。自动更新跟随下方自动刮削开关。'),
 el('p','','使用日文原名查询 AniList，按对应编号读取 MyAnimeList。豆瓣可填入编号或手录分数。隐藏社区分只改变显示。'),
 pill(r.hide?'显示社区评分':'隐藏社区评分',()=>{sort='默认排序';doIt('hide_scores',0,!r.hide)}))
}
function ratingBoard(s,m){
 const x=m.extra,p=m.personal,box=el('section','scoreBoard'),n=selected;
 const mine=btn('myGrade','我的评分',()=>editRating(s,m,n),
  el('span','','我的评分 · '+seasonText(s,n)),el('strong','',p?p.total.toFixed(1):'＋ 评分'),el('small','',p?(p.manual?'手动综合分':'已评项均分')+' · 编辑':'五个维度'));
 const strip=el('div','scoreStrip',mine);
 if(!db.ratingSync.hide){
  function tile(name,value,max,count,url,cls){
   const t=el(url?'a':'div','sourceGrade '+cls,el('span','',name+(url?' ↗':'')),
    el('strong','',value||'—',el('small','',' / '+max)),
    el('small','',count?count.toLocaleString()+' 人评分':value?'暂无人数':'暂无数据'));
   if(url){t.href=url;t.target='_blank';t.rel='noopener noreferrer'}
   strip.append(t)
  }
  tile('Bangumi',m.score?m.score.toFixed(1):null,10,m.votes,m.id&&'https://bgm.tv/subject/'+m.id,'bg');
  tile('AniList',x.ani,100,x.bins?.reduce((a,b)=>a+b,0),x.aid&&'https://anilist.co/anime/'+x.aid,'ani');
  tile('MyAnimeList',x.mal?.toFixed(2),10,x.malVotes,x.mid&&'https://myanimelist.net/anime/'+x.mid,'mal');
  tile(x.doubanManual?'豆瓣 · 手录':'豆瓣',x.douban?.toFixed(1),10,x.doubanVotes,x.did&&'https://movie.douban.com/subject/'+x.did,'dou');
 }
 box.append(strip);
 if(p){
  const parts=el('div','myParts');
  axes.forEach((a,i)=>parts.append(el('span','',a,el('b','',p.parts[i]??'—'))));
  box.append(parts);if(p.note)box.append(el('div','myNote',p.note))
 }
 if(!db.ratingSync.hide&&m.id){
  const foot=el('div','scoreFoot',el('small','',x.updated?'上次查询 '+stampTime(x.updated):'等待查询其他来源'));
  if(x.bgBins||x.bins)foot.append(btn('','评分分布',()=>histogram(m),'评分分布'));
  foot.append(btn('','管理来源',()=>manageScores(s,m,n),'管理来源'));
  box.append(foot)
 }
 return box
}
function histogram(m){
 const d=panel('评分分布'),x=m.extra;
 for(const [name,values] of [['Bangumi',x.bgBins],['AniList',x.bins]]){
  if(!values)continue;
  const sum=values.reduce((a,b)=>a+b,0);
  d.append(el('h3','histHead',name+' · '+sum.toLocaleString()+' 票'));
  const bars=el('div','bars');
  values.forEach((v,i)=>{
   const bar=el('div','bar');bar.style.height=80*v/Math.max(...values,1)+'px';
   const slot=el('div','slot',el('small','',Math.round(v*100/(sum||1))+'%'),bar,el('span','',String((i+1)*(name==='AniList'?10:1))));
   slot.title=v.toLocaleString()+' 票';bars.append(slot)
  });
  d.append(bars)
 }
 d.append(el('p','','纵向为站内投票占比，横向为原站分档。悬停可看票数。'))
}
function manageScores(s,m,n){
 const x=m.extra,d=panel('管理评分来源');
 d.append(el('p','',m.name+' · Bangumi #'+m.id+'。同一条目的本地副本共用来源。'));
 if(x.error)d.append(el('p','error',x.error+'。已保留上次可用数据。'));
 const fields=[];
 for(const [label,k,help] of [['AniList','fixed',x.aid?'当前 #'+x.aid+' · '+x.native:'按原名与年份自动匹配'],['豆瓣','did',x.doubanName||'填入电影条目编号后读取公开评分']]){
  const field=el('input','idInput');field.placeholder=label+' 数字 ID';field.value=x[k]||'';field.inputMode='numeric';
  field.setAttribute('aria-label',label);field.oninput=()=>field.setCustomValidity('');
  d.append(el('label','scoreLabel',label+' · '+help,field));fields.push(field)
 }
 const manual=el('input','idInput');manual.type='number';manual.min=1;manual.max=10;manual.step=.1;manual.placeholder='可选，1–10 分，精确到 0.1';manual.value=x.doubanManual||'';
 d.append(el('label','scoreLabel','手录豆瓣评分（优先于自动查询）',manual));
 d.append(el('p','','AniList 留空恢复自动匹配，MAL 跟随关联。豆瓣编号和手录分均留空可解除关联。'),

 pill('保存并刷新',()=>{
  for(const f of fields)if(f.value&&!/^[1-9]\d{0,8}$/.test(f.value)){f.setCustomValidity('请输入数字编号');f.reportValidity();return}
  if(!manual.reportValidity())return;
  d.close();doIt('scores',s.id,{season:n,bid:m.id,fixed:+fields[0].value,did:+fields[1].value,doubanManual:+manual.value||null},'已加入评分更新队列')
 },true))
}
function editRating(s,m,n){
 const d=panel('我的评分'),p=m.personal,parts=p?[...p.parts]:Array(5).fill(null);
 d.classList.add('review');
 const score=el('strong','total'),mode=el('small','');
 d.append(el('div','reviewTop',el('div','',el('h3','',m.name||s.title),el('small','',seasonText(s,n)+' · 仅存本机')),el('div','',score,mode)));
 const manual=el('select','manual');
 manual.setAttribute('aria-label','综合分');manual.add(new Option('自动 · 已评项等权平均',''));
 for(let x=10;x>=1;x-=.5)manual.add(new Option('手动 · '+x.toFixed(1)+' 分',x));
 manual.value=p?.manual||'';
 const note=el('textarea','myText');note.rows=2;note.maxLength=240;note.placeholder='短评（选填） · 哪一点让你记住了这部作品？';note.value=p?.note||'';
 const msg=el('span','error');
 function calc(){
  const used=parts.filter(v=>v!=null),total=+manual.value||(used.length?Math.round(10*used.reduce((a,b)=>a+b,0)/used.length)/10:0);
  score.textContent=total?total.toFixed(1):'—';mode.textContent=manual.value?'手动综合分':'已评 '+used.length+' / 5';msg.textContent='';
  return total
 }
 manual.onchange=calc;
 axes.forEach((label,i)=>{
  const control=el('input','scale');control.type='range';control.min=1;control.max=10;control.step=.5;control.value=parts[i]??5.5;control.setAttribute('aria-label',label);
  const number=el('b',''),reset=btn('','清除'+label,()=>{parts[i]=null;draw()},'×');
  function draw(){
   const v=parts[i];number.textContent=v==null?'—':v.toFixed(1);
   control.style.setProperty('--percent',v==null?'0%':((v-1)*100/9)+'%');control.classList.toggle('blank',v==null);calc()
  }
  control.oninput=control.onclick=()=>{parts[i]=Number(control.value);draw()};
  d.append(el('div','dimension',el('span','',label),control,number,reset));draw()
 });
 d.append(el('label','manualRow','综合分',manual),note,msg);
 const actions=el('div','reviewActions');
 if(p)actions.append(btn('erase','删除评分',e=>{
  if(e.currentTarget.textContent==='确认删除'){d.close();doIt('unrate',s.id,{season:n},'已删除本季评分')}
  else e.currentTarget.textContent='确认删除'
 },'删除评分'));
 actions.append(el('div','gap'),pill('取消',()=>d.close()),pill('保存评分',async()=>{
  if(!calc()){msg.textContent='请至少评一项，或手动设置综合分';return}
  if(loading)return;
  const ok=await doIt('review',s.id,{season:n,parts,manual:+manual.value||null,note:note.value},'评分已保存');
  if(ok)d.close();else msg.textContent='保存失败，请重试'
 },true));d.append(actions)
}

function syncPanel(){
 const c=db.sync;
 const count=all.filter(s=>s.meta.id).length;
 return el('div','pref',el('h2','','Bangumi 自动刮削'),
  el('p','',count+' / '+all.length+' 部已匹配 · '+(c.active?'正在处理 '+c.active+' · 等待 '+c.waiting+' 项':c.last||'当前空闲')),
  el('p','','自动为新番查询番名、简介、评分和海报，每 7 天刷新。查询会向 Bangumi 发送番名或条目编号。背景图优先读取本地横图，缺少时在本机提取视频画面。'),
  el('div','actions',pill(c.enabled?'关闭自动刮削':'开启自动刮削',()=>doIt('online',0,!c.enabled),!c.enabled),pill('刷新全部资料',()=>doIt('sync',0,{},'已加入更新队列'),false,'scan')));
}
function settings(){
 const folders=el('div','pref',el('h2','','媒体目录'),el('p','','每 3 分钟自动扫描。仅索引本地视频，不会移动、改名或删除文件。'));
 for(const f of db.roots)folders.append(el('div','row',el('span','',f.path),pill('移除',()=>confirmBox('移除这个目录？','将清除该目录在 LLK Media 内的索引及观看标记。磁盘上的视频保持不变。',()=>doIt('remove',f.id)))));
 folders.append(el('div','actions',pill('添加文件夹',()=>doIt('folder'),true,'folder'),pill('立即扫描',scan,false,'scan')),el('p','',db.scanned?'上次扫描 '+stampTime(db.scanned):'等待扫描'));
 view.append(scoreSettings(),syncPanel(),folders,el('div','pref',el('h2','','海报来源'),el('p','','自动读取番剧文件夹中的 poster.jpg 和 fanart.jpg。也可从本机旧播放页按番名和季数补齐缺图，仅导入图片，不同步观看记录。'),pill('从旧播放页补齐海报',()=>doIt('covers'))),el('div','pref',el('h2','','本地播放器'),el('p','',db.player),pill('选择播放器',()=>doIt('player'))),
 el('div','pref',el('h2','','LLK Media  1.5.0'),el('p','','LLK INDUSTRY committee · 仅限本机。观看标记单独保存，播放记录表示最近打开的剧集，不记录播放秒数。关闭窗口后服务仍在后台运行。'),
 pill('退出服务',()=>confirmBox('退出 LLK Media？','仅停止本地媒体库，其他服务和正在播放的视频不受影响。',()=>doIt('stop')))));
}
function render(){if(!db)return;
 const parts=location.hash.slice(1).split('/');
 page=input.value.trim()?'search':(parts[0]||'home');
 if(lastPage!==page){filter='全部';selected=-1;lastPage=page}
 if(stopGrid){stopGrid();stopGrid=null}view.replaceChildren();nav();
 for(const msg of db.errors)view.append(el('div','note',msg));
 if(page==='shelves')shelvesPage();else if(page==='shelf')shelfDetail(db.shelves.find(g=>g.id===Number(parts[1])));else if(page==='matching')matchCenter();else if(page==='series')detail(all.find(s=>s.id===Number(parts[1])));
 else if(['library','heart','search'].includes(page))library();
 else if(page==='settings')settings();
 else if(['watch','seen','history'].includes(page)){
  const data=(page==='history'?[...episodes,...all.flatMap(s=>s.extras.map(e=>({...e,s})))]:episodes).filter(e=>page==='watch'?!e.watched:page==='seen'?e.watched:e.played);
  if(page==='history')data.sort((a,b)=>b.played-a.played);
  view.append(data.length?grid('rail',data,e=>episode(e,e.s)):el('div','note',page==='history'?'在 LLK Media 播放过的剧集会显示在这里。':'暂时没有剧集'));
 }else home();
 view.querySelector(".windowGrid")?.paint()
}
function scan(){doIt('scan',0,false,'媒体库已刷新')}
$('#scan').onclick=scan;$('#scan').append(icon('scan'));$('#glass').append(icon('search'));
$('#prefs').append(icon('settings'),el('span','','设置'));$('#settings').append(icon('settings'));
$('#prefs').onclick=$('#settings').onclick=()=>route('settings');
$('#back').append(icon('back'));$('#back').onclick=()=>history.length>1?history.back():route('home');
$('.brand').onclick=()=>route('home');
let searchTimer;input.oninput=()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>{render();scrollTo(0,0)},120)};
window.onhashchange=()=>{input.value='';selected=-1;render();scrollTo(0,0)};
window.onkeydown=e=>{if(e.key==='/'&&document.activeElement!==input&&!$('dialog[open]')){e.preventDefault();input.focus()}};
setInterval(()=>{if(!document.hidden&&!loading&&$('#scan')&&(db?.smart.busy||db?.sync.active||db?.sync.waiting||db?.ratingSync.active||db?.ratingSync.waiting))update().catch(()=>{})},5000);
update().catch(()=>view.textContent='加载失败，请重新启动 LLK Media');
setInterval(()=>{if(!document.hidden&&!loading&&$('#scan'))update().catch(()=>{})},15000);




