'use strict';
/* The live picture at the top. Each part shows a real state: the devices that NetAlertX sees, the requests that AdGuard Home
   allows or blocks, the router, the internet and the remote access. It shows no numbers, because the cards have them. */
const Scene=(()=>{
const C={bg:'#113438',line:'#28565a',ink:'#f0f7f5',soft:'#a5c3c2',allow:'#2fb6da',block:'#f0714f',good:'#58d68a',bad:'#ff8a7a',warn:'#ffc83d'},TAU=Math.PI*2,calm=matchMedia('(prefers-reduced-motion:reduce)');
let cv,g,W=0,H=0,s=null,P=null,dev=[],parts=[],rings=[],due=0,away=0,before=0,seen=true,raf=0,spin=0;
const globe=Array.from({length:300},(_,i)=>{const y=1-2*(i+.5)/300,r=Math.sqrt(1-y*y),a=i*2.39996;return [r*Math.cos(a),y,r*Math.sin(a)]});
const bez=(p,t)=>{const u=1-t,a=u*u*u,b=3*u*u*t,c=3*u*t*t,d=t*t*t;return [a*p[0]+b*p[2]+c*p[4]+d*p[6],a*p[1]+b*p[3]+c*p[5]+d*p[7]]};
const curve=(p,col,w,al,dash)=>{g.globalAlpha=al;g.strokeStyle=col;g.lineWidth=w;g.setLineDash(dash||[]);g.beginPath();g.moveTo(p[0],p[1]);g.bezierCurveTo(p[2],p[3],p[4],p[5],p[6],p[7]);g.stroke();g.setLineDash([]);g.globalAlpha=1};
const dot=(x,y,r,col,al=1)=>{g.globalAlpha=al;g.fillStyle=col;g.beginPath();g.arc(x,y,r,0,TAU);g.fill();g.globalAlpha=1};
const ring=(x,y,r,col,w,al=1,a=0,b=TAU)=>{g.globalAlpha=al;g.strokeStyle=col;g.lineWidth=w;g.beginPath();g.arc(x,y,r,a,b);g.stroke();g.globalAlpha=1};
const text=(t,x,y,col=C.ink,w=600)=>{g.font=`${w} ${W<640?12:15}px ui-rounded,"SF Pro Rounded","Segoe UI",system-ui,sans-serif`;g.textAlign='center';g.fillStyle=col;const m=W<640?W*.3:220;while(t.length>4&&g.measureText(t).width>m)t=t.slice(0,-2).trimEnd()+'…';g.fillText(t,x,y)};

function layout(){const k=Math.min(devicePixelRatio||1,2);W=cv.clientWidth;const small=W<640;H=small?230:300;cv.style.height=H+'px';cv.width=W*k;cv.height=H*k;g.setTransform(k,0,0,k,0,0);
 const y=H/2-(small?4:0),R=small?46:92,gx=W-R-(small?6:46),lx=small?52:Math.max(130,W*.13),hx=small?W*.47:W*.45;
 P={y,R,gx,lx,hx,rx:(hx+gx-R)/2+(small?4:10),hr:small?25:38,small,base:H-(small?14:12)};
 const n=s?s.devices.length:0,sp=Math.min(small?9.5:17,(small?46:98)/Math.sqrt(Math.max(n,1)));
 dev=(s?s.devices:[]).map((d,i)=>{const a=i*2.39996+.6,r=sp*Math.sqrt(i+.5);return {...d,x:lx+r*Math.cos(a),y:y+r*Math.sin(a),f:i*1.7}});
 parts=[];rings=[]}
const link=(d,x=d.x,y=d.y)=>[x,y,x+(P.hx-x)*.45,y,P.hx-(P.hx-x)*.35,P.y,P.hx-P.hr-5,P.y];
const out=()=>[P.hx+P.hr+5,P.y,P.rx,P.y,P.rx,P.y,P.gx-P.R-6,P.y];
const arc=()=>{const top=P.y-(P.small?78:128);return [P.gx-P.R*.62,P.y-P.R*.82,P.gx-P.R*1.5,top,P.hx+(P.gx-P.hx)*.22,top,P.hx+P.hr*.5,P.y-P.hr-6]};

function draw(now){const t=now/1000,dt=Math.min(.1,t-before);before=t;g.clearRect(0,0,W,H);if(!s||!P)return;
 const {y,R,gx,lx,hx,rx,hr}=P,still=calm.matches,up=s.internet!=='bad',on=dev.filter(d=>d.on),flow=s.requests>0&&on.length;
 /* Lines */
 for(const d of on)curve(link(d),d.isNew?C.warn:C.allow,1,.16);
 if(!dev.length)curve([lx+hr*.7,y,lx+60,y,hx-80,y,hx-hr-5,y],C.allow,1.5,.35);
 const o=out(),mid=rx;curve([o[0],y,o[0],y,mid,y,mid-13,y],s.router==='bad'?C.bad:C.allow,2,.45,s.router==='bad'?[3,7]:null);curve([mid+13,y,mid+13,y,o[6],y,o[6],y],up?C.allow:C.bad,2,up?.45:.9,up?null:[3,7]);
 if(s.remote){const a=arc();curve(a,s.remote==='good'&&up?C.good:C.bad,1.5,.45,[2,6])}
 /* New dots. More requests in the last hour give more dots. The share of blocked dots is the real share. */
 if(!still){due-=dt;if(due<=0){due=flow?1/(.6+Math.log10(1+s.requests)*1.1)*(.5+Math.random()):2.4;
   if(flow){const b=Math.random()<s.blocked;parts.push({p:link(on[Math.random()*on.length|0]),t:0,v:.55,col:b?C.block:C.allow,end:b?'block':'pass'})}else if(up)parts.push({p:out(),t:0,v:.5,col:C.allow})}
  away-=dt;if(s.remote==='good'&&up&&away<=0){away=1.5;parts.push({p:arc(),t:0,v:.42,col:C.good,end:'home'})}
  parts=parts.filter(q=>{q.t+=dt*q.v;if(q.t<1)return true;if(q.end==='block')rings.push({t:0,col:C.block});if(q.end==='pass'&&up)parts2.push({p:out(),t:0,v:.6,col:C.allow});return false});parts.push(...parts2.splice(0));
  rings=rings.filter(r=>(r.t+=dt*1.5)<1);spin+=up?dt*.16:0}
 for(const q of still?[]:parts)for(let i=0;i<7;i++){const e=q.t-i*.014;if(e<0)break;const [x,z]=bez(q.p,e);dot(x,z,2.7-i*.28,q.col,1-i*.14)}
 /* Devices */
 for(const d of dev){const w=still?0:1,x=d.x+w*Math.sin(t*.5+d.f)*1.4,z=d.y+w*Math.cos(t*.4+d.f)*1.4,r=P.small?3.2:5.2;if(d.on)dot(x,z,r+4,d.isNew?C.warn:C.allow,.13);dot(x,z,r,d.on?(d.isNew?C.warn:'#7fd4ea'):C.line);
  if(d.isNew&&d.on)ring(x,z,r+4+(still?2:3*(1+Math.sin(t*2.4))),C.warn,1.5,.7)}
 if(!dev.length){ring(lx,y,hr*.7,C.allow,1.5,.6);for(let i=0;i<3;i++)dot(lx+(i-1)*(hr*.36),y,2.8,'#7fd4ea')}
 /* This server */
 const hc=s.state==='bad'?C.bad:s.state==='warn'?C.warn:C.good;dot(hx,y,hr+4,C.bg);dot(hx,y,hr,'#1a474b');ring(hx,y,hr,C.line,1.5);
 if(s.shield)for(let i=0;i<3;i++){const a=(still?0:t*.35)+i*TAU/3;ring(hx,y,hr+5,C.block,2.5,.85,a,a+1.25)}
 for(const r of rings)ring(hx,y,hr+5+r.t*20,r.col,2.5*(1-r.t),1-r.t);
 const bw=hr*1.02,bh=hr*.29;for(let i=0;i<3;i++){const by=y-bh*1.75+i*bh*1.25;g.fillStyle='#d3e6e4';g.beginPath();g.roundRect(hx-bw/2,by,bw,bh,bh*.3);g.fill();dot(hx-bw/2+bh*.6,by+bh/2,bh*.21,i||still||Math.sin(t*3)>-.5?(i?'#1a474b':hc):'#1a474b')}
 /* Router */
 dot(rx,y,13,C.bg);dot(rx,y,11,'#1a474b');ring(rx,y,11,s.router==='bad'?C.bad:C.soft,1.5,.9);g.strokeStyle=C.ink;g.lineWidth=1.6;g.lineCap='round';for(const m of [-1,1]){g.beginPath();g.moveTo(rx-4.5*m,y+2.4*m);g.lineTo(rx+4.5*m,y+2.4*m);g.lineTo(rx+2*m,y+4.9*m*1);g.stroke()}
 /* Internet */
 const gc=up?C.allow:C.bad,gr=g.createRadialGradient(gx,y,R*.2,gx,y,R*1.25);gr.addColorStop(0,up?'#1fa3c42e':'#ff8a7a22');gr.addColorStop(1,'#1fa3c400');g.fillStyle=gr;g.beginPath();g.arc(gx,y,R*1.25,0,TAU);g.fill();ring(gx,y,R+2,gc,1,.35);
 const cs=Math.cos(spin),sn=Math.sin(spin);for(const [a,b,c] of globe){const x=a*cs+c*sn,z=c*cs-a*sn,q=b*.94-z*.34,f=z*.94+b*.34;dot(gx+x*R*.95,y+q*R*.95,(P.small?.8:1.15)+(f>0?f*.8:0),f>0?(up?'#8fdcf0':C.bad):gc,f>0?.35+f*.6:.13)}
 /* Names */
 const b=P.base;text(s.label,lx,b);text(s.host,hx,P.small?b:y+hr+34);if(!P.small||s.router==='bad')text('Router',rx,y+(P.small?28:36),s.router==='bad'?C.bad:C.soft,500);text('Internet',gx,b,up?C.ink:C.bad);
 if(s.remote&&!P.small)text('Remote access',(hx+gx-R*.6)/2-18,y-hr-84,s.remote==='good'&&up?C.soft:C.bad,500)}
const parts2=[];
function frame(now){raf=0;if(document.hidden||!seen||!cv.clientWidth)return;if(calm.matches){draw(now);return}if(now/1000-before>=.03)draw(now);raf=requestAnimationFrame(frame)}      /* At most 30 pictures each second. */
const go=()=>{if(!raf&&cv)raf=requestAnimationFrame(frame)};
function start(){cv=document.querySelector('#scene');g=cv.getContext('2d');new IntersectionObserver(e=>{seen=e.at(-1).isIntersecting;go()}).observe(cv);document.addEventListener('visibilitychange',go);calm.addEventListener('change',go);new ResizeObserver(()=>{if(s&&cv.clientWidth&&cv.clientWidth!==W){layout();go()}}).observe(cv);
 cv.addEventListener('pointermove',e=>{const r=cv.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top,d=dev.map(d=>[Math.hypot(d.x-x,d.y-y),d]).sort((a,b)=>a[0]-b[0])[0];if(d&&d[0]<12)cv.dataset.tip=d[1].tip;else delete cv.dataset.tip},true)}
return {set(v){if(!cv)start();const key=v.devices.map(d=>d.tip).join()+v.devices.length;const fresh=!s||key!==s.key;s={...v,key};if((fresh||!W)&&cv.clientWidth)layout();cv.setAttribute('aria-label',v.aria);go()}}
})();
