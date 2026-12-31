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
// rows: 기록 id -> {t:시각, e:행사 id, a:대인 장수, c:소인 장수, m:짧은 메모(없을 수 있음)}. 회수한 기록은 a, c가 0이고 r:{a:{n:장수, s:첫 번호}, c:…}가 있다. 번호는 저장하지 않고 늘 앞에서부터 다시 센다
let ses=load('ses',[]),rows=load('rows',{}),view='',editRow='',making=false;
const T={a:'대인',c:'소인'},K=['a','c'],pend={a:0,c:0};
const now=()=>ses[ses.length-1],seen=()=>ses.find(s=>s.id===view)||now();
const live=s=>s?Object.entries(rows).filter(r=>r[1].e===s.id).sort((x,y)=>x[1].t-y[1].t||(x[0]<y[0]?-1:1)):[];
const span=(from,n)=>n<1?'':n===1?from+'번':from+'~'+(from+n-1)+'번';
/** 받은 묶음들. 처음 받은 것부터 받은 순서대로 나간다 */
const packs=(s,k)=>[{n:s[k].n,s:s[k].s,t:s.t},...(s[k].x||[])].filter(p=>p.n>0);
const total=ps=>ps.reduce((n,p)=>n+p.n,0);
/** 자리([몇 장째부터, 몇 장]의 목록)를 식권 번호로. 이어지면 한 덩어리로, 떨어져 있으면 쉼표로 나눠 적는다 */
const nums=(ps,...segs)=>{const r=[];
  for(const[from,n]of segs){let off=0;for(const p of ps){const lo=Math.max(from,off),hi=Math.min(from+n,off+p.n);
    if(lo<hi){const a=p.s+lo-off,z=r.at(-1);if(z&&z.s+z.n===a)z.n+=hi-lo;else r.push({s:a,n:hi-lo})}off+=p.n}}
  return r.map(p=>span(p.s,p.n)).join(', ')};
const at=(ps,l)=>nums(ps,...l.map(p=>[p,1]));
const both=f=>K.map(f).filter(Boolean).join(' · ');
/** 기록을 처음부터 시간순으로 따라가 지금 상태를 센다. 회수한 식권은 pool에 모였다가 다음 배부 때 먼저 나간다.
 * 식권은 번호가 아니라 '받은 것 중 몇 장째'(자리)로 센다. 묶음끼리 번호가 겹쳐도 헷갈리지 않게 하려는 것
 * k별: ps 묶음, sum 받은 장수, next 다음에 나갈 자리, pool 회수한 자리, out 나가 있는 자리, rest 남은 장수, back 회수한 장수, over 받은 것보다 많이 나갔는지 */
const replay=s=>{const st={list:[]};
  for(const k of K){const ps=s?packs(s,k):[];st[k]={ps,sum:total(ps),next:0,pool:[],out:new Set(),back:0}}
  live(s).forEach(([id,v],i)=>{const x={id,i:i+1,...v,no:{},show:{},got:{},bad:[]};st.list.push(x);
    for(const k of K){const q=st[k];
      if(v.r){const got=[];for(let j=0,b=v.r[k];b&&j<b.n;j++){const p=where(q,b.s+j);if(p<0)x.bad.push(b.s+j+'번');else{q.out.delete(p);q.pool.push(p);got.push(p)}}
        q.pool.sort((m,n)=>m-n);q.back+=x.got[k]=got.length;x.no[k]=x.show[k]=at(q.ps,got)}
      else{const t=take(q,v[k]);x.no[k]=at(q.ps,[...t.old,...t.fresh]);x.show[k]=t.text;q.pool.splice(0,t.old.length);q.next+=t.fresh.length;for(const p of[...t.old,...t.fresh])q.out.add(p)}}});
  for(const k of K){const q=st[k];q.rest=q.sum-q.next+q.pool.length;q.over=q.next>q.sum}
  return st};
/** 그 번호의 식권이 나가 있으면 자리, 아니면 -1 */
const where=(q,x)=>{let off=0;for(const p of q.ps){if(x>=p.s&&x<p.s+p.n&&q.out.has(off+x-p.s))return off+x-p.s;off+=p.n}return -1};
/** 지금 n장을 드리면 나갈 식권. 회수한 것(old) 먼저, 모자라면 번호대로(fresh) */
const take=(q,n)=>{const old=q.pool.slice(0,n),fresh=Array.from({length:n-old.length},(_,i)=>q.next+i);
  return{old,fresh,text:[old.length&&'회수 '+at(q.ps,old),fresh.length&&at(q.ps,fresh)].filter(Boolean).join(' + ')}};
