'use strict';{
const $=s=>document.querySelector(s),esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';'),num=n=>Number(n||0).toLocaleString('en-US');
const dur=s=>s==null?'–':s<3600?Math.floor(s/60)+' min':s<86400?Math.floor(s/3600)+' h '+Math.floor(s%3600/60)+' min':Math.floor(s/86400)+' d '+Math.floor(s%86400/3600)+' h';
const mb=b=>b==null?'–':b>=1e9?(b/1e9).toFixed(1)+' GB':Math.round(b/1e6)+' MB',ms=v=>v==null?'–':(v<10?v.toFixed(1):Math.round(v))+' ms';
const hour=t=>new Date(t*1000).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});
const ICON={good:'<path d="M5 10.5l3.5 3.5L15 6.5"/>',bad:'<path d="M6 6l8 8M14 6l-8 8"/>',warn:'<path d="M10 5v6M10 14.5v.1"/>'};
const pill=(k,t)=>`<span class="pill ${k}"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k]}</svg>${esc(t)}</span>`;
const facts=a=>'<dl>'+a.map(([k,v])=>`<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')+'</dl>';
const strip=(h,name)=>{const down=h.filter(b=>b===false).length;return `<div class="strip" role="img" aria-label="${name}, last 24 hours: ${down?down+' half-hour periods with a problem':'no problem recorded'}">`+h.map((b,n)=>`<i class="${b==null?'':b?'u':'d'}" data-tip="${n==47?'Last 30 minutes':((47-n)/2)+' to '+((48-n)/2)+' hours ago'}\n${b==null?'No data':b?'Online':'Had a problem'}"></i>`).join('')+'</div><div class="ends"><span>24 hours ago</span><span>Now</span></div>'};
const day=t=>t==null?'–':new Date(t*1000).toLocaleString([],{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
const median=a=>{a=a.filter(v=>v!=null).sort((x,y)=>x-y);return a.length?a[a.length>>1]:null},open=t=>`http://${location.hostname}:${t.port}/`,ago=t=>dur(Math.max(0,Date.now()/1000-t))+' ago';

/* Things that need the person: [level, text, button text, action or address]. */
function todo(d){const T=d.tools,y=d.system,n=y.net,u=d.updates||{},out=[],add=(...a)=>out.push(a),on=i=>T[i].installed,down=n.tested&&n.ms==null;
 if(down)add('bad',n.router==null?'The router does not answer. Check its power and its cable.':'The internet does not answer, but the router works. The fault is probably outside your home.');
 const off=on('kuma')?(T.kuma.checks||[]).filter(c=>c.status=='down').map(c=>c.name):[];if(off.length)add('bad',`Uptime Kuma gets no answer from ${off.slice(0,3).join(', ')}${off.length>3?' and more':''}.`,'Open',open(T.kuma),off.length==1?off[0]+' is down':off.length+' checks are down');
 for(const i in T)if(on(i)&&T[i].state[0]!='good'&&!(i=='kuma'&&off.length))add(T[i].state[0],`${T[i].name}: ${T[i].state[1]}`,T[i].port?'Open':'',T[i].port?open(T[i]):'',T[i].name+' has a problem');
 const a=on('adguard')&&T.adguard.dns;if(a&&!a.devices)add('warn',`No device uses the ad blocker yet. Set ${y.addr||'this '+BOX} as the DNS server in your router.`);
 const w=on('netalertx')&&T.netalertx.counts?.new;if(w){const names=(T.netalertx.devices||[]).filter(x=>x.new).slice(0,3).map(x=>/^\(|^$/.test(x.name)?x.vendor||x.ip:x.name);
  add('warn',`${w==1?'1 new device is':w+' new devices are'} in your network: ${names.join(', ')}${w>names.length?' and more':''}. Do you know ${w==1?'it':'them'}?`,'Open',open(T.netalertx))}
 const r=on('speedtest')&&T.speedtest.results||[],l=r.at(-1),m=median(r.slice(0,-1).map(x=>x[1]));if(r.length>3&&l[1]<m*.6)add('warn',`The last speed test was slow: ${Math.round(l[1])} Mbit/s. Your normal speed is ${Math.round(m)} Mbit/s.`,'Open',open(T.speedtest));
 if(y.disk/y.diskTotal>.9)add('warn',`The storage is ${Math.round(100*y.disk/y.diskTotal)}% full.`);if(y.temp>80)add('warn',`The processor is hot: ${Math.round(y.temp)} °C.`);if(y.mem/y.memTotal>.92)add('warn','The memory is almost full.');
 if(u.available&&u.run?.state!='running')add('info',`Version ${u.latest} of the dashboard is available.`,'Update','do:selfupdate');
 return out}

/* The top: a verdict, the measured path to the internet, live values, and the list. */
function top_(d,items){const T=d.tools,y=d.system,n=y.net,on=i=>T[i].installed,down=n.tested&&n.ms==null,rdown=down&&n.router==null,tiles=[];
 const node=(k,t,s)=>`<li class="${k}"><b><i></i>${esc(t)}</b><span>${esc(s)}</span></li>`,link=(k,t)=>`<li class="link ${k}" aria-hidden="true"><span>${esc(t)}</span></li>`,tw=T.twingate;
 $('#path').innerHTML=(on('twingate')?node(tw.state[0],'Remote access',tw.state[1])+link(tw.state[0]=='good'&&!down?'good':'bad',''):'')
  +node(!n.tested?'':down?'bad':'good','Internet',!n.tested?'Testing':down?'No answer':'Online')+link(!n.tested?'':down?'bad':'good',n.ms==null?'':ms(n.ms))
  +node(!n.tested?'':rdown?'bad':'good','Router',!n.tested?'Testing':rdown?'No answer':'Works')+link(!n.tested?'':rdown?'bad':'good',n.router==null?'':ms(n.router))+node('good',y.host,y.addr||'No address');
 const s=n.samples||[],v=s.map(x=>x[1]),mid=median(v),lost=v.filter(x=>x==null).length,hi=Math.max((mid||1)*2.5,1),W=300,H=64,X=i=>s.length<2?0:W*i/(s.length-1),Y=x=>H-2-(H-6)*Math.min(1,x/hi);let p='',pen=0;
 s.forEach((x,i)=>{if(x[1]==null){pen=0;return}p+=(pen?'L':'M')+X(i).toFixed(1)+' '+Y(x[1]).toFixed(1);pen=1});const span=s.length>1?s.at(-1)[0]-s[0][0]:0;
 tiles.push(`<div><h2>Internet delay</h2><p class="big ${down?'bad':''}">${n.tested?down?'No answer':ms(n.ms):'–'}</p><p class="soft">${mid==null?'The first test is running.':`Normal is ${ms(mid)}. ${lost?`${lost} of ${s.length} tests got no answer.`:'No interruption.'}`}</p>
 ${s.length>2?`<svg class="trace" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Internet delay in the last ${dur(span)}">${s.map((x,i)=>x[1]==null?`<rect x="${Math.max(0,X(i)-1.5)}" width="3" height="${H}" fill="var(--bad)"/>`:'').join('')}<path d="${p}" fill="none" stroke="var(--allow)" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>${s.map((x,i)=>`<rect x="${X(i-.5)}" width="${W/(s.length-1)}" height="${H}" fill="transparent" data-tip="${hour(x[0])}\n${x[1]==null?'No answer':ms(x[1])}"/>`).join('')}</svg><div class="ends"><span>${dur(span)} ago</span><span>Now</span></div>`:'<p class="soft fill">The graph starts after 3 minutes.</p>'}</div>`);
 const a=on('adguard')&&T.adguard.dns;if(a){const [q,b]=a.last_hour||[0,0],c=q?100*b/q:0;
  tiles.push(`<div><h2>Ad blocker, last hour</h2><p class="big">${q?(c<10?c.toFixed(1):Math.round(c))+'%':a.devices?'Quiet':'Not in use'}</p><p class="soft">${q?`${num(b)} of ${num(q)} requests blocked`:a.devices?'No request in the last hour':'It waits for the first device'}</p>
  <div class="share" role="img" aria-label="${num(q-b)} allowed, ${num(b)} blocked">${q?`<i style="flex:${q-b};background:var(--allow)" data-tip="Allowed: ${num(q-b)}"></i><i style="flex:${b};background:var(--block)" data-tip="Blocked: ${num(b)}"></i>`:'<i style="flex:1;background:var(--line)"></i>'}</div>
  <p class="soft">${a.devices?(a.devices==1?'1 device uses':num(a.devices)+' devices use')+' it today':'No device uses it'}</p></div>`)}
 const x=on('netalertx')&&T.netalertx,c=x&&x.counts;if(c){const o=c.all-c.online;
  tiles.push(`<div><h2>Devices in your network</h2><p class="big">${num(c.online)} online</p><p class="soft">${num(o)} offline${c.new?`, ${num(c.new)} new`:''}</p>
  <div class="wall" role="img" aria-label="${c.online} devices online, ${o} offline, ${c.new} new">${(x.wall||[]).map(([n,ip,on,w])=>`<i class="${on?'on':''} ${w?'new':''}" data-tip="${esc(n||'Unknown device')}\n${esc(ip)}\n${on?'Online':'Offline'}${w?', new':''}"></i>`).join('')}</div><p class="soft keys"><span><i class="on"></i>Online</span><span><i></i>Offline</span><span><i class="new"></i>New</span></p></div>`)}
 $('#now').innerHTML=tiles.join('');
 const M=6;$('#todo').innerHTML=items.length?`<h2>${items.length==1?'1 thing needs you':items.length+' things need you'}</h2><ul>${items.slice(0,M).map(([k,t,b,to])=>`<li>${mark(k)}<span>${esc(t)}</span>${b?to.startsWith('do:')?`<button data-do="${to.slice(3)}">${esc(b)}</button>`:`<a class="btn" href="${esc(to)}" target="_blank" rel="noopener">${esc(b)}</a>`:''}</li>`).join('')}</ul>${items.length>M?`<p class="soft">And ${items.length-M} more.</p>`:''}`
  :`<p class="calm">${mark('good')}Nothing needs you now.</p>`;
 const bad=items.filter(i=>i[0]=='bad'),inst=Object.keys(T).filter(on);
 $('#head').textContent=rdown?'The router does not answer':down?'The internet is down':bad.length==1?bad[0][4]:bad.length?bad.length+' problems in your network':inst.length?'Your network is OK':`Your ${BOX} is ready`;
 $('#sub').textContent=inst.length?(bad.length?'The list below shows what to do.':items.length?'Everything works. The list below shows what you can do.':`All ${inst.length==1?'is':inst.length+' tools are'} working.`):'Install your first tool below.';
 document.title=(!inst.length?'':bad.length?'Problem: ':'OK: ')+'Pi dashboard'}
const mark=k=>`<svg class="${k}" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k]||'<path d="M10 4v11M5.5 10.5L10 15l4.5-4.5"/>'}</svg>`;

/* A small graph that fills the free area of the card. */
function mini(r){const l=r.at(-1);if(!l)return '<p class="hint">The first speed test shows here.</p>';const W=300,H=100,hi=Math.max(...r.flatMap(x=>[x[1],x[2]]),1),X=i=>r.length<2?W:W*i/(r.length-1),Y=v=>H-3-(H-8)*v/hi,
 path=i=>r.map((x,n)=>(n?'L':'M')+X(n).toFixed(1)+' '+Y(x[i]).toFixed(1)).join('');
 return `<dl class="now3"><div><dt><i style="background:var(--allow)"></i>Download</dt><dd>${Math.round(l[1])} <small>Mbit/s</small></dd></div><div><dt><i style="background:var(--block)"></i>Upload</dt><dd>${Math.round(l[2])} <small>Mbit/s</small></dd></div><div><dt>Delay</dt><dd>${ms(l[3])}</dd></div></dl>`
 +(r.length>1?`<svg class="mini" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Download and upload of the last ${r.length} tests"><path d="${path(1)}L${W} ${H}L0 ${H}z" fill="var(--allow)" opacity=".16"/>${[[1,'--allow'],[2,'--block']].map(([i,c])=>`<path d="${path(i)}" fill="none" stroke="var(${c})" stroke-width="2.5" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>`).join('')}${r.map((x,n)=>`<rect x="${X(n-.5)}" width="${W/(r.length-1)}" height="${H}" fill="transparent" data-tip="${day(x[0])}\nDownload: ${x[1]} Mbit/s\nUpload: ${x[2]} Mbit/s"/>`).join('')}</svg>`:'<p class="hint">The graph starts after 2 speed tests.</p>')}
const lines=a=>`<ul class="list">${a.filter(x=>x[1]!=null&&x[1]!=='').map(([k,v])=>`<li><span>${esc(k)}</span><b>${esc(v)}</b></li>`).join('')}</ul>`;

function updates(u,T,busy){if(!u)return '';const r=u.run,run=r?.state=='running',log=[...(r&&!run?[['Dashboard',r]]:[]),...Object.entries(u.tools||{}).map(([i,x])=>[T[i]?.name||i,{...x,ended:x.at,auto:true}])].sort((a,b)=>b[1].ended-a[1].ended);
 const box=(k,t,h)=>`<label class="check"><input type="checkbox" data-auto="${k}" data-key="a${k}" ${u['auto_'+k]?'checked':''}><span><b>${t}</b><span class="soft">${h}</span></span></label>`;
 return `<section class="full" id="updates"><div class="row"><h2>Updates</h2><span class="soft">${u.checked?'Last check: '+ago(u.checked):'No check yet'}</span></div><div class="cols"><div>
 <p class="${u.available?'warn':''}"><b>${run?`Version ${esc(r.to)} installs now. The page can lose the connection for a moment.`:u.available?`Version ${esc(u.latest)} is available`:u.latest?'The dashboard is up to date':'Dashboard'}</b></p><p class="soft">You have version ${esc(u.current)}. <a href="${esc(u.changes)}" target="_blank" rel="noopener">See the changes</a></p>${u.error?`<p class="hint">${esc(u.error)}</p>`:''}
 <div class="acts">${u.available&&!run?`<button class="main" data-key="su" data-do="selfupdate" ${busy?'disabled':''}>Update the dashboard</button>`:''}<button data-key="ck" data-do="check" ${run?'disabled':''}>Check now</button></div></div>
 <div>${box('dashboard','Update the dashboard automatically','Between 3 and 5 at night, on the clock of the '+BOX+'.')}${box('tools','Update the tools automatically','At night, one tool at a time. If a new version does not start, the old one comes back.')}</div>
 <div><h3>Last updates</h3>${log.length?`<ul class="list">${log.slice(0,6).map(([n,x])=>`<li><span>${esc(n)}${x.to?' '+esc(x.to):''}, ${ago(x.ended)}${x.error?`<br><span class="soft">${esc(x.error)}</span>`:''}</span><b class="${x.state=='done'?'good':'bad'}">${x.state=='done'?'Installed':'Failed'}</b></li>`).join('')}</ul>`:'<p class="soft">There is no update yet.</p>'}</div></div></section>`}

function bars(d){const el=$('#bars');if(!el||!d.tools.adguard.dns)return;const W=el.clientWidth,H=220,L=40,B=26,h=d.tools.adguard.dns.hours,top=Math.max(...h.map(r=>r[1]),4),step=[1,2,5].flatMap(m=>[1,10,100,1e3,1e4,1e5].map(z=>m*z)).sort((a,b)=>a-b).find(s=>top/s<=4),max=Math.ceil(top/step)*step,w=(W-L)/24,Y=v=>10+(H-B-10)*(1-v/max);let s='';
 for(let v=0;v<=max;v+=step)s+=`<path d="M${L} ${Y(v)}H${W}" stroke="#28565a"/><text x="${L-8}" y="${Y(v)+4}" text-anchor="end">${v>=1000?v/1000+'k':v}</text>`;
 const cap=(x,y,w,b)=>{const r=Math.min(4,w/2,b-y);return `M${x} ${b}V${y+r}q0 ${-r} ${r} ${-r}h${w-2*r}q${r} 0 ${r} ${r}V${b}z`};
 h.forEach(([t,n,b],i)=>{const x=L+i*w+w*.17,bw=w*.66,a=n-b,yb=Y(b);
  if(b)s+=a?`<rect x="${x}" y="${yb}" width="${bw}" height="${Y(0)-yb}" fill="var(--block)"/>`:`<path d="${cap(x,yb,bw,Y(0))}" fill="var(--block)"/>`;
  if(a){const y0=b?yb-2:yb,y1=Math.min(Y(n),y0-1);s+=`<path d="${cap(x,y1,bw,y0)}" fill="var(--allow)"/>`}
  if((23-i)%(W<560?6:3)==0)s+=`<text x="${x+bw/2}" y="${H-6}" text-anchor="${i==23?'end':'middle'}">${i==23?'Now':hour(t)}</text>`;
  s+=`<rect class="hit" x="${L+i*w}" y="0" width="${w}" height="${H-B}" fill="transparent" data-tip="From ${hour(t)}\nAllowed: ${num(a)}\nBlocked: ${num(b)}"/>`});
 el.setAttribute('viewBox',`0 0 ${W} ${H}`);el.innerHTML=s}

function speed(d){const el=$('#speed'),r=(d.tools.speedtest.results||[]);if(!el||r.length<2)return;const W=el.clientWidth,H=220,L=44,B=26,R=8,hi=Math.max(...r.flatMap(x=>[x[1],x[2]]),1),
 step=[1,2,5].flatMap(m=>[.1,1,10,100,1e3,1e4].map(z=>m*z)).sort((a,b)=>a-b).find(s=>hi/s<=4)||5e4,max=Math.ceil(hi/step)*step,t0=r[0][0],t1=r[r.length-1][0],X=t=>L+(W-L-R)*(t1==t0?1:(t-t0)/(t1-t0)),Y=v=>10+(H-B-10)*(1-v/max);let s='';
 for(let v=0;v<=max+step/9;v+=step)s+=`<path d="M${L} ${Y(v)}H${W}" stroke="#28565a"/><text x="${L-8}" y="${Y(v)+4}" text-anchor="end">${+v.toFixed(1)}</text>`;
 for(const [i,c] of [[1,'--allow'],[2,'--block']]){s+=`<path d="${r.map((x,n)=>(n?'L':'M')+X(x[0]).toFixed(1)+' '+Y(x[i]).toFixed(1)).join('')}" fill="none" stroke="var(${c})" stroke-width="2" stroke-linejoin="round"/>`;
  const e=r[r.length-1];s+=`<circle cx="${X(e[0])}" cy="${Y(e[i])}" r="4" fill="var(${c})" stroke="var(--panel)" stroke-width="2"/>`}
 s+=`<text x="${L}" y="${H-6}">${day(t0)}</text><text x="${W-R}" y="${H-6}" text-anchor="end">${day(t1)}</text><path id="cross" stroke="#f0f7f5" opacity="0"/>`;
 r.forEach((x,n)=>{const a=n?(X(r[n-1][0])+X(x[0]))/2:L,b=n<r.length-1?(X(r[n+1][0])+X(x[0]))/2:W;s+=`<rect x="${a}" y="0" width="${Math.max(0,b-a)}" height="${H-B}" fill="transparent" data-x="${X(x[0])}" data-tip="${day(x[0])}\nDownload: ${x[1]} Mbit/s\nUpload: ${x[2]} Mbit/s\nDelay: ${ms(x[3])}"/>`});
 el.setAttribute('viewBox',`0 0 ${W} ${H}`);el.innerHTML=s}

const TICK={done:'<svg viewBox="0 0 20 20" fill="none" stroke="var(--good)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 10.5l3.5 3.5L15 6.5"/></svg>',
 fail:'<svg viewBox="0 0 20 20" fill="none" stroke="var(--bad)" stroke-width="2.6" stroke-linecap="round"><path d="M6 6l8 8M14 6l-8 8"/></svg>',
 run:'<svg class="spin" viewBox="0 0 20 20" fill="none" stroke="var(--warn)" stroke-width="2.6" stroke-linecap="round"><path d="M10 3a7 7 0 1 1-7 7"/></svg>'};
const VERB={install:['Installing','is installed','was not installed'],configure:['Changing the settings of','has the new settings','did not get the new settings'],update:['Updating','is up to date','was not updated']};
let BOX='Pi',seenVersion=null,last=null,job=null,timer=null;

async function api(path,body){const r=await fetch('api/'+path,{signal:AbortSignal.timeout(35000),...(body?{method:'POST',headers:{'Content-Type':'application/json','X-Pi-Dashboard':'1'},body:JSON.stringify(body)}:{})});
 const d=await r.json().catch(()=>({error:`The ${BOX} gave an unexpected answer.`}));if(r.status==401&&path!='login'){gate();throw Object.assign(Error('Sign in first.'),{handled:true})}
 if(!r.ok)throw Object.assign(Error(d.error||'The request failed.'),{fields:d.fields||(d.field?{[d.field]:d.error}:null),answer:true,confirm:d.confirm});return d}

const extra={
 twingate:t=>lines([['Twingate network',t.values?.network]]),adguard:t=>t.dns?lines([['Block rules',num(t.dns.rules)]]):'',
 kuma:t=>(t.checks||[]).length?`<ul class="list">${t.checks.map(c=>`<li><span>${esc(c.name)}</span><b class="${{up:'good',down:'bad'}[c.status]||'soft'}">${{up:'Up',down:'Down',paused:'Paused',pending:'Waiting'}[c.status]}${c.status=='up'&&c.ms!=null?', '+ms(c.ms):''}</b></li>`).join('')}</ul>`:'',
 speedtest:t=>mini(t.results||[]),
 netalertx:t=>(t.devices||[]).length?`<ul class="list" aria-label="Newest devices">${t.devices.slice(0,5).map(c=>`<li><span>${esc(/^\(|^$/.test(c.name)?c.vendor||'Unknown device':c.name)}${c.new?' <b class="warn">New</b>':''}</span><b class="${c.online?'good':'soft'}">${esc(c.ip)}${c.online?', online':', offline'}</b></li>`).join('')}</ul>`:''};
const own={
 twingate:()=>[],adguard:t=>[['DNS answer time',ms(t.dns_ms)]],
 kuma:t=>[['Checks up',t.counts?`${t.counts.up} of ${t.counts.all}`:'–']],
 speedtest:t=>{const r=(t.results||[]).at(-1);return [['Last test',r?dur(Math.max(0,Date.now()/1000-r[0]))+' ago':'–']]},
 netalertx:t=>[['Known devices',t.counts?num(t.counts.all-t.counts.new):'–']]};

function draw(d){const T=d.tools,y=d.system,ids=Object.keys(T),inst=ids.filter(i=>T[i].installed),miss=ids.filter(i=>!T[i].installed),busy=d.job?.state=='running';
 top_(d,todo(d));
 const free=(y.memTotal-y.mem)/1e6,act=document.activeElement?.dataset?.key,opened=[...document.querySelectorAll('#main details[open]')].map(e=>e.id),
 meter=(n,v,p,hot)=>`<div><div class="soft">${n}</div><dd>${v}</dd><div class="bar"><i class="${p>hot?'hot':''}" style="width:${Math.max(1,Math.min(100,p||0))}%"></i></div></div>`;
 const card=i=>{const t=T[i];return `<section class="svc card"><div class="row"><h2>${esc(t.name)}${t.version?`<span class="ver">${esc(t.version)}</span>`:''}</h2>${pill(...t.state)}</div>${facts([['Running for',dur(t.up)],['Memory',mb(t.mem)],...own[i](t,d)])}${t.age>30?`<p class="hint">The ${BOX} is busy. These values are ${dur2(t.age)} old.</p>`:''}${strip(t.history||[],t.name)}${extra[i](t)}
 <div class="acts">${t.port?`<a class="btn" data-key="o${i}" href="http://${esc(location.hostname.includes(':')?'['+location.hostname.replace(/[\[\]]/g,'')+']':location.hostname)}:${t.port}/" target="_blank" rel="noopener">Open</a>`:''}
 ${t.actions.includes('configure')?`<button data-key="c${i}" data-do="configure" data-tool="${i}" ${busy?'disabled':''}>Settings</button>`:''}${t.actions.includes('update')?`<button data-key="u${i}" data-do="update" data-tool="${i}" ${busy?'disabled':''}>Update</button>`:''}
 ${t.actions.length?t.login?`<span class="hint">Sign in as ${esc(t.login)}</span>`:'':'<span class="hint">Installed by another program</span>'}</div></section>`};
 const add=i=>{const t=T[i],low=t.memory>free;return `<section class="add"><h2>${esc(t.name)}</h2><p>${esc(t.about)}</p><p class="hint">Uses about ${t.memory} MB of memory. From: ${esc(t.source)}.</p>${low?`<p class="hint warn">The ${BOX} has only ${Math.round(free)} MB of free memory.</p>`:''}
 <div class="acts"><button class="main" data-key="i${i}" data-do="install" data-tool="${i}" ${busy?'disabled':''}>Install</button><a href="${esc(t.home)}" target="_blank" rel="noopener">About this tool</a></div></section>`};
 const q=T.adguard.installed&&T.adguard.dns,pct=q&&q.total?100*q.blocked/q.total:0,sp=T.speedtest.installed?(T.speedtest.results||[]):null;
 $('#main').innerHTML=inst.map(card).join('')
 +(q?`<section class="wide"><div class="row"><h2>DNS requests in the last 24 hours</h2><div class="key"><span><i style="background:var(--allow)"></i>Allowed</span><span><i style="background:var(--block)"></i>Blocked</span></div></div>
 ${q.total?`<svg id="bars" role="img" aria-label="${num(q.total)} requests, ${num(q.blocked)} blocked. The table below has the values."></svg><details id="t1"><summary>Show as a table</summary><table><tr><th>Hour</th><th>Allowed</th><th>Blocked</th></tr>${q.hours.filter(r=>r[1]).map(r=>`<tr><td>${hour(r[0])}</td><td>${num(r[1]-r[2])}</td><td>${num(r[2])}</td></tr>`).join('')}</table></details>`:`<p class="empty">No device uses the ${BOX} for DNS yet. Set the ${BOX} as the DNS server in your router, and the requests will show here.</p>`}</section>
 <section class="side"><h2>Blocked</h2><p class="big" style="margin-top:10px">${q.total?(pct<10?pct.toFixed(1):Math.round(pct))+'%':'–'}</p><p class="soft">${q.total?`${num(q.blocked)} of ${num(q.total)} requests`:'No requests yet'}.</p>
 ${q.top.length?`<ol aria-label="Domains blocked most often">${q.top.map(([n,c])=>`<li><i style="width:${100*c/q.top[0][1]}%"></i><span title="${esc(n)}">${esc(n)}</span><b>${num(c)}</b></li>`).join('')}</ol>`:''}</section>`:'')
 +(sp?.length>1?`<section class="full"><div class="row"><h2>Internet speed, in Mbit/s</h2><div class="key"><span><i style="background:var(--allow)"></i>Download</span><span><i style="background:var(--block)"></i>Upload</span></div></div>
 <svg id="speed" role="img" aria-label="Internet speed of the last ${sp.length} tests. The table below has the values."></svg><details id="t2"><summary>Show as a table</summary><table><tr><th>Time</th><th>Download</th><th>Upload</th><th>Delay</th></tr>${[...sp].reverse().map(r=>`<tr><td>${day(r[0])}</td><td>${r[1]}</td><td>${r[2]}</td><td>${ms(r[3])}</td></tr>`).join('')}</table></details></section>`:'')
 +`<section class="full"><h2>${esc(y.model||'The '+BOX)}</h2><div class="meters">${meter('Processor',y.cpu+'%',y.cpu,85)}${meter('Temperature',y.temp==null?'–':Math.round(y.temp)+' °C',y.temp,75)}${meter('Memory',mb(y.mem)+' of '+mb(y.memTotal),100*y.mem/y.memTotal,85)}${meter('Storage',mb(y.disk)+' of '+mb(y.diskTotal),100*y.disk/y.diskTotal,85)}</div></section>`
 +updates(d.updates,T,busy)+(miss.length?`<h2 class="group">${inst.length?'Add more tools':'Tools that you can install'}</h2>${miss.map(add).join('')}`:'');
 opened.forEach(i=>{const e=document.getElementById(i);if(e)e.open=true});if(act)document.querySelector(`[data-key="${act}"]`)?.focus({preventScroll:true});bars(d);speed(d)}

function task(j){const el=$('#task'),t=j&&last?.tools[j.tool];let seen='';try{seen=localStorage.seenTask}catch(e){}
 if(!j||!t||(j.state!='running'&&(seen==j.started||(j.state=='done'&&Date.now()/1000-j.ended>900)))){el.hidden=true;return}
 const v=VERB[j.action],run=j.state=='running',bad=j.state=='failed',open=$('#log')?.open??false,pre=$('#log pre'),end=!pre||pre.scrollHeight-pre.scrollTop-pre.clientHeight<30,top=pre?.scrollTop;
 el.hidden=false;el.className=run?'run':bad?'fail':'ok';
 el.innerHTML=`<div class="row"><h2>${esc(run?v[0]+' '+t.name:t.name+' '+(bad?v[2]:v[1]))}</h2><span class="soft">${dur2((j.ended||Date.now()/1000)-j.started)}</span></div>
 <ul class="steps">${j.steps.map((s,n)=>`<li>${n<j.steps.length-1?TICK.done:run?TICK.run:bad?TICK.fail:TICK.done}<span>${esc(s)}${run&&n==j.steps.length-1&&j.step_at?` <span class="soft">${dur2(Date.now()/1000-j.step_at)}</span>`:''}</span></li>`).join('')}</ul>${bad?`<p class="err">${esc(j.error)}</p>`:''}${run?`<p class="hint">You can close this page. The task continues on the ${BOX}.${j.step_at&&Date.now()/1000-j.step_at>60?' This step is still in progress. On a slow memory card, one step can take 10 minutes or more.':''}</p>`:''}
 <details id="log" ${open?'open':''}><summary>Show the log</summary><pre tabindex="0">${esc(j.log.join('\n'))}</pre></details>
 ${run?'':`<div class="acts">${bad&&t.actions.includes(j.action)?`<button class="main" data-do="${j.action}" data-tool="${j.tool}">Try again</button>`:''}${!bad&&j.action=='install'&&t.port?`<a class="btn" href="http://${esc(location.hostname)}:${t.port}/" target="_blank" rel="noopener">Open ${esc(t.name)}</a>`:''}<button data-do="seen">Close</button></div>`}`;
 const p=$('#log pre');p.scrollTop=end?p.scrollHeight:top}
const dur2=s=>{s=Math.max(0,Math.round(s));return s<60?s+' s':Math.floor(s/60)+' min '+s%60+' s'};

async function follow(){clearTimeout(timer);try{const was=job?.state;job=(await api('job')).job;task(job);if(job?.state=='running')timer=setTimeout(follow,1500);else if(was=='running')load()}catch(e){if(!e.handled)timer=setTimeout(follow,4000)}}
async function load(){if($('#app').hidden)return;try{last=await api('status');BOX=last.system.box||'Pi';if(seenVersion&&seenVersion!=last.version)return location.reload();seenVersion=last.version;document.body.className='';draw(last);$('#when').textContent='Updated '+new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit',second:'2-digit'});
  if(last.job&&(!job||job.started!=last.job.started||job.state!=last.job.state))follow();else task(job)}
 catch(e){if(e.handled)return;document.body.className='stale';$('#head').textContent=e.answer?'The live data is not available':'No connection to the '+BOX;$('#sub').textContent=e.answer?e.message:last?'The page shows the last known values.':'The dashboard tries again each 10 seconds.'}}

function form(title,note,fields,button,send){const D=$('#dialog');D.innerHTML=`<form novalidate><h2 id="dtitle">${esc(title)}</h2>${note?`<p class="soft" style="margin-top:8px">${esc(note)}</p>`:''}${fields.map(input).join('')}<p class="err" id="ferr" role="alert"></p><div class="acts"><button class="main">${esc(button)}</button><button type="button" data-do="close">Cancel</button></div></form>`;
 D.querySelector('form').onsubmit=e=>submit(e,async v=>{await send(v);D.close()});D.showModal()}
const input=f=>`<label for="f-${f.id}">${esc(f.label)}</label>`+(f.type=='select'?`<select id="f-${f.id}" name="${f.id}">${f.choices.map(([v,t])=>`<option value="${esc(v)}" ${v==f.value?'selected':''}>${esc(t)}</option>`).join('')}</select>`
 :`<input id="f-${f.id}" name="${f.id}" type="${f.type}" value="${esc(f.value||'')}" autocomplete="${f.auto||(f.type=='password'?'new-password':'off')}" autocapitalize="none" spellcheck="false" aria-describedby="h-${f.id} e-${f.id}">`)+`<p class="hint" id="h-${f.id}">${esc(f.help||'')}</p><p class="err" id="e-${f.id}"></p>`;
async function submit(e,fn){e.preventDefault();const F=e.target,b=F.querySelector('button.main');F.querySelectorAll('.err').forEach(x=>x.textContent='');F.querySelectorAll('[aria-invalid]').forEach(x=>x.removeAttribute('aria-invalid'));b.disabled=true;
 try{await fn(Object.fromEntries(new FormData(F)))}catch(x){let first;for(const [k,m] of Object.entries(x.fields||{})){const i=F.elements[k];if(i){i.setAttribute('aria-invalid','true');$('#e-'+k).textContent=m;first??=i}}if(first)first.focus();else F.querySelector('#ferr').textContent=x.message;if(x.confirm){F.dataset.confirmed='1';b.textContent='Continue on slow storage'}}finally{b.disabled=false}}

const start=(tool,action,values)=>api('start',{tool,action,values,confirmed:$('#dialog form')?.dataset.confirmed=='1'}).then(()=>{job={state:'running'};follow();load();scrollTo({top:0,behavior:'smooth'})});
const DO={
 install:i=>{const t=last.tools[i];form('Install '+t.name,t.note,t.fields.map(f=>({...f,label:f.label.replace('New password','Password'),value:t.values[f.id]||f.default})),'Install',v=>start(i,'install',v))},
 configure:i=>{const t=last.tools[i];form(t.name+' settings','',t.fields.map(f=>({...f,value:t.values[f.id]||(f.type=='password'?'':f.default),help:f.type=='password'?'Leave this empty to keep the current one.':i=='twingate'&&!t.values[f.id]?'Leave this empty to keep the current one.':f.help})),'Save',v=>start(i,'configure',v))},
 update:i=>form('Update '+last.tools[i].name,'The '+BOX+' downloads the latest version and starts the tool again. Your settings and data stay.',[],'Update',()=>start(i,'update',{})),
 network:()=>{const n=last?.network;if(n)form('Network access','Only devices on these networks can open the dashboard, the tools and the DNS server. Active now: '+(n.active.join(', ')||'none')+'.',
  [{id:'mode',label:'Allow',type:'select',value:n.allowed=='auto'?'auto':'list',choices:[['auto',`The networks that the ${BOX} is connected to`],['list','Only the networks that I enter']]},{id:'nets',label:'Networks',type:'text',value:n.allowed=='auto'?'':n.allowed.join(', '),help:'For example 10.0.0.0/24. Put a comma between networks.'}],
  'Save',async v=>{await api('network',{allowed:v.mode=='auto'?'auto':v.nets.split(/[\s,]+/).filter(Boolean)});load()})},
 check:async(_,b)=>{b.disabled=true;b.textContent='Checking';try{await api('check',{})}catch(e){}load()},
 selfupdate:()=>form('Update the dashboard','The page loses the connection for a moment, and then you sign in again. Your settings, passwords and tools stay. If the new version does not start, the old one comes back.',[],'Update',async()=>{await api('update',{});load()}),
 logout:()=>api('logout',{}).then(()=>gate()),close:()=>$('#dialog').close(),seen:()=>{try{localStorage.seenTask=job.started}catch(e){}$('#task').hidden=true}};
document.addEventListener('click',e=>{const b=e.target.closest('[data-do]');if(b)DO[b.dataset.do](b.dataset.tool,b)});
document.addEventListener('change',async e=>{const c=e.target;if(!c.dataset.auto)return;const v=k=>$(`[data-auto=${k}]`).checked;try{await api('automatic',{dashboard:v('dashboard'),tools:v('tools')})}catch(x){c.checked=!c.checked}load()});

async function gate(){clearTimeout(timer);if($('#dialog').open)$('#dialog').close();let s;try{s=await (await fetch('api/session')).json()}catch(e){setTimeout(gate,4000);return}
 $('#app').hidden=!s.signedIn;$('#gate').hidden=s.signedIn;if(s.signedIn){job=null;return load()}
 const f=s.setup?[{id:'code',label:'Setup code',type:'text',help:'The installer shows this code in the terminal.'},{id:'password',label:'New dashboard password',type:'password',help:'At least 10 characters.'},{id:'again',label:'The same password again',type:'password'}]:[{id:'password',label:'Password',type:'password',auto:'current-password'}];
 $('#gate').innerHTML=`<form class="gate" novalidate><h1>${s.setup?'Set up your dashboard':'Pi dashboard'}</h1>${f.map(input).join('')}<p class="err" id="ferr" role="alert"></p><button class="main">${s.setup?'Set the password':'Sign in'}</button>${s.setup?'':'<p class="hint" style="margin-top:16px">If you forget the password, run this on the computer of the dashboard: sudo pi-dashboard reset-password</p>'}</form>`;
 $('#gate form').onsubmit=e=>submit(e,async v=>{if(s.setup&&v.password!=v.again)throw Object.assign(Error(''),{fields:{again:'The 2 passwords are different.'}});await api(s.setup?'setup':'login',v);await gate()});$('#gate input').focus()}
const tip=$('#tip');document.addEventListener('pointermove',e=>{const t=e.target.closest?.('[data-tip]');tip.style.opacity=t?1:0;const c=$('#cross');if(c){const x=t?.dataset.x;c.setAttribute('opacity',x?.5:0);if(x)c.setAttribute('d',`M${x} 8V194`)}if(t){tip.textContent=t.dataset.tip.replace(/\\n/g,'\n');tip.style.left=Math.min(innerWidth-tip.offsetWidth-10,e.clientX+14)+'px';tip.style.top=Math.max(6,e.clientY-tip.offsetHeight-12)+'px'}});
let wait;addEventListener('resize',()=>{clearTimeout(wait);wait=setTimeout(()=>last&&!$('#app').hidden&&(bars(last),speed(last)),100)});
gate();setInterval(()=>document.hidden||load(),10000);document.addEventListener('visibilitychange',()=>document.hidden||load());
}
