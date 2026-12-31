{
const $=i=>document.getElementById(i),p2=n=>String(n).padStart(2,'0');
const ymd=t=>{const d=new Date(t);return d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate())};
const hms=t=>{const d=new Date(t);return p2(d.getHours())+':'+p2(d.getMinutes())+':'+p2(d.getSeconds())};
// 접수 사이트와 저장 공간을 같이 쓰므로(주소가 같다) 이름 앞에 ticket: 을 붙여 섞이지 않게 한다
const load=(k,f)=>{try{return JSON.parse(localStorage.getItem('ticket:'+k))??f}catch{return f}};
let localOk=true;
const keep=(k,v)=>{try{localStorage.setItem('ticket:'+k,JSON.stringify(v));localOk=true}catch{localOk=false}};
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,6);

// ses: 행사 목록(마지막이 지금 행사) {id, t:만든 시각, a:{n:처음 받은 장수, s:시작 번호, x:[추가로 받은 묶음 {n,s,t:받은 시각}]}, c:{…}}
// rows: 기록 id -> {t:시각, e:행사 id, a:대인 장수, c:소인 장수, m:짧은 메모(없을 수 있음)}. 번호는 저장하지 않고 늘 앞에서부터 다시 센다
let ses=load('ses',[]),rows=load('rows',{}),view='',editRow='',making=false;
const T={a:'대인',c:'소인'},K=['a','c'],pend={a:0,c:0};
const now=()=>ses[ses.length-1],seen=()=>ses.find(s=>s.id===view)||now();
const live=s=>s?Object.entries(rows).filter(r=>r[1].e===s.id).sort((x,y)=>x[1].t-y[1].t||(x[0]<y[0]?-1:1)):[];
const used=(s,k)=>live(s).reduce((n,r)=>n+r[1][k],0);
const span=(from,n)=>n<1?'':n===1?from+'번':from+'~'+(from+n-1)+'번';
/** 받은 묶음들. 처음 받은 것부터 받은 순서대로 나간다 */
const packs=(s,k)=>[{n:s[k].n,s:s[k].s,t:s.t},...(s[k].x||[])].filter(p=>p.n>0);
const total=ps=>ps.reduce((n,p)=>n+p.n,0),all=(s,k)=>total(packs(s,k));
/** 묶음들에서 앞의 from장을 건너뛰고 n장의 번호. 묶음이 이어지면 한 덩어리로, 떨어져 있으면 쉼표로 나눠 적는다 */
const nums=(ps,from,n)=>{const r=[];let off=0;
  for(const p of ps){const lo=Math.max(from,off),hi=Math.min(from+n,off+p.n);
    if(lo<hi){const a=p.s+lo-off,z=r.at(-1);if(z&&z.s+z.n===a)z.n+=hi-lo;else r.push({s:a,n:hi-lo})}off+=p.n}
  return r.map(p=>span(p.s,p.n)).join(', ')};
const both=f=>K.map(f).filter(Boolean).join(' · ');
const count=v=>both(k=>v[k]&&T[k]+' '+v[k]);
/** 행사의 기록을 시간순으로, 각각 몇 번부터 나갔는지(no)를 붙여서 */
const numbered=s=>{const at={a:0,c:0},ps=s&&{a:packs(s,'a'),c:packs(s,'c')};return live(s).map(([id,v],i)=>{const no={};for(const k of K){no[k]=nums(ps[k],at[k],v[k]);at[k]+=v[k]}return{id,i:i+1,...v,no}})};
const nos=r=>both(k=>r.no[k]&&T[k]+' '+r.no[k]);
const say=t=>{$('msg').textContent=t},tell=t=>{$('last').textContent=t};

