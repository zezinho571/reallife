const $=(s,e=document)=>e.querySelector(s),$$=(s,e=document)=>[...e.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const sb=supabase.createClient(SUPABASE_URL,SUPABASE_KEY);
const S={me:null,profs:new Map(),fr:[],missions:[],place:null,draft:{},flt:'in',rs:[]};
let map,mLayer,sel,lastReq=0;const cache=new Map();
const name=id=>S.profs.get(id)?.username||'?';
const av=(id,c='')=>{const p=S.profs.get(id);return p?.avatar_url?`<img class="av ${c}" src="${esc(p.avatar_url)}" alt="">`:`<span class="av ${c}">${esc((p?.username||'?')[0].toUpperCase())}</span>`};
const friends=()=>S.fr.filter(x=>x.status==='accepted').map(x=>x.requester===S.me?x.addressee:x.requester);
const seen=()=>new Date(localStorage.getItem('seen')||0);
const msg=t=>{const e=$('#snack');e.textContent=t;e.classList.add('show');clearTimeout(e._t);e._t=setTimeout(()=>e.classList.remove('show'),3500)};
const sheet=h=>{$('#sp').innerHTML=h;$('#sh').hidden=false};const closeSheet=()=>{$('#sh').hidden=true};
const heart=m=>`<p class="heart"><i>❤</i> @${esc(name(m.recipient))} vai gostar disso</p>`;

/* ---------- AUTH ---------- */
let signup=false;
$$('.tabs button').forEach(b=>b.onclick=()=>{signup=b.dataset.t==='up';$$('.tabs button').forEach(x=>x.classList.toggle('on',x===b));$('#a-user').hidden=!signup;$('#a-go').textContent=signup?'Criar conta':'Entrar'});
$('#a-go').onclick=async()=>{
  const u=$('#a-user').value.trim(),email=$('#a-mail').value.trim(),password=$('#a-pw').value,err=$('#a-err'),btn=$('#a-go');err.textContent='';
  if(signup&&!/^[A-Za-z0-9_]{3,20}$/.test(u))return err.textContent='Usuário: 3 a 20 letras, números ou _';
  btn.disabled=true;
  const r=signup?await sb.auth.signUp({email,password,options:{data:{username:u}}}):await sb.auth.signInWithPassword({email,password});
  btn.disabled=false;
  if(r.error)return err.textContent=/duplicate|already|Database error/i.test(r.error.message)?'Usuário ou e-mail já em uso.':r.error.message;
  if(!r.data.session)return err.textContent='Conta criada. Confirme o e-mail e depois entre.';
  enter(r.data.user);
};
async function enter(user){
  S.me=user.id;$('#auth').hidden=true;$('#app').hidden=false;$('nav').hidden=false;
  if(!map)initMap();
  await loadAll();renderAll();subscribe();go('map');
}

/* ---------- DADOS ---------- */
async function loadProfiles(ids){const need=ids.filter(i=>!S.profs.has(i));if(!need.length)return;const{data}=await sb.from('profiles').select('*').in('id',need);(data||[]).forEach(p=>S.profs.set(p.id,p))}
async function loadAll(){
  const[f,m]=await Promise.all([sb.from('friendships').select('*'),sb.from('missions').select('*').order('created_at',{ascending:false})]);
  if(f.error||m.error)return msg((f.error||m.error).message);
  S.fr=f.data;S.missions=m.data;
  const ids=new Set([S.me]);S.fr.forEach(x=>ids.add(x.requester).add(x.addressee));S.missions.forEach(x=>ids.add(x.creator).add(x.recipient));
  await loadProfiles([...ids]);
}
const refresh=async()=>{await loadAll();renderAll()};
let ch;function subscribe(){
  if(ch)return;
  ch=sb.channel('rt')
   .on('postgres_changes',{event:'*',schema:'public',table:'missions'},async p=>{await refresh();if(p.eventType==='INSERT'&&p.new.recipient===S.me)notify(p.new)})
   .on('postgres_changes',{event:'*',schema:'public',table:'friendships'},refresh).subscribe();
}

/* ---------- NAVEGAÇÃO ---------- */
function go(v){
  $$('.view').forEach(e=>e.classList.toggle('on',e.id==='v-'+v));$$('nav button').forEach(b=>b.classList.toggle('on',b.dataset.id===v));
  if(v==='map')setTimeout(()=>map.invalidateSize(),60);
  if(v==='notifs'){renderNotifs();localStorage.setItem('seen',new Date().toISOString());badge()}
}
function renderAll(){renderMissions();renderFriends();renderNotifs();renderMe();pins();badge()}
function badge(){
  const n=S.missions.filter(m=>m.recipient===S.me&&new Date(m.created_at)>seen()).length,f=S.fr.filter(x=>x.status==='pending'&&x.addressee===S.me).length;
  $('#b-n').textContent=n||'';$('#b-f').textContent=f||'';
}

/* ---------- MISSÕES ---------- */
function mCard(m,isNew){
  return `<article class="mc ${m.status} ${isNew?'new':''}">${av(m.creator)}<div><h3>${esc(m.title)}</h3>${heart(m)}${m.description?`<p>${esc(m.description)}</p>`:''}
  <p><small>de @${esc(name(m.creator))} para @${esc(name(m.recipient))} · ${new Date(m.created_at).toLocaleDateString('pt-BR')}${m.status==='done'?' · ✔ concluída':''}</small></p>
  ${m.place?`<button class="lnk" data-a="loc" data-id="${m.id}">📍 ${esc(m.place)}</button>`:''}
  ${m.recipient===S.me&&m.status==='pending'?`<button class="btn" data-a="done" data-id="${m.id}">Concluir missão</button>`:''}</div></article>`;
}
const FLT={in:m=>m.recipient===S.me&&m.status==='pending',out:m=>m.creator===S.me,done:m=>m.status==='done',all:()=>true};
function renderMissions(){
  $$('.chips button').forEach(b=>b.classList.toggle('on',b.dataset.id===S.flt));
  const l=S.missions.filter(FLT[S.flt]);$('#ml').innerHTML=l.map(m=>mCard(m)).join('')||'<p class="empty">Nenhuma missão aqui ainda.</p>';
}
function renderNotifs(){
  const l=S.missions.filter(m=>m.recipient===S.me);
  $('#nl').innerHTML=l.map(m=>mCard(m,new Date(m.created_at)>seen())).join('')||'<p class="empty">Quando um amigo criar uma missão para você, ela aparece aqui.</p>';
}
function notify(m){
  const t=$('#toast');t.innerHTML=`${av(m.creator)}<div><b>${esc(m.title)}</b>${heart(m)}<small>${esc(m.description||'')}</small></div>`;
  t.classList.add('show');t.onclick=()=>{t.classList.remove('show');go('notifs')};clearTimeout(t._t);t._t=setTimeout(()=>t.classList.remove('show'),6500);navigator.vibrate?.(80);
}
async function finish(id){
  const{error}=await sb.from('missions').update({status:'done',done_at:new Date().toISOString()}).eq('id',id);
  error?msg(error.message):(msg('Missão concluída ❤'),refresh());
}
const saveDraft=()=>{S.draft={to:$('#m-to')?.value,t:$('#m-t')?.value,d:$('#m-d')?.value}};
function newMission(to){
  const fr=friends();if(!fr.length)return msg('Adicione um amigo para criar missões.');
  const d=S.draft;if(to)d.to=to;
  sheet(`<h2>Nova missão</h2><label>Para<select id="m-to">${fr.map(id=>`<option value="${id}" ${d.to===id?'selected':''}>@${esc(name(id))}</option>`).join('')}</select></label>
  <label>Título<input id="m-t" maxlength="60" placeholder="Comprei um café pro Zé" value="${esc(d.t||'')}"></label>
  <label>Descrição<textarea id="m-d" maxlength="300" placeholder="Café cappuccino">${esc(d.d||'')}</textarea></label>
  <div class="loc"><span>📍 ${S.place?esc(S.place.place):'Sem local'}</span><button class="ghost" data-a="pickloc">${S.place?'Trocar local':'Escolher no mapa'}</button>${S.place?'<button class="ghost" data-a="noloc">Remover local</button>':''}</div>
  <button class="btn" data-a="send">Criar missão</button>`);
}
async function sendMission(){
  const t=$('#m-t').value.trim();if(!t)return msg('Dê um título à missão.');
  const row={title:t,description:$('#m-d').value.trim()||null,creator:S.me,recipient:$('#m-to').value};
  if(S.place)Object.assign(row,{lat:S.place.lat,lng:S.place.lng,place:S.place.place});
  const{error}=await sb.from('missions').insert(row);if(error)return msg(error.message);
  S.draft={};S.place=null;$('#pc').hidden=true;sel&&map.removeLayer(sel);closeSheet();msg('Missão enviada ❤');refresh();
}

/* ---------- AMIGOS ---------- */
function renderFriends(){
  const rin=S.fr.filter(x=>x.status==='pending'&&x.addressee===S.me),fl=friends();
  $('#fq').innerHTML=rin.length?'<h3>Solicitações</h3>'+rin.map(x=>`<div class="fr">${av(x.requester)}<span>@${esc(name(x.requester))}</span><button class="btn" data-a="acc" data-id="${x.id}">Aceitar</button><button class="ghost" data-a="rej" data-id="${x.id}">Recusar</button></div>`).join(''):'';
  $('#fl').innerHTML='<h3>Seus amigos</h3>'+(fl.map(id=>`<button class="fr" data-a="prof" data-id="${id}">${av(id)}<span>@${esc(name(id))}</span></button>`).join('')||'<p class="empty">Busque um usuário acima para enviar uma solicitação.</p>');
}
$('#uf').onsubmit=async e=>{
  e.preventDefault();const q=$('#uq').value.trim().replace(/[%_,]/g,'');if(!q)return;
  const{data,error}=await sb.from('profiles').select('*').ilike('username',`%${q}%`).neq('id',S.me).limit(10);
  if(error)return msg(error.message);
  (data||[]).forEach(p=>S.profs.set(p.id,p));
  $('#ur').innerHTML=(data||[]).map(p=>{const f=S.fr.find(x=>x.requester===p.id||x.addressee===p.id);
    return `<div class="fr">${av(p.id)}<span>@${esc(p.username)}</span>${f?`<small>${f.status==='accepted'?'Amigos':'Pendente'}</small>`:`<button class="btn" data-a="add" data-id="${p.id}">Adicionar</button>`}</div>`}).join('')||'<p class="empty">Ninguém encontrado.</p>';
};
function profile(id){
  const n=S.missions.filter(m=>m.creator===id||m.recipient===id).length;
  sheet(`<div class="pf">${av(id,'big')}<h2>@${esc(name(id))}</h2><p class="mu">${n} missões entre vocês</p><button class="btn" data-a="new" data-id="${id}">Criar missão para @${esc(name(id))}</button></div>`);
}
function renderMe(){
  const c=S.missions.filter(m=>m.creator===S.me).length,d=S.missions.filter(m=>m.recipient===S.me&&m.status==='done').length;
  $('#me').innerHTML=`<div class="pf">${av(S.me,'big')}<h2>@${esc(name(S.me))}</h2><label class="btn">Trocar foto<input type="file" accept="image/*" id="ph" hidden></label>
  <p class="mu">${c} missões criadas · ${d} concluídas por você</p><button class="ghost" data-a="out">Sair</button></div>`;
  $('#ph').onchange=e=>e.target.files[0]&&upAvatar(e.target.files[0]);
}
async function upAvatar(file){
  try{
    const bmp=await createImageBitmap(file),s=Math.min(bmp.width,bmp.height),c=document.createElement('canvas');c.width=c.height=256;
    c.getContext('2d').drawImage(bmp,(bmp.width-s)/2,(bmp.height-s)/2,s,s,0,0,256,256);
    const blob=await new Promise(r=>c.toBlob(r,'image/jpeg',.85)),path=`${S.me}/${Date.now()}.jpg`;
    const up=await sb.storage.from('avatars').upload(path,blob,{contentType:'image/jpeg'});if(up.error)throw up.error;
    const url=sb.storage.from('avatars').getPublicUrl(path).data.publicUrl;
    const u=await sb.from('profiles').update({avatar_url:url}).eq('id',S.me);if(u.error)throw u.error;
    S.profs.get(S.me).avatar_url=url;renderAll();msg('Foto atualizada ❤');
  }catch(e){msg('Erro na foto: '+e.message)}
}

/* ---------- MAPA E BUSCA ---------- */
const VB='-51.30,-29.93,-51.01,-30.27'; // esquerda,topo,direita,base (Porto Alegre)
function initMap(){
  map=L.map('map',{zoomControl:false,center:[-30.0346,-51.2177],zoom:13,minZoom:10});
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}).addTo(map);
  L.control.zoom({position:'bottomright',zoomInTitle:'Aproximar',zoomOutTitle:'Afastar'}).addTo(map);
  mLayer=L.layerGroup().addTo(map);map.on('click',e=>pick(e.latlng.lat,e.latlng.lng));
}
function pins(){
  mLayer.clearLayers();
  S.missions.filter(m=>m.lat!=null).forEach(m=>L.marker([m.lat,m.lng],{icon:L.divIcon({className:'',html:`<div class="pin ${m.status}"></div>`,iconSize:[34,34],iconAnchor:[17,34]})})
   .addTo(mLayer).bindPopup(`<b>${esc(m.title)}</b><br>❤ @${esc(name(m.recipient))} vai gostar disso<br><small>${esc(m.place||'')}</small>`));
}
async function nom(url){ // respeita o limite do Nominatim: 1 requisição/segundo + cache
  if(cache.has(url))return cache.get(url);
  const w=1100-(Date.now()-lastReq);if(w>0)await new Promise(r=>setTimeout(r,w));lastReq=Date.now();
  const r=await fetch(url);if(!r.ok)throw Error('Busca indisponível agora ('+r.status+'). Tente em instantes.');
  const j=await r.json();cache.set(url,j);return j;
}
async function geocode(q){
  q=q.replace(/^cep[:\s]*/i,'').replace(/^bairro\s+/i,'').trim();let query=q;
  if(/^\d{5}-?\d{3}$/.test(q)){
    const r=await(await fetch(`https://viacep.com.br/ws/${q.replace('-','')}/json/`)).json();
    if(r.erro)return[];query=[r.logradouro,r.bairro,r.localidade,r.uf].filter(Boolean).join(', ');
  }else if(!/porto alegre/i.test(q))query+=', Porto Alegre';
  const u=`https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=6&countrycodes=br&accept-language=pt-BR&q=${encodeURIComponent(query)}`;
  const r=await nom(u+`&viewbox=${VB}&bounded=1`); // 1º: só Porto Alegre
  return r.length?r:nom(u);                          // 2º: só se não houver nada em Porto Alegre
}
function fmt(r){
  const a=r.address||{},road=a.road?a.road+(a.house_number?', '+a.house_number:''):'';
  return{title:r.name||road||r.display_name.split(',')[0],lat:+r.lat,lng:+r.lon,
    sub:[r.name&&road,a.suburb||a.neighbourhood,a.city||a.town||a.municipality,a.postcode].filter(Boolean).join(' · ')};
}
$('#sf').onsubmit=async e=>{
  e.preventDefault();const q=$('#q').value.trim();if(!q)return;const box=$('#res');box.hidden=false;box.innerHTML='<div class="ld">Buscando…</div>';
  try{S.rs=(await geocode(q)).map(fmt);
    box.innerHTML=S.rs.map((r,i)=>`<button data-a="res" data-id="${i}"><b>${esc(r.title)}</b><small>${esc(r.sub)}</small></button>`).join('')||'<div class="ld">Nada encontrado. Confira o endereço, número ou CEP.</div>';
  }catch(x){box.innerHTML=`<div class="ld">${esc(x.message)}</div>`}
};
function show(p){
  S.place={place:[p.title,p.sub.replace(/ · /g,', ')].filter(Boolean).join(', '),lat:p.lat,lng:p.lng};
  $('#res').hidden=true;map.flyTo([p.lat,p.lng],Math.max(map.getZoom(),16));
  sel&&map.removeLayer(sel);sel=L.marker([p.lat,p.lng],{icon:L.divIcon({className:'',html:'<div class="sel"></div>',iconSize:[26,26],iconAnchor:[13,13]})}).addTo(map);
  $('#pc').innerHTML=`<b>${esc(p.title)}</b><small>${esc(p.sub)}</small><div class="row"><button class="btn" data-a="new">Criar missão aqui</button><button class="ghost" data-a="clr">✕</button></div>`;$('#pc').hidden=false;
}
async function pick(lat,lng){
  try{const r=await nom(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&zoom=18&accept-language=pt-BR&lat=${lat.toFixed(6)}&lon=${lng.toFixed(6)}`);
    show(r.error?{title:'Local no mapa',sub:'',lat,lng}:{...fmt(r),lat,lng})}catch{show({title:'Local no mapa',sub:'',lat,lng})}
}

/* ---------- CLIQUES ---------- */
document.addEventListener('click',async e=>{
  const t=e.target.closest('[data-a]');if(!t)return;const{a,id}=t.dataset;
  if(a==='go'){go(id);closeSheet()}
  else if(a==='close')closeSheet();
  else if(a==='flt'){S.flt=id;renderMissions()}
  else if(a==='done')finish(id);
  else if(a==='loc'){const m=S.missions.find(x=>x.id==id);go('map');map.flyTo([m.lat,m.lng],17)}
  else if(a==='res')show(S.rs[id]);
  else if(a==='clr'){S.place=null;$('#pc').hidden=true;sel&&map.removeLayer(sel)}
  else if(a==='new')newMission(id);
  else if(a==='pickloc'){saveDraft();closeSheet();go('map');msg('Busque ou toque no mapa e use “Criar missão aqui”')}
  else if(a==='noloc'){saveDraft();S.place=null;newMission()}
  else if(a==='send')sendMission();
  else if(a==='add'){const{error}=await sb.from('friendships').insert({requester:S.me,addressee:id});error?msg(error.message):(msg('Solicitação enviada'),t.outerHTML='<small>Pendente</small>',refresh())}
  else if(a==='acc'){await sb.from('friendships').update({status:'accepted'}).eq('id',id);refresh()}
  else if(a==='rej'){await sb.from('friendships').delete().eq('id',id);refresh()}
  else if(a==='prof')profile(id);
  else if(a==='out'){await sb.auth.signOut();location.reload()}
});

/* ---------- INÍCIO ---------- */
if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js');
sb.auth.getSession().then(({data:{session}})=>session&&enter(session.user));
