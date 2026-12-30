'use strict';
const $=q=>document.querySelector(q), $$=q=>[...document.querySelectorAll(q)];
const paths={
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
const view=$('#view'),input=$('input'),names={home:'首页',library:'媒体库',heart:'我的收藏',watch:'待看',seen:'已看完',history:'播放记录',settings:'设置',series:'番剧详情',search:'搜索结果'};
let db,all=[],episodes=[],page='home',slide=0,filter='全部',sort='默认排序',selected=-1,timer,loading=false,stamp='',lastPage='';
const watched=s=>s.eps.filter(e=>e.watched).length;
const latest=s=>Math.max(...s.eps.map(e=>e.added));
const size=n=>n>1073741824?(n/1073741824).toFixed(1)+' GB':Math.round(n/1048576)+' MB';
const pad=n=>String(n).padStart(2,'0');
const label=e=>e.ep?'第 '+pad(e.ep)+' 集':e.name;
const stampTime=n=>new Date(n*1000).toLocaleString('zh-CN',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
const route=r=>{input.value='';if(location.hash==='#'+r){render();scrollTo(0,0)}else location.hash=r};
function toast(s){clearTimeout(timer);$('#toast').textContent=s;timer=setTimeout(()=>$('#toast').textContent='',3300)}
function confirmBox(title,body,yes){
 const d=$('dialog');d.querySelector('h2').textContent=title;d.querySelector('p').textContent=body;
 d.querySelector('.secondary').onclick=()=>d.close();d.querySelector('.primary').onclick=()=>{d.close();yes()};d.showModal();
}
async function update(force=false){
 const r=await fetch('/library');if(!r.ok)throw Error();
 const data=await r.json(),state=JSON.stringify(data);
 if(!force&&(stamp===state||$('dialog[open]')))return;
 db=data;stamp=state;all=db.shows;episodes=all.flatMap(s=>s.eps.map(e=>({...e,s})));render();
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
  if(op==='covers')toast('已补齐 '+ans.count+' 张海报');
  if(!ans.cancel&&message)toast(message);
  await update(true);
 }catch{toast('无法连接 LLK Media，请重新启动本地程序')}
 finally{loading=false;$('#scan')?.classList.remove('busy')}
}
function play(e){
 if(!e?.ready)return toast('暂时无法播放，请检查文件是否完整');
 doIt('play',e.id,false,'已调用本地播放器 · '+label(e));
}
function image(url,title){const img=el('img');img.src=url;img.alt=title;img.loading='lazy';return img}
function nav(){
 const n=$('nav');n.replaceChildren();
 for(const [key,count] of [['home'],['library',all.length],['heart',all.filter(s=>s.liked).length],['watch',episodes.filter(e=>!e.watched).length],['seen',episodes.filter(e=>e.watched).length],['history']]){
  if(key==='watch')n.append(el('small','','我的观看'));
  const a=el('a',page===key?'on':'',icon(key),el('span','',names[key]),count!=null?el('em','',count):null);
  a.href='#'+key;a.title=names[key];a.onclick=()=>{input.value='';if(location.hash===a.hash)render()};n.append(a);
 }
 $('#heading').textContent=names[page]||'首页';
 $('#back').hidden=page!=='series';
 $('#prefs').className=page==='settings'?'on':'';
 $('#disk').replaceChildren(el('b','','本地媒体库'),all.length+' 部 · '+episodes.length+' 集 · '+size(episodes.reduce((n,e)=>n+e.size,0)));
}
function section(title,right){return el('div','section',el('h2','',title),right)}
function more(dest){return btn('more','查看全部',()=>route(dest),'查看全部',icon('right'))}
function poster(s){
 const unseen=s.eps.length-watched(s);
 const tag=el('span',unseen?'flag':'flag done',unseen?String(unseen):icon('check'));tag.title=unseen?unseen+' 集待看':'已看完';
 const cover=el('div','poster',s.poster?image(s.poster,s.title):el('div','initial',s.title.slice(0,2)),tag);
 if(s.meta.score){const badge=el('span','rating',icon('star',true),s.meta.score.toFixed(1));badge.title='Bangumi 评分';cover.append(badge)}
 if(unseen&&watched(s)){const l=el('div','line');l.style.width=watched(s)/s.eps.length*100+'%';cover.append(l)}
 const seasons=[...new Set(s.eps.map(e=>e.season))];
 return btn('tile',s.title,()=>route('series/'+s.id),cover,el('span','title',s.title),
  el('span','sub',(seasons.length===1?'本地第 '+seasons[0]+' 季':seasons.length+' 季')+' · '+s.eps.length+' 集'));
}
function episode(e,s,detail=false){
 const still=btn('still','播放 '+s.title+' '+label(e),()=>play(e));
 const url=e.thumb||s.fanart||s.poster;
 if(url)still.append(image(url,e.name));
 still.append(el('span','playcap',icon('play',true)),el('span','number',e.ready?(e.ep?'S'+pad(e.season)+' · E'+pad(e.ep):'本地视频'):'暂不可用'));
 const mark=btn(e.watched?'round gold':'round',e.watched?'撤销已看完':'标为看完',()=>doIt('seen',e.id,!e.watched,e.watched?'已恢复待看':'已标记看完'),icon(e.watched?'seen':'circle'));
 const primary=btn('',e.name,()=>detail?play(e):route('series/'+s.id),el('span','title',detail?label(e):s.title),
  el('span','sub',detail?e.name.split('.').pop().toUpperCase()+' · '+size(e.size):label(e)+(page==='history'?' · '+stampTime(e.played):'')));
 return el('div','episode',still,el('div','epinfo',primary,mark));
}
function hero(s,detail=false){
 const m=detail?s.seasons[selected]:s.meta;
 if(detail)s={...s,eps:s.eps.filter(e=>e.season===selected),poster:m.poster||s.poster};
 const year=m.date?.slice(0,4)||s.year;
 const next=s.eps.find(e=>e.ready&&!e.watched)||s.eps.find(e=>e.ready);
 const box=el('div','hero'+(s.fanart?'':' fallback'));
 if(s.fanart||s.poster)box.style.setProperty('--art','url("'+(s.fanart||s.poster)+'")');
 if(!s.fanart&&s.poster){const pic=image(s.poster,s.title);pic.className='cover';box.append(pic)}
 const eps=s.eps,meta=el('div','meta');
 const season=[...new Set(eps.map(e=>e.season))];
 if(m.score)meta.append(el('strong','grade',icon('star',true),m.score.toFixed(1),el('small','', 'Bangumi')));
 for(let part of [year,season.length===1?'本地第 '+season[0]+' 季':season.length+' 季','本地 '+eps.length+' 集',watched(s)===eps.length?'已看完':(eps.length-watched(s))+' 集待看'].filter(Boolean)){
  if(meta.children.length)meta.append(el('i'));meta.append(el('span','',part))
 }
 if(next)meta.append(el('span','format',next.name.split('.').pop().toUpperCase()));
 const like=btn('square'+(s.liked?' gold':''),s.liked?'取消收藏':'添加收藏',()=>doIt('like',s.id,!s.liked,s.liked?'已取消收藏':'已加入收藏'),icon('heart',!!s.liked));
 const actions=el('div','actions',pill(next?(next.watched?'重新播放':'播放 '+label(next)):'文件不可用',()=>play(next),true,'play'));
 if(!detail)actions.append(pill('查看详情',()=>route('series/'+s.id),false,'info'));
 actions.append(like);
 box.append(el('div','eyebrow',icon(detail?'library':'star',!detail),detail?'本地媒体库':'精选番剧'),
  el('h1',s.title.length>14?'long':'',s.title),meta);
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
 if(!seasons.includes(selected))selected=seasons.includes(1)?1:seasons[0];
 const group=s.eps.filter(e=>e.season===selected),done=group.every(e=>e.watched);
 view.append(hero(s,true),profile(s,s.seasons[selected]));
 const buttons=el('div','filters',...seasons.map(n=>btn(n===selected?'active':'','第 '+n+' 季',()=>{selected=n;render()},'第 '+n+' 季')));
 const action=done?'本季恢复待看':'本季标为看完';
 buttons.append(el('div','gap'),btn('',action,()=>confirmBox(action,'将更新第 '+selected+' 季的 '+group.length+' 条本地观看标记。',()=>doIt('season',s.id,{season:selected,seen:!done})),action));
 buttons.style.marginTop='24px';view.append(buttons,el('div','rail',...group.map(e=>episode(e,s,true))));
}
function library(){
 let entries=all.slice(),query=input.value.trim().toLowerCase();
 if(page==='heart')entries=entries.filter(s=>s.liked);
 if(query)entries=entries.filter(s=>s.title.toLowerCase().includes(query)||s.localTitle?.toLowerCase().includes(query)||Object.values(s.seasons).some(m=>[m.name,m.original,m.director,m.studio,...(m.genres||[])].some(x=>x?.toLowerCase().includes(query)))||s.eps.some(e=>e.name.toLowerCase().includes(query)));
 const filters=el('div','filters');
 for(let name of ['全部','未开始','观看中','已看完'])filters.append(btn(filter===name?'active':'',name,()=>{filter=name;render()},name));
 const select=el('select');select.setAttribute('aria-label','排序');
 for(let t of ['默认排序','最近添加','名称排序','待看数量','Bangumi 评分'])select.add(new Option(t,t,false,sort===t));
 select.onchange=()=>{sort=select.value;render()};filters.append(el('div','gap'),select);
 if(filter!=='全部')entries=entries.filter(s=>(!watched(s)?'未开始':watched(s)===s.eps.length?'已看完':'观看中')===filter);
 if(sort==='最近添加')entries.sort((a,b)=>latest(b)-latest(a));
 if(sort==='Bangumi 评分')entries.sort((a,b)=>(b.meta.score||0)-(a.meta.score||0));
 if(sort==='名称排序')entries.sort((a,b)=>a.title.localeCompare(b.title,'zh-CN'));
 if(sort==='待看数量')entries.sort((a,b)=>b.eps.length-watched(b)-a.eps.length+watched(a));
 view.append(filters,entries.length?el('div','wall',...entries.map(poster)):el('div','note','当前筛选下没有番剧'));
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
function matchDialog(s,m){
 const n=selected,d=panel('关联 Bangumi 条目');
 const field=el('input','idInput');field.placeholder='条目 ID 或 bgm.tv/subject/… 链接';field.inputMode='text';
 const save=()=>{
  const match=field.value.trim().match(/^(?:https?:\/\/(?:bgm\.tv|bangumi\.tv|chii\.in)\/subject\/)?([1-9]\d{0,8})\/?$/);
  if(!match){field.setCustomValidity('请输入有效条目 ID 或链接');field.reportValidity();return}
  d.close();doIt('sync',s.id,{season:n,subject:Number(match[1])},'正在更新此季资料');
 };
 field.oninput=()=>field.setCustomValidity('');
 d.append(el('p','',s.localTitle+' · 本地第 '+n+' 季。只更新此季资料与海报，不改动文件及观看记录。'));
 for(const x of m.choices||[]){
  const pick=btn('candidate',x.name,()=>{field.value=x.id;field.setCustomValidity('')},x.name+' · '+x.year+'  #'+x.id);
  d.append(pick);
 }
 d.append(field,pill('确认关联',save,true));
}
function profile(s,m){
 const card=el('div','profile');
 const body=el('div','facts');
 if(m.id){
  body.append(el('h3','',m.name),el('div','original',m.original));
  const fields=[['首播',m.date],['形式',m.platform],['正篇',m.total?m.total+' 话':''],['导演',m.director],['动画制作',m.studio],['评分',m.score?m.score.toFixed(1)+' / 10 · '+m.votes.toLocaleString()+' 人':'暂无评分']];
  const grid=el('div','factrow');
  for(const [k,v] of fields)if(v)grid.append(el('span','',el('small','',k),v));
  body.append(grid,el('div','credits',sourceLink(m),'更新于 '+stampTime(m.updated)));
 }else body.append(el('h3','','尚未关联 Bangumi'));
 if(m.error)body.append(el('p','error',m.error));
 const controls=el('div','tools');
 if(m.summary)controls.append(pill('完整简介',()=>intro(s,m)));
 controls.append(pill('刷新资料',()=>doIt('sync',s.id,{season:selected},'已加入更新队列'),false,'scan'),pill('更改匹配',()=>matchDialog(s,m)));
 if(m.poster||s.poster)card.append(image(m.poster||s.poster,m.name||s.title));
 card.append(body,controls);return card;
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
 view.append(syncPanel(),folders,el('div','pref',el('h2','','海报来源'),el('p','','自动读取番剧文件夹中的 poster.jpg 和 fanart.jpg。也可从本机旧播放页按番名和季数补齐缺图，仅导入图片，不同步观看记录。'),pill('从旧播放页补齐海报',()=>doIt('covers'))),el('div','pref',el('h2','','本地播放器'),el('p','',db.player),pill('选择播放器',()=>doIt('player'))),
 el('div','pref',el('h2','','LLK Media  1.1.0'),el('p','','LLK INDUSTRY committee · 仅限本机。观看标记单独保存，播放记录表示最近打开的剧集，不记录播放秒数。关闭窗口后服务仍在后台运行。'),
 pill('退出服务',()=>confirmBox('退出 LLK Media？','仅停止本地媒体库，其他服务和正在播放的视频不受影响。',()=>doIt('stop')))));
}
function render(){if(!db)return;
 const parts=location.hash.slice(1).split('/');
 page=input.value.trim()?'search':(parts[0]||'home');
 if(lastPage!==page){filter='全部';selected=-1;lastPage=page}
 view.replaceChildren();nav();
 for(const msg of db.errors)view.append(el('div','note',msg));
 if(page==='series')detail(all.find(s=>s.id===Number(parts[1])));
 else if(['library','heart','search'].includes(page))library();
 else if(page==='settings')settings();
 else if(['watch','seen','history'].includes(page)){
  const data=episodes.filter(e=>page==='watch'?!e.watched:page==='seen'?e.watched:e.played);
  if(page==='history')data.sort((a,b)=>b.played-a.played);
  view.append(data.length?el('div','rail',...data.map(e=>episode(e,e.s))):el('div','note',page==='history'?'在 LLK Media 播放过的剧集会显示在这里。':'暂时没有剧集'));
 }else home();
}
function scan(){doIt('scan',0,false,'媒体库已刷新')}
$('#scan').onclick=scan;$('#scan').append(icon('scan'));$('#glass').append(icon('search'));
$('#prefs').append(icon('settings'),el('span','','设置'));$('#settings').append(icon('settings'));
$('#prefs').onclick=$('#settings').onclick=()=>route('settings');
$('#back').append(icon('back'));$('#back').onclick=()=>history.length>1?history.back():route('home');
$('.brand').onclick=()=>route('home');
input.oninput=()=>{render();scrollTo(0,0)};
window.onhashchange=()=>{input.value='';selected=-1;render();scrollTo(0,0)};
window.onkeydown=e=>{if(e.key==='/'&&document.activeElement!==input&&!$('dialog[open]')){e.preventDefault();input.focus()}};
setInterval(()=>{if(!document.hidden&&!loading&&$('#scan')&&(db?.sync.active||db?.sync.waiting))update().catch(()=>{})},5000);
update().catch(()=>view.textContent='加载失败，请重新启动 LLK Media');
setInterval(()=>{if(!document.hidden&&!loading&&$('#scan'))update().catch(()=>{})},15000);