// 누르던 숫자는 교본을 보고 오거나 새로 고쳐도 남게 이 탭에만 적어 둔다
const clamp=()=>{const s=now();for(const k of K)pend[k]=s?Math.max(0,Math.min(pend[k]|0,all(s,k)-used(s,k))):0};
function drawPad(){
  try{sessionStorage.setItem('ticket:pend',JSON.stringify(pend))}catch{}
  const s=now();
  for(const k of K){
    const n=pend[k],out=used(s,k),ps=s?packs(s,k):[],sum=total(ps),rest=sum-out,b=$('k'+k);
    b.querySelector('b').textContent=n;
    b.querySelector('small').textContent=!s?'':n?nums(ps,out,n):rest?'다음 '+nums(ps,out,1):sum?'모두 나감':'식권 없음';
    b.classList.toggle('zero',!n);b.classList.toggle('big',n>99);b.classList.toggle('none',!!s&&!rest);
    $('m'+k).disabled=!n;
    const l=$('l'+k);
    l.querySelector('b').textContent=!s?'-':rest?nums(ps,out,rest):sum?'모두 나감':'없음';
    l.querySelector('p').textContent=s?rest+'장 남음 / '+sum+'장':'';
  }
  $('ok').disabled=!pend.a&&!pend.c;
}
const title=s=>{const t=live(s)[0]?.[1].t??s.t;return ymd(t)+' '+hms(t).slice(0,5)};
function draw(){
  drawPad();
  const s=seen(),r=numbered(s),cur=now(),lastT=live(cur).pop()?.[1].t;
  $('old').hidden=!lastT||ymd(lastT)===ymd(Date.now());
  if(!$('old').hidden)$('old').firstElementChild.textContent=ymd(lastT)+' 행사에 이어서 기록합니다. 다른 행사라면 새로 시작하세요.';
  $('view').replaceChildren(...[...ses].reverse().map(x=>new Option(x===cur?'지금 행사':title(x),x.id)));
  $('view').hidden=ses.length<2;if(s)$('view').value=s.id;
  $('n').textContent=r.length+'건';
  $('sum').textContent=r.length?both(k=>all(s,k)&&T[k]+' '+used(s,k)+'장 나감'):'';
  $('empty').hidden=r.length>0;$('empty').textContent=s?'아직 기록이 없습니다.':'먼저 식권 설정에서 받은 장수를 적어 주세요.';
  for(const b of['xls','copy','clear'])$(b).disabled=!r.length;$('undo').disabled=!lastT;
  $('log').replaceChildren(...r.slice(-200).reverse().map(x=>{
    const li=document.createElement('li'),b=document.createElement('button'),el=(t,c,cl='')=>Object.assign(document.createElement(t),{textContent:c,className:cl});
    b.append(el('b',hms(x.t)),el('span',count(x)),el('small',x.i+'번째'),el('small',nos(x),'no'));if(x.m)b.append(el('small',x.m,'memo'));b.onclick=()=>openRow(x.id);li.append(b);return li}));
  if(r.length>200)$('log').append(Object.assign(document.createElement('li'),{className:'hint',textContent:'최근 200건만 표시합니다. 엑셀에는 모두 들어갑니다.'}));
  $('sync').textContent=localOk?'기록은 이 기기의 브라우저에만 저장되며 다른 기기와 합쳐지지 않습니다. 방문 기록을 지우면 사라질 수 있으니 행사가 끝나면 엑셀로 저장해 두세요.':'이 브라우저에 저장할 수 없습니다. 닫기 전에 엑셀로 저장하세요.';
}
const save=()=>{keep('ses',ses);keep('rows',rows);draw()};

let ac;
function beep(){if(!$('snd').checked)return;try{ac??=new AudioContext();
  const go=()=>{const t=ac.currentTime+.01;for(const[f,d]of[[1046,0],[1568,.08]]){const o=ac.createOscillator(),g=ac.createGain();o.type='triangle';o.frequency.value=f;g.gain.setValueAtTime(.0001,t+d);g.gain.exponentialRampToValueAtTime(.5,t+d+.008);g.gain.exponentialRampToValueAtTime(.0001,t+d+.16);o.connect(g).connect(ac.destination);o.start(t+d);o.stop(t+d+.18)}};
  ac.state==='running'?go():ac.resume().then(go).catch(()=>{})}catch{}}
const flash=b=>{b.classList.add('on');setTimeout(()=>b.classList.remove('on'),120)};

function tap(k){
  const s=now();if(!s)return openSet(true);
  if(used(s,k)+pend[k]>=all(s,k))return tell(T[k]+' 식권이 더 없습니다\n더 받았다면 추가 식권 받기를 누르세요');
  pend[k]++;drawPad()}
function commit(){
  const s=now();if(!s||!pend.a&&!pend.c)return;
  const id=uid();rows[id]={t:Date.now(),e:s.id,a:pend.a,c:pend.c};pend.a=pend.c=0;view=s.id;save();
  const r=numbered(s).find(x=>x.id===id);tell(count(r)+' · '+hms(r.t)+' 기록됨\n'+nos(r));beep();say('')}