const nos=r=>both(k=>r.show[k]&&T[k]+' '+r.show[k]);
const count=v=>v.r?'회수 '+both(k=>v.r[k]&&T[k]+' '+v.r[k].n):both(k=>v[k]&&T[k]+' '+v[k]);
/** 바꿔 보고, 받은 것보다 많이 나간 것이 되면 되돌린다 */
const attempt=(s,change,back)=>{change();const st=replay(s);if(st.a.over||st.c.over){back();return false}return true};
const say=t=>{$('msg').textContent=t},tell=t=>{$('last').textContent=t};

// 누르던 숫자는 교본을 보고 오거나 새로 고쳐도 남게 이 탭에만 적어 둔다
const clamp=()=>{const s=now(),st=replay(s);for(const k of K)pend[k]=s?Math.max(0,Math.min(pend[k]|0,st[k].rest)):0};
function drawPad(){
  try{sessionStorage.setItem('ticket:pend',JSON.stringify(pend))}catch{}
  const s=now(),st=replay(s);
  for(const k of K){
    const n=pend[k],q=st[k],b=$('k'+k),sm=b.querySelector('small');
    b.querySelector('b').textContent=n;
    sm.textContent=!s?'':n?take(q,n).text:q.rest?'다음 '+take(q,1).text:q.sum?'모두 나감':'식권 없음';
    sm.className=q.pool.length?'re':'';
    b.classList.toggle('zero',!n);b.classList.toggle('big',n>99);b.classList.toggle('none',!!s&&!q.rest);
    $('m'+k).disabled=!n;
    const l=$('l'+k);
    l.querySelector('b').textContent=!s?'-':q.rest?nums(q.ps,...q.pool.map(p=>[p,1]),[q.next,q.sum-q.next]):q.sum?'모두 나감':'없음';
    l.querySelector('p').textContent=s?q.rest+'장 남음 / '+q.sum+'장'+(q.pool.length?' (회수 '+q.pool.length+'장 포함)':''):'';
  }
  $('ok').disabled=!pend.a&&!pend.c;$('back').disabled=!st.a.out.size&&!st.c.out.size;
  // 회수가 한 번이라도 있었던 행사에서는 알림 줄을 계속 둔다. 다 나갔을 때 줄이 사라지면 버튼 자리가 움직여 잘못 누르기 쉽다
  const has=st.a.back+st.c.back>0,wait=both(k=>st[k].pool.length&&T[k]+' '+at(st[k].ps,st[k].pool)),next=both(k=>st[k].next<st[k].sum&&T[k]+' '+nums(st[k].ps,[st[k].next,1]));
  $('first').hidden=!has;$('first').className=wait?'wait':'';
  const[h,d]=wait?['회수식권을 먼저 드리세요',wait]:['회수식권은 다 드렸습니다. 이제 번호대로 드리세요',next?'다음 '+next:'남은 식권이 없습니다'];
  if($('first').textContent!==h+d){$('first').children[0].textContent=h;$('first').children[1].textContent=d}
}
const title=s=>{const t=live(s)[0]?.[1].t??s.t;return ymd(t)+' '+hms(t).slice(0,5)};
function draw(){
  drawPad();
  const s=seen(),st=replay(s),r=st.list,cur=now(),lastT=live(cur).pop()?.[1].t;
  $('old').hidden=!lastT||ymd(lastT)===ymd(Date.now());
  if(!$('old').hidden)$('old').firstElementChild.textContent=ymd(lastT)+' 행사에 이어서 기록합니다. 다른 행사라면 새로 시작하세요.';
  $('view').replaceChildren(...[...ses].reverse().map(x=>new Option(x===cur?'지금 행사':title(x),x.id)));
  $('view').hidden=ses.length<2;if(s)$('view').value=s.id;
  $('n').textContent=r.length+'건';
  $('sum').textContent=r.length?both(k=>st[k].sum&&T[k]+' '+st[k].out.size+'장 나감'+(st[k].back?' (회수 '+st[k].back+'장 뺌)':'')):'';
  $('empty').hidden=r.length>0;$('empty').textContent=s?'아직 기록이 없습니다.':'먼저 식권 설정에서 받은 장수를 적어 주세요.';
  for(const b of['xls','copy','clear'])$(b).disabled=!r.length;$('undo').disabled=!lastT;
  $('log').replaceChildren(...r.slice(-200).reverse().map(x=>{
    const li=document.createElement('li'),b=document.createElement('button'),el=(t,c,cl='')=>Object.assign(document.createElement(t),{textContent:c,className:cl});
    b.append(el('b',hms(x.t)),el('span',count(x)),el('small',x.i+'번째'),el('small',nos(x),'no'));if(x.r)b.className='ret';if(x.bad.length)b.append(el('small',x.bad.join(', ')+'은 나가 있지 않은 번호라 세지 않았습니다','bad'));if(x.m)b.append(el('small',x.m,'memo'));b.onclick=()=>openRow(x.id);li.append(b);return li}));
  if(r.length>200)$('log').append(Object.assign(document.createElement('li'),{className:'hint',textContent:'최근 200건만 표시합니다. 엑셀에는 모두 들어갑니다.'}));
  $('sync').textContent=localOk?'기록은 이 기기의 브라우저에만 저장되며 다른 기기와 합쳐지지 않습니다. 방문 기록을 지우면 사라질 수 있으니 행사가 끝나면 엑셀로 저장해 두세요.':'이 브라우저에 저장할 수 없습니다. 닫기 전에 엑셀로 저장하세요.';
}
const save=()=>{clamp();keep('ses',ses);keep('rows',rows);draw()};

