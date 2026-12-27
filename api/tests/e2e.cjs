const {chromium}=require('playwright');const {spawn}=require('child_process');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{const srv=spawn('bun',[__dirname+'/../index.tsx'],{env:{...process.env,PORT:'3456',SPEED:'0.05',THINK:'25',TABLES_FILE:'',GAMES_DIR:'',MONGO_URL:''},stdio:'inherit'});await wait(5000);
const b=await chromium.launch();const U='http://localhost:3456/';const errs=[];
const pg=async(w,h)=>{const c=await b.newContext({viewport:{width:w,height:h}});const p=await c.newPage();
 await p.route(/fonts\.g/,r=>r.abort());
 p.on('pageerror',e=>errs.push(e.message));return p};
const enter=async(p,code,name,seat=0)=>{await p.fill('#cd',code);await p.click('#go:enabled');await p.waitForSelector('.mid img');if(name){await p.click('[data-a=ask][data-v="'+seat+'"]');await p.fill('#who input[maxlength]',name);await p.check('#who [name=vx][value=f]');await p.click('#who .go');await p.waitForFunction(()=>st.seat>=0)}};
// passes, or opens with 28 in an allowed suit when nobody has bid yet: then there is no Pass button
const call=async(p,t)=>{if(await p.evaluate(()=>st&&st.g&&st.g.phase==='bid'&&st.g.turn===st.seat&&!st.g.high)){if(await p.$('[data-a=pass]'))errs.push('first bidder sees Pass');await p.click('.suit:enabled',{timeout:t}).catch(()=>{});await p.click('[data-k=bb]:enabled',{timeout:t}).catch(()=>{});opened++}else await p.click('[data-a=pass]',{timeout:t}).catch(()=>{})};let opened=0;
try{
// solo
const s=await pg(390,844);await s.goto(U);await s.screenshot({path:'a_home.png'});await enter(s,'solo1','Arun');await s.click('[data-a=ready]');
const play=async(p,shot)=>{let bids=0,cards=0;for(let i=0;i<900;i++){const g=await p.evaluate(()=>st&&st.g&&{ph:st.g.phase,t:st.g.turn===st.seat,over:!!st.g.result,n:st.g.seen.length});
 if(g&&g.over)return {bids,cards};
 if(g&&g.t&&g.ph==='bid'){if(shot&&!bids){await p.click('.suit:enabled');await p.screenshot({path:shot+'_bid.png'});if(await p.evaluate(()=>st.g.high===null||st.g.high.n<33))await p.click('[data-a=bid]').catch(()=>{});else await call(p,500)}else await call(p,500);bids++}
 else if(g&&g.t&&g.ph==='play'){const q='.hand .can';if(shot&&cards===3)await p.screenshot({path:shot+'_play.png'});await p.click(q,{timeout:500}).catch(()=>{});cards++}
 await wait(25)}throw 'timeout '+JSON.stringify(await p.evaluate(()=>st))};
console.log('solo',await play(s,'b'));await s.screenshot({path:'c_done.png'});await s.click('[data-a=ready]');console.log('solo2',await play(s));
await s.reload();await s.waitForSelector('.mat');console.log('reload seat',await s.evaluate(()=>[st.seat,st.g.tables]));
// laptop + 3 phones
const L=await pg(1280,800);await L.goto(U);await L.evaluate(()=>{window.spokenLog=[];const o=speechSynthesis.speak.bind(speechSynthesis);speechSynthesis.speak=u=>{spokenLog.push([u.text,u.pitch]);setTimeout(()=>u.onend&&u.onend(),10)};play=(l,done)=>setTimeout(done,10)}); // the game waits for the voices, so here they take no time
await enter(L,'fri day');await L.waitForSelector('.mid img');const code=await L.evaluate(()=>st.code);await wait(300);await L.screenshot({path:'d_lobby.png'});
const ph=[];for(const [k,n] of [[0,'Arun'],[2,'Friend 1'],[4,'<b>x</b>']]){const p=await pg(390,700);await p.goto(U+'?t='+code);await p.click('[data-a=pickseat][data-v="'+k+'"]');await p.fill('#nm',n);await p.check('#nf [name=vx][value=m]');await p.click('[data-k=take]');await p.waitForSelector('.mat');ph.push(p)}
console.log('seats',await Promise.all(ph.map(p=>p.evaluate(()=>st.seat))));
console.log('parse',await L.evaluate(()=>JSON.stringify(['plus one spade','+1 spades','30 hearts','hearts thirty two','Arun, plus one spade','pass','double','28 no trump','29 noes','what do you have','two clubs','hearts 40','plus two dice','plus one only diamond','only one diamond'].map(x=>[x,parseCall(x)]))));
await Promise.all(ph.map(p=>p.click('[data-a=ready]')));await wait(150);
const V=await pg(390,700);await V.goto(U);await V.fill('#cd',code);await V.waitForFunction(()=>kind==='watch');console.log('viewer button',await V.innerText('#go'));await V.click('#go');await V.waitForSelector('.mat');console.log('viewer sees',await V.evaluate(()=>[st.seat,st.g.hand.length,'hands' in st.g,document.querySelectorAll('.hand,.bid').length]));await V.screenshot({path:'f_viewer.png'});await V.click('[data-a=menu]');await V.click('[data-m=askleave]');await wait(200);console.log('after viewer left',await L.evaluate(()=>!!st.g),await V.evaluate(()=>st));
// voice call on the table for whoever's turn it is
for(let i=0;i<200;i++){if(await L.evaluate(()=>st.g&&st.g.phase==='bid'&&!st.seats[st.g.turn].bot&&(st.g.high?st.g.high.n:0)<56))break;await wait(20)}
console.log('call',await L.evaluate(async()=>{const t=st.g.turn;offer(parseCall('plus one spade'));confirmPend();await new Promise(r=>setTimeout(r,60));return [t,JSON.stringify(st.g.bids.filter(b=>b.voice))]}));
console.log('hands private',await L.evaluate(()=>[st.g.hand.length,'hands' in st.g]),await ph[0].evaluate(()=>[st.g.hand.length,'hands' in st.g]));
const res=await Promise.all(ph.map(p=>play(p)));console.log('3p',res,await L.evaluate(()=>JSON.stringify([st.g.got,st.g.tables,spokenLog.slice(0,14)])));
await Promise.all(ph.map(p=>p.click('[data-a=ready]')));for(let i=0;i<400;i++){if(await L.evaluate(()=>st.g.trick.length>=2))break;for(const p of ph)await call(p,40);for(const p of ph){await p.click('.hand .can',{timeout:30}).catch(()=>{});}}
await L.screenshot({path:'e_table.png'});
// one phone goes away: the game waits. Then somebody leaves: it ends for everyone.
await ph[1].context().close();await wait(300);console.log('away keeps seat',await L.evaluate(()=>[st.seats[2].name,st.seats[2].bot,st.seats[2].on]));
console.log('overflow',await ph[0].evaluate(()=>document.documentElement.scrollWidth));
await ph[0].click('[data-a=menu]');await ph[0].click('[data-m=askleave]');await ph[0].click('[data-m=leave]');await wait(300);console.log('left ends it',await L.evaluate(()=>[st,document.querySelector('#err').textContent]),await ph[2].evaluate(()=>st));
}catch(e){console.log('FAIL',e)}console.log('opened first',opened,'errs',errs);await b.close();srv.kill();process.exit()})()