for(const k of K){$('k'+k).onclick=()=>tap(k);$('m'+k).onclick=()=>{if(pend[k])pend[k]--;drawPad()}}
$('ok').onclick=commit;
addEventListener('keydown',e=>{
  // 다른 버튼에 탭 키로 가 있을 때의 엔터는 그 버튼 몫으로 둔다
  if(document.querySelector('dialog[open]')||e.ctrlKey||e.metaKey||e.altKey||e.target.matches?.('select'))return;
  const k={Digit1:'a',Numpad1:'a',Digit2:'c',Numpad2:'c'}[e.code]||{1:'a',2:'c'}[e.key];
  if(k){e.preventDefault();if(!e.repeat){flash($('k'+k));tap(k)}}
  else if(e.key==='Enter'&&document.activeElement===document.body){e.preventDefault();if(!e.repeat&&!$('ok').disabled){flash($('ok'));commit()}}
});
// 손으로 누른 버튼에 포커스가 남으면 다음 엔터가 그 버튼을 또 누른다. 그래서 포커스를 뗀다
addEventListener('click',e=>{if(e.detail)e.target.closest?.('button')?.blur()});
for(const d of document.querySelectorAll('dialog'))d.addEventListener('close',()=>document.activeElement?.blur());

/** 0 이상의 정수. 아니면 NaN */
const int=(i,f)=>{const v=$(i).value.trim();return $(i).validity.badInput?NaN:v===''?f:/^\d+$/.test(v)?Number(v):NaN};
const field=(name,id,v)=>{const l=document.createElement('label'),i=Object.assign(document.createElement('input'),{id,type:'number',inputMode:'numeric',min:0,step:1,value:v});l.append(name,i);return l};
/** 설정 창에 적힌 대로의 묶음들. 처음 것 다음에 추가로 받은 것들 */
const typed=k=>[{n:int(k+'n',0),s:int(k+'s',1)},...(making?[]:now()[k].x||[]).map((p,i)=>({n:int(k+'n'+i,0),s:int(k+'s'+i,p.s),t:p.t}))];
const wrong=ps=>ps.some(p=>Number.isNaN(p.n)||Number.isNaN(p.s));
function openSet(fresh){
  const s=now();making=fresh||!s;
  $('st').textContent=making?'새 행사 시작':'식권 설정';$('ss').textContent=making?'시작':'저장';$('sn').hidden=making;
  $('sh').textContent=making?(s?'지금까지의 기록은 그대로 남고, 새 식권으로 처음부터 셉니다.':'시작하기 전에 받은 식권 장수를 적어 주세요.'):[live(s).length&&'시작 번호를 바꾸면 이미 기록한 번호도 함께 바뀝니다.',K.some(k=>s[k].x?.length)&&'추가로 받은 식권은 0장으로 고치면 지워집니다.'].filter(Boolean).join(' ');
  for(const k of K){$(k+'n').value=making?'':s[k].n;$(k+'s').value=making?1:s[k].s;
    $('ex'+k).replaceChildren(...(making?[]:s[k].x||[]).flatMap((p,i)=>[field('추가 '+(i+1)+' 장수',k+'n'+i,p.n),field('시작 번호',k+'s'+i,p.s)]))}
  $('se').textContent='';preview();if(!$('sd').open)$('sd').showModal();if(making)$('an').focus()}
const list=ps=>{ps=ps.filter(p=>p.n>0);return !wrong(ps)&&total(ps)?nums(ps,0,total(ps))+' ('+total(ps)+'장)':'0장'};
function preview(){for(const k of K)$(k+'p').textContent=list(typed(k))}
$('sf').oninput=preview;
$('sf').onsubmit=e=>{
  e.preventDefault();const v={},s=now(),err=t=>{$('se').textContent=t};
  for(const k of K){const ps=typed(k);if(wrong(ps))return err(T[k]+' 칸에는 숫자만 적어 주세요.');
    v[k]={...ps[0],x:ps.slice(1).filter(p=>p.n)};
    const u=making?0:used(s,k);if(total(ps)<u)return err(T[k]+' 식권이 이미 '+u+'장 나갔습니다. 모두 '+u+'장 이상이 되게 적어 주세요.')}
  if(!v.a.n&&!v.c.n&&!v.a.x.length&&!v.c.x.length)return err('받은 식권 장수를 적어 주세요.');
  if(making){
    if(s&&!live(s).length)ses.pop();
    ses.push({id:uid(),t:Date.now(),...v});pend.a=pend.c=0;view=now().id;tell('장수만큼 누르고 확인을 누르세요')}
  else{Object.assign(s,v);clamp();tell('식권 설정을 저장했습니다')}
  $('sd').close();save()};