let ac;
function beep(){if(!$('snd').checked)return;try{ac??=new AudioContext();
  const go=()=>{const t=ac.currentTime+.01;for(const[f,d]of[[1046,0],[1568,.08]]){const o=ac.createOscillator(),g=ac.createGain();o.type='triangle';o.frequency.value=f;g.gain.setValueAtTime(.0001,t+d);g.gain.exponentialRampToValueAtTime(.5,t+d+.008);g.gain.exponentialRampToValueAtTime(.0001,t+d+.16);o.connect(g).connect(ac.destination);o.start(t+d);o.stop(t+d+.18)}};
  ac.state==='running'?go():ac.resume().then(go).catch(()=>{})}catch{}}
const flash=b=>{b.classList.add('on');setTimeout(()=>b.classList.remove('on'),120)};

function tap(k){
  const s=now();if(!s)return openSet(true);
  if(pend[k]>=replay(s)[k].rest)return tell(T[k]+' 식권이 더 없습니다\n더 받았다면 추가 식권 받기를 누르세요');
  pend[k]++;drawPad()}
function commit(){
  const s=now();if(!s||!pend.a&&!pend.c)return;
  const id=uid();rows[id]={t:Date.now(),e:s.id,a:pend.a,c:pend.c};pend.a=pend.c=0;view=s.id;save();
  const r=replay(s).list.find(x=>x.id===id);tell(count(r)+' · '+hms(r.t)+' 기록됨\n'+nos(r));beep();say('')}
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
const list=ps=>{ps=ps.filter(p=>p.n>0);return !wrong(ps)&&total(ps)?nums(ps,[0,total(ps)])+' ('+total(ps)+'장)':'0장'};
function preview(){for(const k of K)$(k+'p').textContent=list(typed(k))}
$('sf').oninput=preview;
$('sf').onsubmit=e=>{
  e.preventDefault();const v={},s=now(),err=t=>{$('se').textContent=t};
  for(const k of K){const ps=typed(k);if(wrong(ps))return err(T[k]+' 칸에는 숫자만 적어 주세요.');
    v[k]={...ps[0],x:ps.slice(1).filter(p=>p.n)};
    const u=making?0:replay(s)[k].next;if(total(ps)<u)return err(T[k]+' 식권이 이미 '+u+'장 나갔습니다. 모두 '+u+'장 이상이 되게 적어 주세요.')}
  if(!v.a.n&&!v.c.n&&!v.a.x.length&&!v.c.x.length)return err('받은 식권 장수를 적어 주세요.');
  if(making){
    if(s&&!live(s).length)ses.pop();
    ses.push({id:uid(),t:Date.now(),...v});pend.a=pend.c=0;view=now().id;tell('장수만큼 누르고 확인을 누르세요')}
  else{const was={a:s.a,c:s.c};if(!attempt(s,()=>Object.assign(s,v),()=>Object.assign(s,was)))return err('이렇게 고치면 이미 나간 식권보다 받은 식권이 적어집니다. 번호와 장수를 확인해 주세요.');tell('식권 설정을 저장했습니다')}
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
  tell(both(k=>add[k].n&&T[k]+' '+add[k].n+'장')+' 추가했습니다\n'+both(k=>add[k].n&&T[k]+' '+span(add[k].s,add[k].n)));scrollTo(0,0)};

