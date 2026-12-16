'use strict';
const $=id=>document.getElementById(id);
const paths={
 grid:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
 box:'M3 4h18v5H3z M5 9v11h14V9 M10 13h4',
 list:'M8 5h13M8 12h13M8 19h13 M3 5h.5 M3 12h.5 M3 19h.5',
 expand:'M3 9V3h6 M15 3h6v6M21 15v6h-6M9 21H3v-6',
 play:'M6 4Q6 2 8 3L20 11Q21 12 20 13L8 21Q6 22 6 20Z',
 x:'M6 6l12 12M6 18 18 6',plus:'M12 5v14M5 12h14',arrow:'M3 12h17M14 6l6 6-6 6',next:'M9 6l6 6-6 6',
 download:'M4 16v4h16v-4M12 3v12M7 10l5 5 5-5',
 shield:'M12 2l8 3v7c0 5-4 8-8 10-4-2-8-5-8-10V5z M8.6 12l2.4 2.5 4.8-5',
 database:'M4 6a8 3 0 1 0 16 0 8 3 0 1 0-16 0 M4 6v12a8 3 0 0 0 16 0V6M4 12a8 3 0 0 0 16 0',
 clock:'M12 2a10 10 0 1 0 .01 0M12 6v6l4 2',
 timer:'M12 5a8.5 8.5 0 1 0 .01 0M10 2h4M12 5V2M18 7l2-2M12 13l3-4',
 radio:'M12 10a2 2 0 1 0 .01 0M7 7a7 7 0 0 0 0 10M17 7a7 7 0 0 1 0 10M4 4a11 11 0 0 0 0 16M20 4a11 11 0 0 1 0 16',
 server:'M4 3h16q1 0 1 1v5q0 1-1 1H4q-1 0-1-1V4q0-1 1-1Z M4 14h16q1 0 1 1v5q0 1-1 1H4q-1 0-1-1v-5q0-1 1-1ZM7 6.5h.2M7 17.5h.2',
 restore:'M3 12a9 9 0 1 1 3 6.7M3 5v7h7M12 8v5l3 2',
 alert:'M10.5 4a1.7 1.7 0 0 1 3 0L22 19q.7 2-1.6 2H3.5q-2.2 0-1.5-2ZM12 9v5M12 17v.2',
 check:'M12 2a10 10 0 1 0 .01 0M7.5 12l3 3 6-6',
 power:'M12 2v10M7 5a9 9 0 1 0 10 0',
 pause:'M7 4h3v16H7zM14 4h3v16h-3z',
 lock:'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3M12 14v3'
};
function icon(name){return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`}
document.querySelectorAll('[data-ico]').forEach(n=>n.insertAdjacentHTML('afterbegin',icon(n.dataset.ico)));
document.querySelectorAll('[data-end]').forEach(n=>n.insertAdjacentHTML('beforeend',icon(n.dataset.end)));
const html=(id,s)=>{if($(id)._last!==s){$(id).innerHTML=s;$(id)._last=s}};
const escape=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const time=t=>t?new Date(t*1000).toLocaleTimeString('ru-RU'):'—';
const date=t=>new Date(t*1000).toLocaleDateString('ru-RU',{day:'numeric',month:'short'});
const num=n=>n==null?'—':n.toLocaleString('ru-RU');
const size=n=>n?num(Math.round(n/102.4)/10):'—';
const badge=(name,color)=>`<span class="badge" style="--tone:${color}">${icon(name)}</span>`;
const flag=(text,level='ok')=>`<span class="flag" style="--state:var(--${level})"><i></i>${text}</span>`;
const btn=(a,t,i,cls='')=>`<button class="${cls}" data-act="${a}">${icon(i)}${t}</button>`;
let s=null,view='overview',filter='all',modal='',arg='',pending=false,timer,offline=true;
function toast(message){$('toast').textContent=message;$('toast').className='show';clearTimeout(timer);timer=setTimeout(()=>$('toast').className='',4000)}
function route(){
  view=['archives','events'].includes(location.hash.slice(1))?location.hash.slice(1):'overview';
  for(const id of ['archives','overview','events']) $(id).hidden=view!==id;
  document.querySelectorAll('nav a').forEach(n=>n.classList.toggle('active',n.hash==='#'+view));
  $('dialog').close();scrollTo(0,0);draw();
}
function graph(key,color){
  const values=s.archives.slice(0,18).reverse().map(a=>a[key]);
  if(values.length<3)return '';
  const lo=Math.min(...values),range=Math.max(...values)-lo;
  const points=values.map((v,i)=>`${i*96/(values.length-1)},${range?33-26*(v-lo)/Math.max(range,key==='bytes'?10:20):21}`).join(' ');
  return `<svg viewBox="0 0 96 42" class="spark" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="${key}" x1="0" x2="0" y1="0" y2="1"><stop stop-color="${color}" stop-opacity=".29"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs><polygon points="0,42 ${points} 96,42" fill="url(#${key})"/><polyline stroke="${color}" stroke-width="2" fill="none" stroke-linejoin="round" points="${points}"/></svg>`;
}
function tile(label,value,hint,ic,color,link,spark=''){
  return `<button class="tile" data-modal="${link}"><span class="label">${badge(ic,color)}${label}</span><span class="value">${value}</span><span class="caption">${hint}</span>${spark}</button>`;
}
function events(list,full=false){
  return list.map(e=>`<div class="row">${badge(e.level==='bad'?'alert':({backup:'box',restore:'shield',snmp:'radio',demo:'play',trap:'alert'})[e.kind],`var(--${e.level})`)}<div class="text"><strong>${escape(e.title)}</strong><small>${escape(e.detail)}</small></div><time>${full?date(e.ts)+' · ':''}${time(e.ts)}</time></div>`).join('')||'<p class="empty">Событий пока нет.</p>'
}
function service(title,sub,ic,color,status){
  return `<div class="row">${badge(ic,color)}<div class="text"><strong>${title}</strong><small>${sub}</small></div>${status}</div>`
}
function overview(){
  const m=s.metric,r=s.result,a=s.archives[0],last=s.latest,trap=s.traps[0];
  const matches=r&&last&&r.id===last.id, verified=matches&&r.ok;
  const trouble=!s.db||s.paused||s.alert||!s.receiver||!s.restore;
  const late=s.alert==='late',waiting=!s.source||!last;
  let kind='ok',label='Все системы в норме',headline='Данные под защитой',
    lead=`База shop · Проверено ${num(r?.count)} из ${num(last?.count)} записей`;
  if(offline){kind='bad';label='Нет связи';headline='Монитор недоступен';lead='Проверьте Docker Desktop. Показаны последние известные данные.'}
  else if(waiting){kind=s.now-s.started<45?'info':'bad';label=s.now-s.started<45?'Подключение':'Источник недоступен';headline=s.now-s.started<45?'Запуск стенда':'Нет данных от источника';lead='Ждём ответ от MySQL и первую резервную копию.'}
  else if(!s.db||s.alert==='failure'){
    kind='bad';label='Ошибка копирования';headline=s.db?'Бэкап завершился ошибкой':'MySQL недоступна';
    lead=trap&&trap.ts>=last.stamp&&trap.ts>=s.started?`Получен SNMP-трап · ${escape(trap.reason)} · код ${trap.code}`:'Проверяем ответ SNMP и ждём уведомление от сервера.'
  }else if(!s.receiver||s.alert==='unreachable'||s.alert==='invalid'||!s.sampled||s.now-s.sampled>8){
    kind='bad';label='Ошибка мониторинга';headline=!s.receiver?'Приёмник отключён':'Нет ответа SNMP';lead='Проверьте службу мониторинга. Состояние копии не подтверждено.'
  }else if(!s.restore){kind='bad';label='Нет связи';headline='Проверка недоступна';lead='Нет ответа от контейнера восстановления.'}
  else if(late){kind='warn';label='Пропущен запуск';headline='Копия устарела';lead=`SNMP отвечает · Возраст ${s.now-m.last_success} с при лимите ${s.limit} с`}
  else if(s.paused){kind='warn';label='Сценарий демо';headline='Расписание на паузе';lead=`До тревоги о пропуске ${Math.max(0,9-s.now+(m?.last_success||0))} с · SNMP продолжает опрос`}
  else if(s.busy||!matches||s.verifying||!m||m.finished!==last.stamp){kind='info';label='Проверка';headline='Обновляем статус';lead='Ждём результат восстановления и свежие метрики SNMP.'}
  else if(!verified){kind='bad';label='Ошибка проверки';headline='Копия не проверена';lead='Пробный импорт или сравнение данных завершились ошибкой.'}
  $('hero').className='hero '+kind;
  $('summary').textContent=label.toUpperCase();$('headline').textContent=headline;$('lead').textContent=lead;
  html('actions', (trouble&&!waiting?btn('resume','Вернуть в норму','power','lime'):btn('backup','Создать копию','plus','lime'))+
    (s.alert==='unreachable'?`<button data-modal="signal">${icon('radio')}Данные SNMP</button>`:btn('verify','Проверить копию','shield')));
  const timeLeft=Math.max(0,s.next-s.now);
  html('metrics',
    tile('Последняя копия',time(a?.finished),s.paused?'Расписание на паузе':s.source&&s.next?'Следующая через '+Math.floor(timeLeft/60)+':'+String(timeLeft%60).padStart(2,'0'):'Ждём запуска','clock','#7cafff','archive')+
    tile('Время бэкапа',`${num(a?.duration_ms)} <small>мс</small>`,'Последний успех','timer','#b69aff','signal',graph('duration_ms','#ac8aff'))+
    tile('Размер архива',`${size(a?.bytes)} <small>КБ</small>`,'gzip + age','box','#58d9ee','archive',graph('bytes','#4ccee5'))+
    tile('Восстановлено',`${num(matches?r.count:null)} <small>/ ${num(last?.count)}</small>`,verified?'SHA-256 совпадает':matches?'Ошибка проверки':'Идёт проверка','shield','#baf844','proof'));
  html('recent',events(s.events.slice(0,4)));
  html('services',
    service('MySQL','Источник · '+s.mysqlVersion,'database','#7cafff',s.db?flag('Доступна'):flag(waiting?'Ожидание':'Отключена',waiting?'info':'bad'))+
    service('Net-SNMP','Опрос и приём трапов','radio','#b69aff',s.snmp==='up'&&s.receiver?flag('На связи'):flag('Нет связи','bad'))+
    service('Восстановление','Изолированный MySQL','server','#61dddc',s.restore?flag(s.verifying?'Проверка':'Доступно'):flag('Нет связи','bad')));
}
function draw(){
 if(!s)return;
 if(view==='overview')overview();
 if(view==='events'){
   document.querySelectorAll('[data-filter]').forEach(n=>n.classList.toggle('active',n.dataset.filter===filter));
   html('eventList',events(s.events.filter(e=>filter==='all'||filter===e.kind||filter==='snmp'&&e.kind==='trap'||filter==='errors'&&['warn','bad'].includes(e.level)),true))
 }
 if(view==='archives'){
   html('archiveList',s.archives.map(a=>`<button class="entry" data-modal="archive" data-id="${a.id}"><span><small>${date(a.finished)} · shop</small>${time(a.finished)}</span><span><small>Размер</small>${size(a.bytes)} КБ</span><span><small>Бэкап</small>${a.duration_ms} мс</span>${a.check?.ok?flag('Проверено'):flag(a.check?'Ошибка':'Нет проверки','warn')}${icon('next')}</button>`).join('')||'<p class="empty">Ждём первую копию.</p>')
 }
 $('env').textContent=`Альт ${s.os}   ·   MySQL ${s.mysqlVersion}   ·   Net-SNMP ${s.snmpVersion}`;
 html('refresh',offline?'Нет соединения':`<i style="color:${s.snmp==='up'?'var(--ok)':'var(--bad)'}"></i> Опрос SNMP · ${time(s.sampled)}`);
 if($('dialog').open&&modal==='signal')signal();
 document.querySelectorAll('[data-act]').forEach(n=>n.disabled=offline||pending||!!s.busy||!s.source||s.verifying||n.dataset.act==='verify'&&!s.latest);
}
function signal(){
 const t=s.traps[0];
 html('body',`<h2>Сигналы SNMP</h2>${flag(s.receiver?'Приёмник активен':'Приёмник отключён',s.receiver?'ok':'bad')}
 <h3>Последний опрос · ${time(s.sampled)}</h3><pre>${escape(s.raw||'Ждём ответ')}</pre>
 <h3>Последний трап${t?' · '+date(t.ts)+' '+time(t.ts):''}</h3>
 ${t?`<p>${escape(t.reason)} · код ${t.code} · UDP 11162</p><pre>${escape(t.raw).replaceAll('\t','\n')}</pre>`:'<p>Трапов ещё не было.</p>'}
 <button id="save">${icon('download')}Скачать отчёт</button>`)
}
function item(a,title,desc,ic,color){return `<button class="item" data-act="${a}">${badge(ic,color)}<span><strong>${title}</strong><small>${desc}</small></span>${icon('next')}</button>`}
function show(name,id){
 if(!s)return;
 modal=name;arg=id;
 if(name==='signal')signal();
 else if(name==='demo'){
  html('body',`<div class="scene"><h2>Сценарии демо</h2><p>Команды действуют только на локальный стенд с тестовыми заказами.</p></div>
  ${item('outage','Остановить MySQL','Запустить бэкап и получить трап с кодом 20','power','#ff7e88')}
  ${item('pause','Пропустить запуск','Создать копию и остановить расписание. Порог 8 с','pause','#ffc568')}
  ${item('silence','Отключить SNMP','Проверить потерю связи при работающей базе','radio','#81b3ff')}
  ${item('resume','Вернуть в норму','Включить службы, расписание и создать копию','restore','#c0fb3b')}
  <div class="buttons"><button data-modal="signal" class="link">Показать ответ SNMP и последний трап ${icon('arrow')}</button></div>`)
 }else{
   const a=id?s.archives.find(v=>v.id===id):s.archives[0],r=a?.check;
   if(!a)return toast('Дождитесь создания первой копии');
   html('body',`<h2>${name==='proof'?'Сверка данных':'Резервная копия'}</h2>
   ${r?.ok?flag('Восстановление подтверждено'):flag(r?'Проверка не пройдена':'Ожидает проверки','warn')}
   <p>${date(a.finished)} · ${time(a.finished)} · ${size(a.bytes)} КБ · ${a.duration_ms} мс</p>
   <h3>Источник · ${num(a.count)} строк</h3><pre>UUID ${a.uuid}\nSHA-256 ${a.digest}</pre>
   <h3>Тестовая база · ${num(r?.count)} строк</h3><pre>${r?`UUID ${r.uuid}\nSHA-256 ${r.digest}`:'Пока нет результата'}</pre>
   <p>Сравниваем id и label всех строк по порядку id на двух независимых экземплярах MySQL.</p>
   <h3>Зашифрованный архив</h3><pre>${a.id}/dump.sql.gz.age\nSHA-256 ${a.sha}</pre>
   ${a.id===s.latest?.id?btn('verify','Повторить проверку','shield','lime'):''}`)
 }
 if(!$('dialog').open)$('dialog').showModal();draw()
}
async function refresh(){
 try{
  const res=await fetch('/api/state',{signal:AbortSignal.timeout(4500)});
  if(!res.ok)throw Error();
  s=await res.json();offline=false;
 }catch{offline=true;if(!s){$('headline').textContent='Нет связи с монитором';$('lead').textContent='Проверяем подключение…'}}
 draw()
}
async function act(action){
 if(pending)return;
 $('dialog').close();pending=true;draw();
 const token=s.result?.token;
 try{
  const res=await fetch('/api/'+action,{method:'POST',headers:{'X-Nightshift':'demo'},signal:AbortSignal.timeout(5000)});
  if(!res.ok)throw Error();
  toast(({backup:'Создаём зашифрованную копию…',verify:'Импортируем архив во второй MySQL…',outage:'Останавливаем тестовую MySQL…',
      pause:'Ставим расписание на паузу…',silence:'Отключаем SNMP…',resume:'Возвращаем стенд в норму…'})[action]);
  for(let n=0;n<60;n++){
    await new Promise(r=>setTimeout(r,350));await refresh();
    if(!s.busy && !s.verifying && (action!=='verify'||s.archives[0]?.check?.token===s.result?.token) && (['outage','silence'].includes(action)||s.result?.token!==token))break
  }
  if(!offline&&!s.busy&&!s.verifying) $('toast').className='';
  if(action==='verify'&&s.result?.token!==token){
    toast(s.result.ok?`Сверено ${num(s.result.count)} строк · SHA-256 совпадает`:'Ошибка восстановления');
    if(!$('dialog').open&&s.archives[0]?.check?.token===s.result.token)show('proof')
  }
 }catch{toast('Не удалось передать команду. Проверьте доступность стенда.')}
 finally{pending=false;draw()}
}
function save(){
 const a=document.createElement('a');
 a.href=URL.createObjectURL(new Blob([JSON.stringify(s,null,2)],{type:'application/json'}));
 a.download='nightshift-'+s.now+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
}
document.addEventListener('click',e=>{
 const button=e.target.closest('button');
 if(e.target===$('dialog')&&!e.target.querySelector('#body:hover'))$('dialog').close();
 if(!button)return;
 const d=button.dataset;
 if(d.act)act(d.act);
 if(d.modal)show(d.modal,d.id);
 if(d.filter){filter=d.filter;draw()}
 if(button.classList.contains('close'))$('dialog').close();
 if(button.id==='download'||button.id==='save')save();
 if(button.id==='expand')document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen().catch(()=>toast('Разверните окно браузера'));
});
window.addEventListener('hashchange',route);
route();
(async function loop(){if(!pending)await refresh();setTimeout(loop,1000)})();