$('set').onclick=()=>openSet(false);$('sn').onclick=$('oldnew').onclick=()=>openSet(true);$('sx').onclick=()=>$('sd').close();

// 행사 중에 더 받은 식권. 번호가 앞의 것과 이어지지 않아도 된다
const more=k=>({n:int('m'+k+'n',0),s:int('m'+k+'s',1)});
function openMore(){const s=now();if(!s)return openSet(true);
  for(const k of K){const z=packs(s,k).at(-1);$('m'+k+'n').value='';$('m'+k+'s').value=z?z.s+z.n:s[k].s}
  $('me').textContent='';morePreview();$('md').showModal()}
function morePreview(){for(const k of K){const p=more(k),hit=p.n>0&&packs(now(),k).some(q=>p.s<q.s+q.n&&q.s<p.s+p.n);$('m'+k+'p').textContent=list([p])+(hit?' · 이미 받은 번호와 겹칩니다':'')}}
$('more').onclick=openMore;$('mf').oninput=morePreview;$('mx').onclick=()=>$('md').close();
$('mf').onsubmit=e=>{
  e.preventDefault();const s=now(),add={},err=t=>{$('me').textContent=t};
  for(const k of K){add[k]=more(k);if(wrong([add[k]]))return err(T[k]+' 칸에는 숫자만 적어 주세요.')}
  if(!add.a.n&&!add.c.n)return err('추가로 받은 장수를 적어 주세요.');
  for(const k of K)if(add[k].n)(s[k].x??=[]).push({...add[k],t:Date.now()});
  $('md').close();view=s.id;save();
  tell(both(k=>add[k].n&&T[k]+' '+add[k].n+'장')+' 추가했습니다\n'+both(k=>add[k].n&&T[k]+' '+span(add[k].s,add[k].n)))};

function openRow(id){const v=rows[id];if(!v)return;editRow=id;$('rt').textContent=ymd(v.t)+' '+hms(v.t);$('rm').value=v.m||'';$('ra').value=v.a;$('rc').value=v.c;$('re').textContent='';$('rd').showModal()}
$('rx').onclick=()=>$('rd').close();
$('rf').onsubmit=e=>{
  e.preventDefault();const v=rows[editRow],s=v&&ses.find(x=>x.id===v.e),err=t=>{$('re').textContent=t};if(!s)return $('rd').close();
  const n={a:int('ra',0),c:int('rc',0)},m=$('rm').value.replace(/\s+/g,' ').trim();
  for(const k of K){if(Number.isNaN(n[k]))return err(T[k]+' 칸에는 숫자만 적어 주세요.');
    const max=all(s,k)-used(s,k)+v[k]-(s===now()?pend[k]:0);if(n[k]>max)return err(T[k]+' 식권이 모자랍니다. '+max+'장까지 적을 수 있습니다.')}
  if(!n.a&&!n.c)return err('둘 다 0장이면 기록 삭제를 눌러 주세요.');
  rows[editRow]={...v,...n,m};$('rd').close();save();say('저장했습니다.')};
$('rr').onclick=()=>{delete rows[editRow];$('rd').close();save();say('기록을 삭제했습니다.')};
$('undo').onclick=()=>{const l=live(now()).pop();if(!l)return;delete rows[l[0]];view=now().id;save();say(count(l[1])+' · '+hms(l[1].t)+' 기록을 취소했습니다.');tell('마지막 기록을 취소했습니다')};
$('clear').onclick=()=>{$('ct').textContent='지금 보이는 기록 '+live(seen()).length+'건을 삭제합니다. 되돌릴 수 없으니 먼저 엑셀로 저장해 두세요.';$('cd').showModal()};
$('cx').onclick=()=>$('cd').close();
$('cy').onclick=()=>{const s=seen();for(const[id]of live(s))delete rows[id];if(s!==now())ses=ses.filter(x=>x!==s);view='';$('cd').close();save();say('삭제했습니다.')};
$('view').onchange=e=>{view=e.target.value;e.target.blur();draw();say('')};
$('snd').checked=load('snd',true);$('snd').onchange=e=>{keep('snd',e.target.checked);e.target.blur();beep()};