// 손님이 돌려준 식권. 번호를 적어 두면 다음 배부 때 먼저 나간다
const gave=k=>{const s=$('b'+k+'s').value.trim();return{n:int('b'+k+'n',s?1:0),s:int('b'+k+'s',-1)}};
const missing=(q,p)=>{for(let j=0;j<p.n;j++)if(where(q,p.s+j)<0)return p.s+j};
function openBack(){if(!now())return openSet(true);$('bf').reset();$('be').textContent='';backPreview();$('bd').showModal();$('bas').focus()}
function backPreview(){const st=replay(now());for(const k of K){const p=gave(k),x=!wrong([p])&&p.s>=0?missing(st[k],p):undefined;
  $('b'+k+'p').textContent=wrong([p])||p.s<0||!p.n?'0장':x===undefined?span(p.s,p.n)+' ('+p.n+'장)':x+'번은 지금 나가 있는 번호가 아닙니다'}}
$('back').onclick=openBack;$('bf').oninput=backPreview;$('bx').onclick=()=>$('bd').close();
$('bf').onsubmit=e=>{
  e.preventDefault();const s=now(),st=replay(s),r={},err=t=>{$('be').textContent=t};
  for(const k of K){const p=gave(k);if(wrong([p]))return err(T[k]+' 칸에는 숫자만 적어 주세요.');
    if(p.n&&p.s<0)return err(T[k]+' 식권에 적힌 번호를 적어 주세요.');if(!p.n)continue;
    const x=missing(st[k],p);if(x!==undefined)return err(T[k]+' '+x+'번은 지금 나가 있는 번호가 아닙니다. 식권에 적힌 번호를 확인해 주세요.');r[k]=p}
  if(!r.a&&!r.c)return err('돌려받은 식권 번호를 적어 주세요.');
  const id=uid();rows[id]={t:Date.now(),e:s.id,a:0,c:0,r};$('bd').close();view=s.id;save();
  tell(both(k=>r[k]&&T[k]+' '+span(r[k].s,r[k].n))+' 회수했습니다\n다음 분께 먼저 드리세요');scrollTo(0,0);beep();say('')};

// 고쳐 적기 시작하면 앞의 잘못 안내는 지운다
for(const[f,e]of[['sf','se'],['mf','me'],['bf','be'],['rf','re']])$(f).addEventListener('input',()=>{$(e).textContent=''});

function openRow(id){const v=rows[id];if(!v)return;editRow=id;$('rt').textContent=ymd(v.t)+' '+hms(v.t);$('rm').value=v.m||'';$('ra').value=v.a;$('rc').value=v.c;$('rh').textContent=v.r?'회수 기록':'기록 수정';$('rg').textContent=v.r?'회수한 번호가 틀렸다면 기록을 삭제하고 다시 회수해 주세요.':'장수를 고치거나 기록을 삭제하면 그 뒤 기록의 번호도 다시 매겨집니다.';$('r2').hidden=!!v.r;$('re').textContent='';$('rd').showModal()}
$('rx').onclick=()=>$('rd').close();
$('rf').onsubmit=e=>{
  e.preventDefault();const v=rows[editRow],s=v&&ses.find(x=>x.id===v.e),err=t=>{$('re').textContent=t};if(!s)return $('rd').close();
  const n={a:int('ra',0),c:int('rc',0)},m=$('rm').value.replace(/\s+/g,' ').trim();
  if(v.r){rows[editRow]={...v,m};$('rd').close();save();return say('저장했습니다.')}
  const st=replay(s);
  for(const k of K){if(Number.isNaN(n[k]))return err(T[k]+' 칸에는 숫자만 적어 주세요.');
    const max=st[k].rest+v[k]-(s===now()?pend[k]:0);if(n[k]>max)return err(T[k]+' 식권이 모자랍니다. '+max+'장까지 적을 수 있습니다.')}
  if(!n.a&&!n.c)return err('둘 다 0장이면 기록 삭제를 눌러 주세요.');
  if(!attempt(s,()=>{rows[editRow]={...v,...n,m}},()=>{rows[editRow]=v}))return err('이렇게 고치면 뒤의 기록에서 식권이 모자랍니다. 회수 기록을 확인해 주세요.');$('rd').close();save();say('저장했습니다.')};
