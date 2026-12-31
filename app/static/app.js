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
function map(d){const W=$('#map').clientWidth||900,small=W<640,H=small?300:290,on=t=>t.installed?t.state[0]=='good':null,tw=on(d.tools.twingate),ag=on(d.tools.adguard),c=W/2,y=H/2-6,xl=small?52:Math.max(110,W*.13),xr=W-xl,yt=small?62:72,yb=H-(small?84:80),k=small?.78:1;
 const node=(x,y,t,s,art)=>`<g transform="translate(${x} ${y}) scale(${k})">${art}</g><text x="${x}" y="${y+54*k+10}">${t}</text>${s?`<text class="s" x="${x}" y="${y+54*k+28}">${s}</text>`:''}`;
 const flow=(p,col,on)=>`<path d="${p}" fill="none" stroke="#28565a" stroke-width="10" stroke-linecap="round"/>`+(on==null?'':`<path class="flow ${on?'':'off'}" d="${p}" stroke="${col}"/>`);
 const phone='<rect x="-20" y="-36" width="40" height="72" rx="9" fill="#e8f1ef"/><rect x="0" y="-36" width="20" height="72" rx="9" fill="#c5d8d6"/><rect x="-15" y="-29" width="30" height="54" rx="3" fill="#1b5a63"/><circle cy="30" r="2.5" fill="#113438"/>',
 laptop='<rect x="-34" y="-28" width="68" height="46" rx="6" fill="#e8f1ef"/><rect x="-28" y="-22" width="56" height="34" rx="2" fill="#1b5a63"/><path d="M-44 18h88l-6 12h-76z" fill="#c5d8d6"/>',
 globe='<circle r="34" fill="#1fa3c4"/><path d="M0-34a34 34 0 0 1 0 68a44 44 0 0 0 0-68" fill="#15829f"/><path d="M-34 0h68M-29-17h58M-29 17h58M0-34c-20 20-20 48 0 68M0-34c20 20 20 48 0 68" fill="none" stroke="#e8f1ef" stroke-width="2" opacity=".75"/>',
 house='<path d="M-38-2L0-36L38-2V32H-38z" fill="#e8f1ef"/><path d="M0-36L38-2V32H0z" fill="#c5d8d6"/><path d="M-46 2L0-39L46 2" fill="none" stroke="#f0714f" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/><rect x="-9" y="8" width="18" height="24" rx="2" fill="#1b5a63"/>',
 s=small?.62:1.18,board=`<g transform="translate(${c} ${y}) scale(${s})"><path d="M-76 58h160l-8 12h-144z" fill="#0a2326"/><rect x="-80" y="-58" width="160" height="116" rx="12" fill="#f0714f"/><path d="M80-30V46a12 12 0 0 1-12 12H-68a12 12 0 0 1-9-4z" fill="#cf5838"/><rect x="-70" y="-50" width="132" height="12" rx="2" fill="#23302f"/>${Array.from({length:13},(_,i)=>`<rect x="${-66+i*10}" y="-48" width="4" height="3" fill="#ffd9a0"/><rect x="${-66+i*10}" y="-43" width="4" height="3" fill="#ffd9a0"/>`).join('')}<rect x="-26" y="-24" width="50" height="50" rx="5" fill="#23302f"/><path d="M24-24v45a5 5 0 0 1-5 5h-45z" fill="#172120"/><text y="6" style="font-size:14px">${BOX=='Pi'?BOX:'Server'}</text><rect x="54" y="-22" width="34" height="28" rx="3" fill="#dfe9e7"/><rect x="54" y="12" width="34" height="28" rx="3" fill="#c5d8d6"/><rect x="-86" y="-16" width="16" height="22" rx="3" fill="#dfe9e7"/><rect x="-62" y="-26" width="22" height="16" rx="2" fill="#23302f"/><circle cx="-56" cy="42" r="5" fill="${tw?'#58d68a':'#23302f'}"/><circle cx="-40" cy="42" r="5" fill="${ag?'#58d68a':'#23302f'}"/></g>`;
 const q=(x1,y1,x2,y2)=>`M${x1} ${y1}C${(x1+x2)/2} ${y1} ${(x1+x2)/2} ${y2} ${x2} ${y2}`,px=88*s,o=56*k;
 $('#map').setAttribute('viewBox',`0 0 ${W} ${H}`);$('#map').style.height=H+'px';
 $('#map').innerHTML=flow(q(xl+o,yt,c-px,y-20*s),'#ffc83d',tw)+flow(q(c+px,y-20*s,xr-o,yt),'#ffc83d',tw)+flow(q(xl+o,yb,c-px,y+26*s),'#1fc7ee',ag)+flow(q(c+px,y+26*s,xr-o,yb),'#1fc7ee',ag)+board
 +node(xl,yt,small?'Away':'You, away from home','',phone)+node(xr,yt,small?'Network':'Network of the '+BOX,'',house)+node(xl,yb,small?'Devices':'Devices that use the '+BOX,'',laptop)+node(xr,yb,'Internet','',globe)
 +(small?'':`${tw==null?'':`<text x="${(xl+c-px)/2+10}" y="${yt-24}">Twingate</text>`}${ag==null?'':`<text x="${(xr+c+px)/2-10}" y="${yb+34}">AdGuard Home</text>`}`)}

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
let BOX='Pi',last=null,job=null,timer=null;

