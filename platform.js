(function(){
"use strict";
const db=window.supabase.createClient(window.SUPABASE_URL,window.SUPABASE_PUBLISHABLE_KEY),
 app=document.getElementById("app"),userbar=document.getElementById("userbar");
let user,profile;
const $=s=>document.querySelector(s),
 esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

/* ---------- Sign in / sign up ---------- */
function authScreen(){
 userbar.innerHTML="";
 app.innerHTML=`<section class="auth-wrap"><div class="auth-card"><div class="eyebrow">VOCABULARY • RETENTION • PROGRESS</div><h1>Build your vocabulary.<br><span>Remember it for good.</span></h1><p class="muted">Students can create an account with a username, name and password.</p><div class="tabs"><button class="tab active" data-tab="login">Sign in</button><button class="tab" data-tab="signup">Create student account</button></div><form id="authform"><label id="namelabel" hidden>Full name<input id="fullname" autocomplete="name" placeholder="Your full name"></label><label>Username (teacher may use email)<input id="username" required maxlength="254" autocomplete="username" placeholder="e.g. ali_2008"></label><label>Password<input id="password" type="password" required minlength="8" autocomplete="current-password" placeholder="At least 8 characters"></label><button class="primary wide" id="authsubmit">Sign in</button><p id="authmsg" class="muted"></p></form></div></section>`;
 let mode="login";
 document.querySelectorAll("[data-tab]").forEach(b=>b.onclick=()=>{
  mode=b.dataset.tab;
  document.querySelectorAll("[data-tab]").forEach(x=>x.classList.toggle("active",x===b));
  $("#namelabel").hidden=mode!=="signup";
  $("#fullname").required=mode==="signup";
  $("#authsubmit").textContent=mode==="signup"?"Create student account":"Sign in";
  $("#authmsg").textContent="";
  $("#username").placeholder=mode==="signup"?"Choose a username":"Your username";
 });
 $("#authform").onsubmit=async e=>{
  e.preventDefault();
  const btn=$("#authsubmit");btn.disabled=true;
  try{
   const username=$("#username").value.trim().toLowerCase(),isEmail=username.includes("@");
   if(mode==="signup"&&isEmail)throw new Error("Choose a username without @ or an email address.");
   if(mode==="signup"&&!/^[a-z0-9_-]{3,24}$/.test(username))throw new Error("Use 3–24 letters, numbers, underscores or hyphens for your username.");
   if(mode==="login"&&!isEmail&&!/^[a-z0-9_-]{3,24}$/.test(username))throw new Error("Use 3–24 letters, numbers, underscores or hyphens for your username.");
   const authEmail=isEmail?username:`${username}@students.vocabmasters.invalid`;
   const r=mode==="signup"
    ?await db.auth.signUp({email:authEmail,password:$("#password").value,options:{data:{username,full_name:$("#fullname").value.trim()}}})
    :await db.auth.signInWithPassword({email:authEmail,password:$("#password").value});
   if(r.error)throw r.error;
   $("#authmsg").textContent=mode==="signup"&&!r.data.session?"Account created. Please sign in.":"Signed in.";
   if(r.data.session)await boot();
  }catch(err){$("#authmsg").textContent=err.message}
  finally{btn.disabled=false}
 };
}

async function boot(){
 const {data:{user:u}}=await db.auth.getUser();
 user=u;
 if(!user){authScreen();return}
 const {data:p,error}=await db.from("profiles").select("id,email,username,name,role").eq("id",user.id).single();
 if(error){app.innerHTML="<h2>Profile error</h2><p>"+esc(error.message)+"</p>";return}
 profile=p;
 userbar.innerHTML=`<span class="user-name">${esc(p.name||p.email)}</span><button id="signout" class="small-btn">Sign out</button>`;
 $("#signout").onclick=async()=>{await db.auth.signOut();authScreen()};
 if(p.role==="teacher")teacherNotice();else await studentHome();
}

/* Teacher tools live in their own pages now. */
function teacherNotice(){
 app.innerHTML='<section class="panel center"><div class="eyebrow">TEACHER ACCOUNT</div><h1>Welcome, '+esc(profile.name||"teacher")+'</h1><p class="muted">Your teacher tools are on their own pages.</p><div class="role-links"><a class="primary" href="teacher/">Teacher dashboard</a><a class="secondary" href="worksheets/">Worksheet Studio</a></div></section>';
}

/* ---------- Study activity heatmap ---------- */
function dateKey(d){return new Date(d).toLocaleDateString("en-CA")}
function retentionPanel(reviews){
 const counts=new Map();
 reviews.forEach(r=>{const k=dateKey(r.reviewed_at);counts.set(k,(counts.get(k)||0)+1)});
 const today=new Date();today.setHours(0,0,0,0);
 const start=new Date(today);start.setDate(start.getDate()-363);start.setDate(start.getDate()-start.getDay());
 let cells="",months="",lastMonth="";
 for(let w=0;w<53;w++){for(let d=0;d<7;d++){
  const date=new Date(start);date.setDate(start.getDate()+w*7+d);
  const key=dateKey(date),n=counts.get(key)||0,level=n===0?0:n<5?1:n<15?2:n<30?3:4;
  if(d===0&&date.getMonth()!==lastMonth){months+='<span style="grid-column:'+(w+1)+'">'+date.toLocaleDateString(undefined,{month:"short"})+'</span>';lastMonth=date.getMonth()}
  cells+='<i class="heat-cell heat-'+level+'" data-heat-day="'+key+'" tabindex="0" role="button" title="'+key+': '+n+' reviews"></i>';
 }}
 const total=reviews.length,active=[...counts.keys()].filter(k=>counts.get(k)>0).sort(),first=active[0];
 const elapsed=first?Math.max(1,Math.floor((today-new Date(first+"T00:00:00"))/86400000)+1):0;
 const avg=elapsed?Math.round(total/elapsed):0,daysLearned=active.length,learnedPct=Math.round(daysLearned/364*100);
 let longest=0,run=0,previous=null;
 for(const k of active){const dt=new Date(k+"T00:00:00");if(previous&&Math.round((dt-previous)/86400000)===1)run++;else run=1;longest=Math.max(longest,run);previous=dt}
 let streak=0,cursor=new Date(today);const todayKey=dateKey(today);
 if(!counts.has(todayKey))cursor.setDate(cursor.getDate()-1);
 while(counts.has(dateKey(cursor))){streak++;cursor.setDate(cursor.getDate()-1)}
 return '<section class="panel retention-panel"><div class="retention-title"><h2>Study activity</h2><span class="muted">Daily reviews · last 12 months</span></div><div class="heatmap-scroll"><div class="heatmap-months">'+months+'</div><div class="heatmap-grid">'+cells+'</div></div><div id="heat-detail" class="heat-detail">Select a day to see its review activity.</div><div class="heatmap-legend"><span>Less</span><i class="heat-cell heat-0"></i><i class="heat-cell heat-1"></i><i class="heat-cell heat-2"></i><i class="heat-cell heat-3"></i><i class="heat-cell heat-4"></i><span>More</span></div><div class="retention-metrics"><div><b>'+avg+'</b><span>Daily average</span></div><div><b>'+learnedPct+'%</b><span>Days learned</span></div><div><b>'+longest+' days</b><span>Longest streak</span></div><div><b>'+streak+' days</b><span>Current streak</span></div></div></section>';
}

/* ---------- Student home ---------- */
async function studentHome(){try{
 const [a,e,s,pr,dk]=await Promise.all([
  db.from("vocabulary_assignments").select("set_id,due_at").eq("student_id",user.id),
  db.from("review_events").select("item_id,is_correct,reviewed_at,rating,interval_days,duration_seconds").eq("student_id",user.id),
  db.from("vocabulary_sets").select("id,title,description,level,deck_id").eq("is_published",true),
  db.from("student_card_progress").select("item_id,due_at,interval_days,ease_factor,repetitions").eq("student_id",user.id),
  db.from("decks").select("id,title")
 ]);
 for(const q of [a,e,s,pr,dk])if(q.error)throw q.error;
 const assigned=a.data||[],ids=[...new Set(assigned.map(x=>x.set_id))],allSets=(s.data||[]).filter(x=>ids.includes(x.id)),reviews=e.data||[],progress=pr.data||[];
 const {data:items,error:itemsError}=ids.length?await db.from("vocabulary_items").select("id,set_id").in("set_id",ids):{data:[],error:null};
 if(itemsError)throw itemsError;
 const pmap=new Map(progress.map(x=>[x.item_id,x])),now=Date.now(),deckRows=new Map();
 for(const set of allSets){
  const key=set.deck_id||"standalone",title=(dk.data||[]).find(d=>d.id===set.deck_id)?.title||"Standalone";
  if(!deckRows.has(key))deckRows.set(key,{id:key,title,sets:[],fresh:0,learn:0,due:0});
  deckRows.get(key).sets.push(set);
 }
 for(const item of items||[]){
  const set=allSets.find(x=>x.id===item.set_id);if(!set)continue;
  const row=deckRows.get(set.deck_id||"standalone"),p=pmap.get(item.id);
  if(!p)row.fresh++;else if(Number(p.interval_days||0)<1)row.learn++;else if(new Date(p.due_at).getTime()<=now)row.due++;
 }
 const passed=x=>x.rating?x.rating!=="again":x.is_correct;
 const recent=reviews.filter(x=>new Date(x.reviewed_at).getTime()>=now-30*86400000),acc=recent.length?Math.round(recent.filter(passed).length/recent.length*100):0;
 const mature=reviews.filter(x=>Number(x.interval_days||0)>=21),matureRate=mature.length?Math.round(mature.filter(passed).length/mature.length*100):null;
 const due=progress.filter(x=>new Date(x.due_at).getTime()<=now).length,available=allSets.map(x=>({...x,assignment:assigned.find(a=>a.set_id===x.id)}));
 app.innerHTML='<div class="dash-head"><div><div class="eyebrow">YOUR LEARNING SPACE</div><h1>Welcome, '+esc(profile.name||"student")+'!</h1><p class="muted">Daily flashcards with spaced repetition. Review cards when they are due.</p></div></div><div class="stats"><div class="stat"><span>Review attempts</span><b>'+reviews.length+'</b></div><div class="stat"><span>Retention (30 days)</span><b>'+(recent.length?acc+"%":"—")+'</b></div><div class="stat"><span>Mature retention</span><b>'+(matureRate===null?"—":matureRate+"%")+'</b></div><div class="stat"><span>Due cards</span><b>'+due+'</b></div></div>'+retentionPanel(reviews)+'<section class="panel"><h2>Your decks</h2><p class="muted">New = never reviewed · Learn = in learning steps · Due = ready for review.</p><div class="table-wrap"><table class="deck-table"><thead><tr><th>Deck</th><th>New</th><th>Learn</th><th>Due</th></tr></thead><tbody>'+(deckRows.size?[...deckRows.values()].map(d=>'<tr><td><b>'+esc(d.title)+'</b><small>'+d.sets.length+' vocabulary '+(d.sets.length===1?'set':'sets')+'</small></td><td class="count-new">'+d.fresh+'</td><td class="count-learn">'+d.learn+'</td><td class="count-due">'+d.due+'</td></tr>').join(""):'<tr><td colspan="4" class="empty">No decks assigned yet.</td></tr>')+'</tbody></table></div></section><section class="panel"><h2>Your vocabulary</h2><p class="muted">Choose a unit to study its flashcards.</p><div class="unit-grid">'+(available.length?available.map(x=>'<article class="unit-card"><span class="pill">'+esc((dk.data||[]).find(d=>d.id===x.deck_id)?.title||"Standalone")+'</span><span class="pill">'+esc(x.level)+'</span><h3>'+esc(x.title)+'</h3><p class="muted">'+esc(x.description)+'</p>'+(x.assignment?.due_at?'<p class="due-label">Due: '+new Date(x.assignment.due_at).toLocaleString()+'</p>':'')+'<button class="primary wide" data-open="'+x.id+'">Study flashcards</button></article>').join(""):'<p class="empty">Your teacher has not assigned any vocabulary homework yet.</p>')+'</div></section>';
 document.querySelectorAll("[data-open]").forEach(b=>b.onclick=()=>practice(b.dataset.open));
 document.querySelectorAll("[data-heat-day]").forEach(b=>{
  const show=()=>{
   const day=b.dataset.heatDay,rows=reviews.filter(r=>dateKey(r.reviewed_at)===day),secs=rows.reduce((n,r)=>n+Number(r.duration_seconds||0),0),detail=$("#heat-detail");
   if(detail)detail.textContent=day+" · "+rows.length+" reviews · "+Math.floor(secs/60)+"m "+(secs%60)+"s studied"+(rows.length&&!secs?" (Time tracking starts with new reviews.)":"");
  };
  b.onclick=show;
  b.onkeydown=ev=>{if(ev.key==="Enter"||ev.key===" "){ev.preventDefault();show()}};
 });
}catch(err){app.innerHTML="<h2>Learning space error</h2><p>"+esc(err.message)+"</p>"}}

/* ---------- Answer checking helpers ---------- */
function cleanExpected(s){return String(s||"").replace(/\([^)]*\)|\[[^\]]*\]|\{[^}]*\}/g," ").replace(/\b(sth|sb|smb|someone|something|somebody)\b/gi," ").replace(/\s+/g," ").trim()}
function normalizeAnswer(s){return cleanExpected(s).toLowerCase().replace(/[^a-z0-9\s'-]/g," ").replace(/\s+/g," ").trim()}
/* True when two strings differ by exactly one edit (used only to say "Almost!"; it is never marked correct). */
function oneEditAway(a,b){
 if(a===b||Math.abs(a.length-b.length)>1)return false;
 let i=0,j=0,edits=0;
 while(i<a.length&&j<b.length){
  if(a[i]===b[j]){i++;j++;continue}
  if(++edits>1)return false;
  if(a.length>b.length)i++;else if(a.length<b.length)j++;else{i++;j++}
 }
 return edits+(a.length-i)+(b.length-j)<=1;
}

/* ---------- Flashcard practice ---------- */
async function practice(id){try{
 const [{data:items,error},{data:progress,error:pe}]=await Promise.all([
  db.from("vocabulary_items").select("id,word,definition").eq("set_id",id).order("position"),
  db.from("student_card_progress").select("item_id,due_at,interval_days,ease_factor,repetitions").eq("student_id",user.id)
 ]);
 if(error)throw error;if(pe)throw pe;
 if(!items.length){alert("This unit has no words yet.");return}
 const pmap=new Map((progress||[]).map(p=>[p.item_id,p]));
 const queue=items.filter(x=>!pmap.has(x.id)||new Date(pmap.get(x.id).due_at).getTime()<=Date.now());
 let i=0,cardStarted=Date.now();const testCards=[];
 if(!queue.length){app.innerHTML='<section class="panel center"><h1>No cards due right now</h1><button class="primary" id="return">Back to homework</button></section>';$("#return").onclick=studentHome;return}

 function fmt(days){const m=Math.max(1,Math.round(days*1440));return m<60?m+"m":m<1440?Math.round(m/60)+"h":days<30?days.toFixed(1)+"d":Math.round(days/30)+"mo"}
 function intervals(p){
  const fresh=!p||Number(p.interval_days||0)<1,iv=Number(p?.interval_days||0),ef=Number(p?.ease_factor||2.5),rep=Number(p?.repetitions||0);
  return {again:1/1440,hard:fresh?6/1440:Math.max(1,iv*1.2),good:fresh?(rep?1:10/1440):Math.max(1,iv*ef),easy:fresh?4:Math.max(4,iv*ef*1.3)};
 }

 /* Final typed revision test */
 function finishReview(){
  const unique=[...new Map(testCards.map(x=>[x.id,x])).values()];
  if(!unique.length){studentHome();return}
  let q=0,score=0,asked=Date.now();
  function question(){
   if(q>=unique.length){
    app.innerHTML='<section class="panel center"><div class="eyebrow">REVISION TEST COMPLETE</div><h1>'+score+' / '+unique.length+'</h1><p>You answered '+Math.round(score/unique.length*100)+'% correctly.</p><button class="primary" id="return">Finish and return to homework</button></section>';
    $("#return").onclick=studentHome;return;
   }
   const x=unique[q],expected=cleanExpected(x.word);
   app.innerHTML='<div class="practice-head"><span class="pill">REVISION TEST</span><span class="muted">'+(q+1)+' / '+unique.length+'</span></div><div class="progress"><i style="width:'+Math.round(q/unique.length*100)+'%"></i></div><section class="study-card"><div class="eyebrow">WRITE THE ENGLISH WORD</div><h2>'+esc(x.definition)+'</h2></section><form id="word-test-form" class="test-answer-form"><input id="word-test-answer" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="Type the English word" required><button class="primary">Check answer</button></form><p id="test-feedback" class="muted"></p>';
   asked=Date.now();
   $("#word-test-answer").focus();
   $("#word-test-form").onsubmit=e=>{
    e.preventDefault();
    const input=$("#word-test-answer");
    if(input.disabled)return;
    const typed=normalizeAnswer(input.value),want=normalizeAnswer(expected),ok=typed===want;
    if(ok)score++;
    input.disabled=true;
    $("#word-test-form button").disabled=true;
    const fb=$("#test-feedback");
    fb.textContent=ok?"Correct!":(oneEditAway(typed,want)?"Almost! ":"")+"Correct answer: "+expected;
    if(ok)fb.className="test-feedback-ok";
    /* Save the typed result so the teacher can see it. Failure never blocks the test. */
    db.from("review_events").insert({student_id:user.id,item_id:x.id,is_correct:ok,mode:"typing",duration_seconds:Math.max(1,Math.round((Date.now()-asked)/1000))})
     .then(({error:err})=>{if(err)console.warn("Could not save test result:",err.message)});
    const next=document.createElement("button");
    next.className="primary wide";
    next.textContent=q===unique.length-1?"See test result":"Next question";
    next.onclick=()=>{q++;question()};
    fb.after(next);
    next.focus();
   };
  }
  question();
 }

 /* One flashcard */
 function draw(){
  if(i>=queue.length){finishReview();return}
  const x=queue[i],p=pmap.get(x.id),times=intervals(p);
  cardStarted=Date.now();
  app.innerHTML='<button class="link" id="exit">← My homework</button><div class="practice-head"><span class="pill">SPACED REPETITION</span><span class="muted">'+(i+1)+' / '+queue.length+'</span></div><div class="progress"><i style="width:'+Math.round(i/queue.length*100)+'%"></i></div><section class="study-card"><div class="eyebrow">UZBEK DEFINITION</div><h1>'+esc(x.definition)+'</h1><div id="answer" class="answer" hidden><div class="eyebrow">ENGLISH WORD</div><h2>'+esc(x.word)+'</h2><button class="secondary" id="speak">🔊 Listen</button></div></section><div class="actions"><button class="secondary" id="reveal">Reveal English word</button><div id="ratings" class="rating-actions" hidden><button class="rating-again" data-rating="again"><small>'+fmt(times.again)+'</small><b>Again</b></button><button class="rating-hard" data-rating="hard"><small>'+fmt(times.hard)+'</small><b>Hard</b></button><button class="rating-good" data-rating="good"><small>'+fmt(times.good)+'</small><b>Good</b></button><button class="rating-easy" data-rating="easy"><small>'+fmt(times.easy)+'</small><b>Easy</b></button></div></div><p class="muted rating-hint" id="ratinghint" hidden>Again: forgot it · Hard: difficult to recall · Good: remembered · Easy: very easy.</p>';
  $("#exit").onclick=studentHome;
  $("#reveal").onclick=()=>{
   $("#answer").hidden=false;$("#reveal").hidden=true;$("#ratings").hidden=false;$("#ratinghint").hidden=false;
   $("#speak").onclick=()=>{const u=new SpeechSynthesisUtterance(x.word);u.lang="en-US";speechSynthesis.speak(u)};
  };
  document.querySelectorAll("[data-rating]").forEach(b=>b.onclick=()=>record(x,b.dataset.rating,p));
 }

 async function record(x,rating,previous){
  let ease=Number(previous?.ease_factor??2.5),interval=Number(previous?.interval_days??0),reps=Number(previous?.repetitions??0),days=0;
  if(rating==="again"){ease=Math.max(1.3,ease-.2);days=1/1440;reps=0}
  else if(rating==="hard"){ease=Math.max(1.3,ease-.15);days=interval<1?6/1440:Math.max(1,interval*1.2);reps=Math.max(1,reps)}
  else if(rating==="good"){days=interval<1?(reps?1:10/1440):Math.max(1,interval*ease);reps++}
  else{ease=Math.min(3,ease+.15);days=interval<1?4:Math.max(4,interval*ease*1.3);reps++}
  const now=new Date(),due=new Date(now.getTime()+days*86400000);
  const payload={student_id:user.id,item_id:x.id,due_at:due.toISOString(),interval_days:days,ease_factor:ease,repetitions:reps,last_reviewed_at:now.toISOString(),updated_at:now.toISOString()};
  const {error:upErr}=await db.from("student_card_progress").upsert(payload,{onConflict:"student_id,item_id"});
  if(upErr){alert(upErr.message);return}
  const duration=Math.max(1,Math.round((Date.now()-cardStarted)/1000));
  const {error:re}=await db.from("review_events").insert({student_id:user.id,item_id:x.id,is_correct:rating!=="again",mode:"flashcard",rating,interval_days:Number(previous?.interval_days||0),duration_seconds:duration});
  if(re){alert(re.message);return}
  testCards.push(x);
  pmap.set(x.id,payload);
  if(rating==="again")queue.push(x); /* see a forgotten card again before the session ends */
  i++;
  draw();
 }
 draw();
}catch(err){alert(err.message)}}

db.auth.onAuthStateChange(event=>{if(event==="SIGNED_OUT")authScreen()});
boot();
})();