$('rr').onclick=()=>{const v=rows[editRow],s=v&&ses.find(x=>x.id===v.e);
  if(s&&!attempt(s,()=>{delete rows[editRow]},()=>{rows[editRow]=v}))return $('re').textContent='이 기록을 지우면 뒤의 기록에서 식권이 모자랍니다. 뒤의 기록을 먼저 고쳐 주세요.';
  $('rd').close();save();say('기록을 삭제했습니다.')};
$('undo').onclick=()=>{const l=live(now()).pop();if(!l)return;delete rows[l[0]];view=now().id;save();say(count(l[1])+' · '+hms(l[1].t)+' 기록을 취소했습니다.');tell('마지막 기록을 취소했습니다')};
$('clear').onclick=()=>{$('ct').textContent='지금 보이는 기록 '+live(seen()).length+'건을 삭제합니다. 되돌릴 수 없으니 먼저 엑셀로 저장해 두세요.';$('cd').showModal()};
$('cx').onclick=()=>$('cd').close();
$('cy').onclick=()=>{const s=seen();for(const[id]of live(s))delete rows[id];if(s!==now())ses=ses.filter(x=>x!==s);view='';$('cd').close();save();say('삭제했습니다.')};
$('view').onchange=e=>{view=e.target.value;e.target.blur();draw();say('')};
$('snd').checked=load('snd',true);$('snd').onchange=e=>{keep('snd',e.target.checked);e.target.blur();beep()};

const HEAD=['번호','입력시각','구분','대인','소인','대인 번호','소인 번호','메모'];
// 회수한 장수는 빼기로 적어서, 칸을 더하면 실제로 나가 있는 장수가 되게 한다
const net=(x,k)=>x.r?-x.got[k]||0:x[k];
function book(){
  const s=seen(),st=replay(s),r=st.list,ser=t=>(Math.floor(t/1000)*1000-new Date(t).getTimezoneOffset()*6e4)/864e5+25569;
  const N=(v,z)=>({t:'n',v,z}),S=v=>({t:'s',v:String(v)}),wb=XLSX.utils.book_new();
  const ws=XLSX.utils.aoa_to_sheet([HEAD.map(S),...r.map(x=>[N(x.i),N(ser(x.t),'yyyy-mm-dd hh:mm:ss'),S(x.r?'회수':'배부'),N(net(x,'a')),N(net(x,'c')),S(x.no.a),S(x.no.c),S(x.m||'')])]);
  ws['!cols']=[7,20,7,7,7,18,18,24].map(wch=>({wch}));ws['!autofilter']={ref:'A1:H'+(r.length+1)};
  XLSX.utils.book_append_sheet(wb,ws,'기록');
  const w2=XLSX.utils.aoa_to_sheet([['구분','받은 장수','받은 번호','나간 장수','나간 번호','회수한 장수','남은 장수','남은 번호'].map(S),
    ...K.map(k=>{const q=st[k];return[S(T[k]),N(q.sum),S(nums(q.ps,[0,q.sum])),N(q.out.size),S(at(q.ps,[...q.out].sort((m,n)=>m-n))),N(q.back),N(q.rest),S(nums(q.ps,...q.pool.map(p=>[p,1]),[q.next,q.sum-q.next]))]})]);
  w2['!cols']=[8,11,24,11,24,12,11,24].map(wch=>({wch}));XLSX.utils.book_append_sheet(wb,w2,'요약');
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
  const t=[HEAD.join('\t'),...replay(seen()).list.map(x=>[x.i,ymd(x.t)+' '+hms(x.t),x.r?'회수':'배부',net(x,'a'),net(x,'c'),x.no.a,x.no.c,x.m||''].join('\t'))].join('\n');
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