async function api(path,body){const r=await fetch('api/'+path,{signal:AbortSignal.timeout(35000),...(body?{method:'POST',headers:{'Content-Type':'application/json','X-Pi-Dashboard':'1'},body:JSON.stringify(body)}:{})});
 const d=await r.json().catch(()=>({error:`The ${BOX} gave an unexpected answer.`}));if(r.status==401&&path!='login'){gate();throw Object.assign(Error('Sign in first.'),{handled:true})}
 if(!r.ok)throw Object.assign(Error(d.error||'The request failed.'),{fields:d.fields||(d.field?{[d.field]:d.error}:null),answer:true,confirm:d.confirm});return d}

const extra={
 twingate:()=>'',adguard:()=>'',
 kuma:t=>(t.checks||[]).length?`<ul class="list">${t.checks.map(c=>`<li><span>${esc(c.name)}</span><b class="${{up:'good',down:'bad'}[c.status]||'soft'}">${{up:'Up',down:'Down',paused:'Paused',pending:'Waiting'}[c.status]}${c.status=='up'&&c.ms!=null?', '+ms(c.ms):''}</b></li>`).join('')}</ul>`:'',
 speedtest:()=>'',
 netalertx:t=>(t.devices||[]).length?`<ul class="list" aria-label="Newest devices">${t.devices.slice(0,5).map(c=>`<li><span>${esc(/^\(|^$/.test(c.name)?c.vendor||'Unknown device':c.name)}${c.new?' <b class="warn">New</b>':''}</span><b class="${c.online?'good':'soft'}">${esc(c.ip)}${c.online?', online':', offline'}</b></li>`).join('')}</ul>`:''};
const own={
 twingate:(t,d)=>[['Internet delay',ms(d.system.net)]],adguard:t=>[['DNS answer time',ms(t.dns_ms)]],
 kuma:t=>[['Checks up',t.counts?`${t.counts.up} of ${t.counts.all}`:'–']],
 speedtest:t=>{const r=(t.results||[]).at(-1);return [['Last test',r?dur(Math.max(0,Date.now()/1000-r[0]))+' ago':'–']]},
 netalertx:t=>[['Devices online',t.counts?`${t.counts.online} of ${t.counts.all}`:'–']]};

function draw(d){const T=d.tools,y=d.system,ids=Object.keys(T),inst=ids.filter(i=>T[i].installed),miss=ids.filter(i=>!T[i].installed),bad=inst.filter(i=>T[i].state[0]!='good'),busy=d.job?.state=='running';
 $('#head').textContent=!inst.length?`Your ${BOX} is ready`:bad.length?(bad.length==1?T[bad[0]].name+' needs attention':bad.length+' tools need attention'):inst.length==1?T[inst[0]].name+' is healthy':'All '+inst.length+' tools are healthy';
 $('#sub').textContent=(inst.length?'':'Install your first tool below. ')+`${y.host} at ${y.addr||'no network address'}, on for ${dur(y.up)}`;document.title=(!inst.length?'':bad.length?'Problem: ':'Healthy: ')+'Pi dashboard';
 const free=(y.memTotal-y.mem)/1e6,act=document.activeElement?.dataset?.key,opened=[...document.querySelectorAll('#main details[open]')].map(e=>e.id),
 meter=(n,v,p,hot)=>`<div><div class="soft">${n}</div><dd>${v}</dd><div class="bar"><i class="${p>hot?'hot':''}" style="width:${Math.max(1,Math.min(100,p||0))}%"></i></div></div>`;
 const card=i=>{const t=T[i];return `<section class="svc card"><div class="row"><h2>${esc(t.name)}${t.version?`<span class="ver">${esc(t.version)}</span>`:''}</h2>${pill(...t.state)}</div>${facts([['Running for',dur(t.up)],['Memory',mb(t.mem)],...own[i](t,d)])}${t.age>30?`<p class="hint">The ${BOX} is busy. These values are ${dur2(t.age)} old.</p>`:''}${strip(t.history||[],t.name)}${extra[i](t)}
 <div class="acts">${t.port?`<a class="btn" data-key="o${i}" href="http://${esc(location.hostname.includes(':')?'['+location.hostname.replace(/[\[\]]/g,'')+']':location.hostname)}:${t.port}/" target="_blank" rel="noopener">Open</a>`:''}
 ${t.actions.includes('configure')?`<button data-key="c${i}" data-do="configure" data-tool="${i}" ${busy?'disabled':''}>Settings</button>`:''}${t.actions.includes('update')?`<button data-key="u${i}" data-do="update" data-tool="${i}" ${busy?'disabled':''}>Update</button>`:''}
 ${t.actions.length?t.login?`<span class="hint">Sign in as ${esc(t.login)}</span>`:'':'<span class="hint">Installed by another program</span>'}</div></section>`};
 const add=i=>{const t=T[i],low=t.memory>free;return `<section class="add"><h2>${esc(t.name)}</h2><p>${esc(t.about)}</p><p class="hint">Uses about ${t.memory} MB of memory. From: ${esc(t.source)}.</p>${low?`<p class="hint warn">The ${BOX} has only ${Math.round(free)} MB of free memory.</p>`:''}
 <div class="acts"><button class="main" data-key="i${i}" data-do="install" data-tool="${i}" ${busy?'disabled':''}>Install</button><a href="${esc(t.home)}" target="_blank" rel="noopener">About this tool</a></div></section>`};
 const q=T.adguard.installed&&T.adguard.dns,pct=q&&q.total?100*q.blocked/q.total:0,sp=T.speedtest.installed?(T.speedtest.results||[]):null,l=sp?.at(-1);
 $('#main').innerHTML=inst.map(card).join('')
 +(q?`<section class="wide"><div class="row"><h2>DNS requests in the last 24 hours</h2><div class="key"><span><i style="background:var(--allow)"></i>Allowed</span><span><i style="background:var(--block)"></i>Blocked</span></div></div>
 ${q.total?`<svg id="bars" role="img" aria-label="${num(q.total)} requests, ${num(q.blocked)} blocked. The table below has the values."></svg><details id="t1"><summary>Show as a table</summary><table><tr><th>Hour</th><th>Allowed</th><th>Blocked</th></tr>${q.hours.filter(r=>r[1]).map(r=>`<tr><td>${hour(r[0])}</td><td>${num(r[1]-r[2])}</td><td>${num(r[2])}</td></tr>`).join('')}</table></details>`:`<p class="empty">No device uses the ${BOX} for DNS yet. Set the ${BOX} as the DNS server in your router, and the requests will show here.</p>`}</section>
 <section class="side"><h2>Blocked</h2><p class="big" style="margin-top:10px">${q.total?(pct<10?pct.toFixed(1):Math.round(pct))+'%':'–'}</p><p class="soft">${q.total?`${num(q.blocked)} of ${num(q.total)} requests`:'No requests yet'}. ${num(q.rules)} block rules are active.</p>
 ${q.top.length?`<ol aria-label="Domains blocked most often">${q.top.map(([n,c])=>`<li><i style="width:${100*c/q.top[0][1]}%"></i><span title="${esc(n)}">${esc(n)}</span><b>${num(c)}</b></li>`).join('')}</ol>`:''}</section>`:'')
 +(sp?`<section class="wide"><div class="row"><h2>Internet speed, in Mbit/s</h2><div class="key"><span><i style="background:var(--allow)"></i>Download</span><span><i style="background:var(--block)"></i>Upload</span></div></div>
 ${sp.length>1?`<svg id="speed" role="img" aria-label="Internet speed of the last ${sp.length} tests. The table below has the values."></svg><details id="t2"><summary>Show as a table</summary><table><tr><th>Time</th><th>Download</th><th>Upload</th><th>Delay</th></tr>${[...sp].reverse().map(r=>`<tr><td>${day(r[0])}</td><td>${r[1]}</td><td>${r[2]}</td><td>${ms(r[3])}</td></tr>`).join('')}</table></details>`:'<p class="empty">The graph starts after 2 speed tests.</p>'}</section>
 <section class="side"><h2>Last speed test</h2><p class="big" style="margin-top:10px">${l?Math.round(l[1]):'–'}</p><p class="soft">Mbit/s download</p>${l?`<dl style="grid-template-columns:repeat(2,1fr)"><div><dt>Upload</dt><dd>${Math.round(l[2])}</dd></div><div><dt>Delay</dt><dd>${ms(l[3])}</dd></div></dl>`:''}</section>`:'')
 +`<section class="full"><h2>${esc(y.model||'The '+BOX)}</h2><div class="meters">${meter('Processor',y.cpu+'%',y.cpu,85)}${meter('Temperature',y.temp==null?'–':Math.round(y.temp)+' °C',y.temp,75)}${meter('Memory',mb(y.mem)+' of '+mb(y.memTotal),100*y.mem/y.memTotal,85)}${meter('Storage',mb(y.disk)+' of '+mb(y.diskTotal),100*y.disk/y.diskTotal,85)}</div></section>`
 +(miss.length?`<h2 class="group">${inst.length?'Add more tools':'Tools that you can install'}</h2>${miss.map(add).join('')}`:'');
 opened.forEach(i=>{const e=document.getElementById(i);if(e)e.open=true});if(act)document.querySelector(`[data-key="${act}"]`)?.focus({preventScroll:true});map(d);bars(d);speed(d)}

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
async function load(){if($('#app').hidden)return;try{last=await api('status');BOX=last.system.box||'Pi';document.body.className='';draw(last);$('#when').textContent='Updated '+new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit',second:'2-digit'});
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
 logout:()=>api('logout',{}).then(()=>gate()),close:()=>$('#dialog').close(),seen:()=>{try{localStorage.seenTask=job.started}catch(e){}$('#task').hidden=true}};
document.addEventListener('click',e=>{const b=e.target.closest('[data-do]');if(b)DO[b.dataset.do](b.dataset.tool)});

async function gate(){clearTimeout(timer);if($('#dialog').open)$('#dialog').close();let s;try{s=await (await fetch('api/session')).json()}catch(e){setTimeout(gate,4000);return}
 $('#app').hidden=!s.signedIn;$('#gate').hidden=s.signedIn;if(s.signedIn){job=null;return load()}
 const f=s.setup?[{id:'code',label:'Setup code',type:'text',help:'The installer shows this code in the terminal.'},{id:'password',label:'New dashboard password',type:'password',help:'At least 10 characters.'},{id:'again',label:'The same password again',type:'password'}]:[{id:'password',label:'Password',type:'password',auto:'current-password'}];
 $('#gate').innerHTML=`<form class="gate" novalidate><h1>${s.setup?'Set up your dashboard':'Pi dashboard'}</h1>${f.map(input).join('')}<p class="err" id="ferr" role="alert"></p><button class="main">${s.setup?'Set the password':'Sign in'}</button>${s.setup?'':'<p class="hint" style="margin-top:16px">If you forget the password, run this on the computer of the dashboard: sudo pi-dashboard reset-password</p>'}</form>`;
 $('#gate form').onsubmit=e=>submit(e,async v=>{if(s.setup&&v.password!=v.again)throw Object.assign(Error(''),{fields:{again:'The 2 passwords are different.'}});await api(s.setup?'setup':'login',v);await gate()});$('#gate input').focus()}
const tip=$('#tip');document.addEventListener('pointermove',e=>{const t=e.target.closest?.('[data-tip]');tip.style.opacity=t?1:0;const c=$('#cross');if(c){const x=t?.dataset.x;c.setAttribute('opacity',x?.5:0);if(x)c.setAttribute('d',`M${x} 8V194`)}if(t){tip.textContent=t.dataset.tip.replace(/\\n/g,'\n');tip.style.left=Math.min(innerWidth-tip.offsetWidth-10,e.clientX+14)+'px';tip.style.top=Math.max(6,e.clientY-tip.offsetHeight-12)+'px'}});
let wait;addEventListener('resize',()=>{clearTimeout(wait);wait=setTimeout(()=>last&&!$('#app').hidden&&(map(last),bars(last),speed(last)),100)});
gate();setInterval(()=>document.hidden||load(),10000);document.addEventListener('visibilitychange',()=>document.hidden||load());
}