const HEAD=['번호','입력시각','대인','소인','대인 번호','소인 번호','메모'];
function book(){
  const s=seen(),r=numbered(s),ser=t=>(Math.floor(t/1000)*1000-new Date(t).getTimezoneOffset()*6e4)/864e5+25569;
  const N=(v,z)=>({t:'n',v,z}),S=v=>({t:'s',v:String(v)}),wb=XLSX.utils.book_new();
  const ws=XLSX.utils.aoa_to_sheet([HEAD.map(S),...r.map(x=>[N(x.i),N(ser(x.t),'yyyy-mm-dd hh:mm:ss'),N(x.a),N(x.c),S(x.no.a),S(x.no.c),S(x.m||'')])]);
  ws['!cols']=[7,20,7,7,16,16,24].map(wch=>({wch}));ws['!autofilter']={ref:'A1:G'+(r.length+1)};
  XLSX.utils.book_append_sheet(wb,ws,'기록');
  const w2=XLSX.utils.aoa_to_sheet([['구분','받은 장수','받은 번호','나간 장수','나간 번호','남은 장수','남은 번호'].map(S),
    ...K.map(k=>{const ps=packs(s,k),n=total(ps),u=used(s,k);return[S(T[k]),N(n),S(nums(ps,0,n)),N(u),S(nums(ps,0,u)),N(n-u),S(nums(ps,u,n-u))]})]);
  w2['!cols']=[8,11,24,11,24,11,24].map(wch=>({wch}));XLSX.utils.book_append_sheet(wb,w2,'요약');
  const w3=XLSX.utils.aoa_to_sheet([['구분','받은 때','장수','번호'].map(S),...K.flatMap(k=>packs(s,k).map(p=>[S(T[k]),N(ser(p.t),'yyyy-mm-dd hh:mm:ss'),N(p.n),S(span(p.s,p.n))]))]);
  w3['!cols']=[8,20,8,18].map(wch=>({wch}));XLSX.utils.book_append_sheet(wb,w3,'받은 식권');
  return XLSX.write(wb,{type:'array',bookType:'xlsx'})}
$('xls').onclick=async()=>{
  if(!window.XLSX)return say('엑셀 기능을 불러오지 못했습니다. 인터넷 연결을 확인하고 페이지를 새로 열어 주세요.');
  const name='식권접수_'+title(seen()).replace(' ','_').replace(':','')+'.xlsx';
  const f=new File([book()],name,{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  if(matchMedia('(pointer:coarse)').matches&&navigator.canShare?.({files:[f]})){
    try{await navigator.share({files:[f]});return say('엑셀 파일을 내보냈습니다.')}catch(x){if(x.name==='AbortError')return say('저장을 취소했습니다.')}}
  const a=document.createElement('a');a.href=URL.createObjectURL(f);a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);say('엑셀 파일을 내려받았습니다.')};
$('copy').onclick=async()=>{
  const t=[HEAD.join('\t'),...numbered(seen()).map(x=>[x.i,ymd(x.t)+' '+hms(x.t),x.a,x.c,x.no.a,x.no.c,x.m||''].join('\t'))].join('\n');
  try{await navigator.clipboard.writeText(t);say('복사했습니다. 엑셀에 붙여넣으세요.')}catch{say('복사하지 못했습니다.')}};

// 같은 브라우저의 다른 탭에서 바뀌면 따라간다. 안 그러면 나중에 저장한 탭이 앞의 기록을 지운다
addEventListener('storage',e=>{if(e.key&&!e.key.startsWith('ticket:'))return;ses=load('ses',[]);rows=load('rows',{});clamp();draw()});
try{Object.assign(pend,JSON.parse(sessionStorage.getItem('ticket:pend')))}catch{}
clamp();draw();if(!now())openSet(true);
// 뒤로 가기로 돌아오면 화면이 그대로 되살아나는데, 그사이 바뀐 기록이 있으면 다시 읽는다
addEventListener('pageshow',e=>{if(e.persisted){ses=load('ses',[]);rows=load('rows',{});clamp();draw()}});
// 주아체는 1만 폭이 좁아 시계가 매초 흔들린다. 숫자마다 같은 폭의 칸에 넣는다
const tick=()=>{const t=hms(Date.now());if($('clock').textContent!==t)$('clock').replaceChildren(...[...t].map(x=>x===':'?x:Object.assign(document.createElement('i'),{textContent:x})))};tick();setInterval(tick,250);
let today=ymd(Date.now());setInterval(()=>{if(ymd(Date.now())!==today){today=ymd(Date.now());draw()}},5000);
let wl;const wake=async()=>{try{if(!wl||wl.released)wl=await navigator.wakeLock.request('screen')}catch{}};
addEventListener('pointerdown',()=>{wake();try{if($('snd').checked){ac??=new AudioContext();if(ac.state!=='running')ac.resume()}}catch{}});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)wake()});
navigator.storage?.persist?.().catch(()=>{});
}
