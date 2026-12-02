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
async function fetchAllRows(query){
 const rows=[];let from=0;
 while(true){
  const {data,error}=await query.range(from,from+999);
  if(error)throw error;
  rows.push(...(data||[]));
  if(!data||data.length<1000)break;
  from+=1000;
 }
 return rows;
}
async function studentHome(){try{
 const [assignments,members,reviews,progress,publishedSets]=await Promise.all([
  fetchAllRows(db.from("vocabulary_assignments").select("set_id,due_at").eq("student_id",user.id)),
  fetchAllRows(db.from("group_members").select("group_id").eq("student_id",user.id)),
  fetchAllRows(db.from("review_events").select("item_id,is_correct,reviewed_at,rating,interval_days,duration_seconds").eq("student_id",user.id).order("reviewed_at",{ascending:false})),
  fetchAllRows(db.from("student_card_progress").select("item_id,due_at,interval_days,repetitions,fsrs_card,fsrs_model_version").eq("student_id",user.id)),
  fetchAllRows(db.from("vocabulary_sets").select("id,title,description,level,deck_id").eq("is_published",true))
 ]);
 const groupIds=[...new Set((members||[]).map(x=>x.group_id))];
 const groupAssignments=groupIds.length?await fetchAllRows(db.from("deck_groups").select("deck_id,due_at").in("group_id",groupIds)):[];
 const individualIds=[...new Set((assignments||[]).map(x=>x.set_id))];
 const groupDeckIds=[...new Set(groupAssignments.map(x=>x.deck_id))];
 const allSets=(publishedSets||[]).filter(x=>individualIds.includes(x.id)||groupDeckIds.includes(x.deck_id));
 if(!allSets.length){
  app.innerHTML='<div class="dash-head"><div><div class="eyebrow">YOUR LEARNING SPACE</div><h1>Welcome, '+esc(profile.name||"student")+'!</h1><p class="muted">Your teacher has not assigned a deck yet.</p></div></div><section class="panel"><h2>Your decks</h2><p class="muted">When your teacher assigns vocabulary individually or to one of your groups, it will appear here.</p></section>';
  return;
 }
 const deckIds=[...new Set(allSets.map(x=>x.deck_id).filter(Boolean))];
 const decks=deckIds.length?await fetchAllRows(db.from("decks").select("id,title").in("id",deckIds)):[];
 const setIds=allSets.map(x=>x.id);
 const items=await fetchAllRows(db.from("vocabulary_items").select("id,set_id").in("set_id",setIds));
 const progressMap=new Map((progress||[]).map(x=>[x.item_id,x]));
 const now=Date.now(),deckRows=new Map();
 for(const set of allSets){
  const key=set.deck_id||"standalone";
  const title=(decks||[]).find(d=>d.id===set.deck_id)?.title||"Standalone";
  if(!deckRows.has(key))deckRows.set(key,{id:key,title,sets:[],fresh:0,learn:0,due:0,total:0});
  deckRows.get(key).sets.push(set);
 }
 for(const item of items||[]){
  const set=allSets.find(x=>x.id===item.set_id);
  if(!set)continue;
  const row=deckRows.get(set.deck_id||"standalone");
  row.total++;
  const p=progressMap.get(item.id);
  if(!p){row.fresh++;continue}
  if(new Date(p.due_at).getTime()>now)continue;
  const state=p.fsrs_card?.scheduleStatus;
  if(state==="learning"||state==="relearning"||(!state&&Number(p.interval_days||0)<1))row.learn++;
  else row.due++;
 }
 const passed=x=>x.rating?x.rating!=="again":x.is_correct;
 const recent=(reviews||[]).filter(x=>new Date(x.reviewed_at).getTime()>=now-30*86400000);
 const acc=recent.length?Math.round(recent.filter(passed).length/recent.length*100):0;
 const mature=(reviews||[]).filter(x=>Number(x.interval_days||0)>=21);
 const matureRate=mature.length?Math.round(mature.filter(passed).length/mature.length*100):null;
 const due=[...deckRows.values()].reduce((n,d)=>n+d.due+d.learn,0);
 const orderedDeckRows=[...deckRows.values()].sort((a,b)=>a.title.localeCompare(b.title));
 const deckMarkup=orderedDeckRows.map(d=>{
  const depth=Math.max(0,String(d.title).split("::").length-1),displayTitle=String(d.title).split("::").pop().trim();
  return '<tr class="deck-row" data-deck-search="'+esc(d.title.toLowerCase())+'" data-depth="'+depth+'" data-open="'+d.sets.map(x=>x.id).join(",")+'" tabindex="0" role="button" aria-label="Study deck '+esc(d.title)+'"><td><b>'+esc(displayTitle)+'</b><small>'+d.sets.length+' vocabulary '+(d.sets.length===1?'set':'sets')+' · '+d.total+' cards · Study deck →</small></td><td class="count-new">'+d.fresh+'</td><td class="count-learn">'+d.learn+'</td><td class="count-due">'+d.due+'</td></tr>';
 }).join("");
 app.innerHTML='<div class="dash-head"><div><div class="eyebrow">YOUR LEARNING SPACE</div><h1>Welcome, '+esc(profile.name||"student")+'!</h1><p class="muted">Choose a deck to study its vocabulary with spaced repetition.</p></div></div><div class="stats"><div class="stat"><span>Review attempts</span><b>'+(reviews||[]).length+'</b></div><div class="stat"><span>Retention (30 days)</span><b>'+(recent.length?acc+"%":"—")+'</b></div><div class="stat"><span>Mature retention</span><b>'+(matureRate===null?"—":matureRate+"%")+'</b></div><div class="stat"><span>Cards due</span><b>'+due+'</b></div></div>'+retentionPanel(reviews||[])+'<section class="panel"><div class="deck-picker-heading"><div><h2>Your decks</h2><p class="muted">New = unseen · Learn = learning steps · Due = reviews ready now.</p></div><input id="deck-search" class="deck-search" type="search" placeholder="Search decks…" aria-label="Search decks"></div><div class="table-wrap"><table class="deck-table"><thead><tr><th>Deck</th><th>New</th><th>Learn</th><th>Due</th></tr></thead><tbody>'+(deckMarkup||'<tr><td colspan="4" class="empty">No decks assigned yet.</td></tr>')+'</tbody></table></div><p id="deck-search-empty" class="muted" hidden>No matching decks.</p></section>';
 document.querySelectorAll("[data-open]").forEach(b=>{
  b.onclick=()=>practice(b.dataset.open);
  b.onkeydown=ev=>{if(ev.key==="Enter"||ev.key===" "){ev.preventDefault();practice(b.dataset.open)}};
 });
 $("#deck-search")?.addEventListener("input",ev=>{
  const query=ev.target.value.trim().toLowerCase();let visible=0;
  document.querySelectorAll("[data-deck-search]").forEach(row=>{
   const match=!query||row.dataset.deckSearch.includes(query);
   row.hidden=!match;if(match)visible++;
  });
  const empty=$("#deck-search-empty");if(empty)empty.hidden=visible!==0;
 });
 document.querySelectorAll("[data-heat-day]").forEach(b=>{
  const show=()=>{
   const day=b.dataset.heatDay,rows=(reviews||[]).filter(r=>dateKey(r.reviewed_at)===day);
   const secs=rows.reduce((n,r)=>n+Number(r.duration_seconds||0),0),detail=$("#heat-detail");
   if(detail)detail.textContent=day+" · "+rows.length+" reviews · "+Math.floor(secs/60)+"m "+(secs%60)+"s studied"+(rows.length&&!secs?" (Time tracking starts with new reviews.)":"");
  };
  b.onclick=show;
  b.onkeydown=ev=>{if(ev.key==="Enter"||ev.key===" "){ev.preventDefault();show()}};
 });
}catch(err){app.innerHTML="<h2>Learning space error</h2><p>"+esc(err.message)+"</p>"}}
/* ---------- Flashcard practice ---------- */
async function practice(id) {
  try {
    const runtime = window.VocabFSRS;
    if (!runtime?.scheduler || !runtime?.Rating) throw new Error("FSRS has not finished loading.");
    const scheduler = runtime.scheduler;
    const Rating = runtime.Rating;
    const setIdsForSession = String(id).split(",").filter(Boolean);
    const items = await fetchAllRows(db.from("vocabulary_items").select("id,word,definition,set_id").in("set_id", setIdsForSession).order("position"));
    const progress = await fetchAllRows(db.from("student_card_progress").select("item_id,due_at,interval_days,ease_factor,repetitions,fsrs_card,fsrs_model_version,first_reviewed_at").eq("student_id", user.id));
    const { data: testSetRows, error: testSetError } = await db.from("vocabulary_sets").select("id,deck_id").in("id", setIdsForSession);
    if (testSetError) throw testSetError;
    const testDeckIds = [...new Set((testSetRows || []).map(x => x.deck_id).filter(Boolean))];
    const testDeckId = testDeckIds.length === 1 ? testDeckIds[0] : null;
    const todayStart = new Date(); todayStart.setHours(0,0,0,0);
    const [reviewCountResult,newCountResult,limitsResult] = await Promise.all([
      db.from("review_events").select("id",{count:"exact",head:true}).eq("student_id",user.id).eq("mode","flashcard").gte("reviewed_at",todayStart.toISOString()),
      db.from("student_card_progress").select("item_id",{count:"exact",head:true}).eq("student_id",user.id).gte("first_reviewed_at",todayStart.toISOString()),
      db.from("fsrs_settings").select("new_cards_per_day,max_reviews_per_day").eq("id",true).single()
    ]);
    if(reviewCountResult.error)throw reviewCountResult.error;
    if(newCountResult.error)throw newCountResult.error;
    if(limitsResult.error)throw limitsResult.error;
    const reviewsToday=reviewCountResult.count||0,newCardsToday=newCountResult.count||0;
    const reviewLimitReached=reviewsToday>=Number(limitsResult.data.max_reviews_per_day||200);
    const newLimitReached=newCardsToday>=Number(limitsResult.data.new_cards_per_day??20);
    if (!items?.length) { alert("This unit has no words yet."); return; }

    const pmap = new Map((progress || []).map(p => [p.item_id, p]));
    const dueItems = items.filter(x => {
      if(reviewLimitReached)return false;
      const p = pmap.get(x.id);
      if(!p)return !newLimitReached;
      return window.VocabLearningCore?.isCardDue(p,Date.now()) ?? new Date(p.due_at).getTime() <= Date.now();
    });
    if (!dueItems.length) {
      const reason = reviewLimitReached ? "You have reached today's review limit." : newLimitReached ? "You have reached today's new-card limit; existing reviews will remain available." : "Learning steps will return when they are due.";
      app.innerHTML = '<section class="panel center"><h1>No cards to study right now</h1><p class="muted">'+esc(reason)+'</p><button class="primary" id="return">Back to homework</button></section>';
      $("#return").onclick = studentHome;
      return;
    }

    const gradeFor = { again: Rating.Again, hard: Rating.Hard, good: Rating.Good, easy: Rating.Easy };
    const historyByItem = new Map();
    const dueIds = dueItems.map(x => x.id);
    for (let start = 0; start < dueIds.length; start += 80) {
      const chunk = dueIds.slice(start, start + 80);
      let offset = 0;
      while (true) {
        const { data, error: historyError } = await db.from("review_events")
          .select("item_id,rating,reviewed_at").eq("student_id", user.id)
          .eq("mode", "flashcard").in("item_id", chunk)
          .order("reviewed_at", { ascending: true }).range(offset, offset + 999);
        if (historyError) throw historyError;
        for (const event of data || []) {
          if (!historyByItem.has(event.item_id)) historyByItem.set(event.item_id, []);
          historyByItem.get(event.item_id).push(event);
        }
        if (!data || data.length < 1000) break;
        offset += 1000;
      }
    }

    function reviveCard(saved) {
      return { ...saved, dueAt: new Date(saved.dueAt), lastReviewAt: saved.lastReviewAt ? new Date(saved.lastReviewAt) : null };
    }
    function makeCard(item) {
      const previous = pmap.get(item.id);
      if (previous?.fsrs_card && previous.fsrs_model_version === "FSRS-6") return reviveCard(previous.fsrs_card);
      const history = historyByItem.get(item.id) || [];
      let card = scheduler.newCard({
        cardId: user.id + ":" + item.id,
        now: history.length ? new Date(history[0].reviewed_at) : new Date()
      });
      for (const event of history) {
        const grade = gradeFor[String(event.rating || "").toLowerCase()];
        if (!grade) continue;
        card = scheduler.review({ card, grade, now: new Date(event.reviewed_at) }).card;
      }
      // Keep the old due date while rebuilding memory state from legacy review logs.
      if (previous?.due_at) card = { ...card, dueAt: new Date(previous.due_at) };
      return card;
    }

    const cards = new Map(dueItems.map(item => [item.id, makeCard(item)]));
    const queue = dueItems.slice();
    const testCards = [];
    const testCardIds = new Set();
    let activeItem = null;
    let cardStarted = Date.now();
    let reviewedCount = 0;
    let waitTimer = null;
    let activeShortcutHandler = null;
    const pendingReviewIds = new Map();

    function clearWait() {
      if (waitTimer !== null) { clearInterval(waitTimer); waitTimer = null; }
    }
    function queuePriority(item) {
      const state = cards.get(item.id)?.scheduleStatus;
      if (state === "learning" || state === "relearning") return 0;
      if (!pmap.has(item.id)) return 2;
      return 1;
    }
    function sortQueue() {
      queue.sort((a,b)=>queuePriority(a)-queuePriority(b)||cards.get(a.id).dueAt.getTime()-cards.get(b.id).dueAt.getTime());
    }
    function queueCounts(active = null) {
      const remaining = active ? [active,...queue] : queue.slice();
      const counts = { fresh:0, learn:0, due:0 };
      for (const item of remaining) {
        const state = cards.get(item.id)?.scheduleStatus;
        if (state === "learning" || state === "relearning") counts.learn++;
        else if (!pmap.has(item.id)) counts.fresh++;
        else counts.due++;
      }
      return counts;
    }
    function formatInterval(dueAt, from = new Date()) {
      const ms = Math.max(0, new Date(dueAt).getTime() - from.getTime());
      if (ms < 60000) return "less than 1m";
      if (ms < 3600000) return Math.max(1, Math.round(ms / 60000)) + "m";
      if (ms < 86400000) return Math.max(1, Math.round(ms / 3600000)) + "h";
      const days = ms / 86400000;
      return days < 30 ? Math.max(1, Math.round(days)) + "d" : Math.max(1, Math.round(days / 30)) + "mo";
    }

    function finishReview() {
      clearWait();
      if (activeShortcutHandler) { document.removeEventListener("keydown", activeShortcutHandler); activeShortcutHandler = null; }
      const unique = [...new Map(testCards.map(x => [x.id, x])).values()];
      if (!unique.length) { studentHome(); return; }
      let q = 0, score = 0, answers = [], saving = false, saved = false;
      const attemptId = crypto.randomUUID();
      const startedAt = Date.now();

      async function saveResult() {
        if (saved || saving) return;
        saving = true;
        const { data, error } = await db.rpc("save_revision_test_result", {
          p_attempt_id: attemptId,
          p_deck_id: testDeckId,
          p_answers: answers,
          p_duration_seconds: Math.max(0, Math.round((Date.now() - startedAt) / 1000))
        });
        if (error || !data) {
          saving = false;
          showSaveError(error?.message || "The server did not return a saved test result.");
          return;
        }
        score = Number(data.correct_answers || 0);
        saved = true;
        saving = false;
        showComplete();
      }
      function showSaveError(message) {
        app.innerHTML = '<section class="panel center"><div class="eyebrow">TEST COMPLETED</div><h1>' + score + ' / ' + unique.length + '</h1><p>Your score could not be saved. Keep this page open and retry.</p><p id="save-error" class="error"></p><button class="primary" id="retry-save">Retry saving result</button></section>';
        $("#save-error").textContent = message;
        $("#retry-save").onclick = saveResult;
      }
      function showComplete() {
        app.innerHTML = '<section class="panel center"><div class="eyebrow">REVISION TEST COMPLETE</div><h1>' + score + ' / ' + unique.length + '</h1><p>You answered ' + Math.round(score / unique.length * 100) + '% correctly.</p><p class="muted">Your result has been saved.</p><button class="primary" id="return">Finish and return to homework</button></section>';
        $("#return").onclick = studentHome;
      }
      function question() {
        if (q >= unique.length) { saveResult(); return; }
        const x = unique[q];
        const expected = String(x.word || "").replace(/\([^)]*\)|\[[^\]]*\]|\{[^}]*\}/g, " ").replace(/\b(sth|sb|smb|someone|something|somebody)\b/gi, " ").replace(/\s+/g, " ").trim();
        app.innerHTML = '<div class="practice-head"><span class="pill">REVISION TEST</span><span class="muted">' + (q + 1) + ' / ' + unique.length + '</span></div><div class="progress"><i style="width:' + Math.round(q / unique.length * 100) + '%"></i></div><section class="study-card"><div class="eyebrow">WRITE THE ENGLISH WORD</div><h2>' + esc(x.definition) + '</h2></section><form id="word-test-form" class="test-answer-form"><input id="word-test-answer" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="Type the English word" required><button class="primary">Check answer</button></form><p id="test-feedback" class="muted"></p>';
        let askedAt = Date.now();
        $("#word-test-answer").focus();
        $("#word-test-form").onsubmit = e => {
          e.preventDefault();
          const input = $("#word-test-answer");
          if (input.disabled) return;
          const typed = input.value.trim();
          const normalize = s => String(s || "").toLowerCase().replace(/[^a-z0-9\s'-]/g, " ").replace(/\s+/g, " ").trim();
          const oneEditAway = (a, b) => { if (a === b || Math.abs(a.length - b.length) > 1) return false; let i = 0, j = 0, edits = 0; while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; continue; } if (++edits > 1) return false; if (a.length > b.length) i++; else if (a.length < b.length) j++; else { i++; j++; } } return edits + (a.length - i) + (b.length - j) <= 1; };
          const ok = window.VocabLearningCore?.isCorrectAnswer(typed,expected) ?? (normalize(typed) === normalize(expected));
          if (ok) score++;
          answers.push({ item_id: x.id, answer: typed, duration_seconds: Math.max(0, Math.round((Date.now() - askedAt) / 1000)) });
          input.disabled = true;
          $("#word-test-form button").disabled = true;
          $("#test-feedback").textContent = ok ? "Correct!" : (oneEditAway(normalize(typed), normalize(expected)) ? "Almost! " : "") + "Correct answer: " + expected;
          const next = document.createElement("button");
          next.className = "primary wide";
          next.textContent = q === unique.length - 1 ? "Save test result" : "Next question";
          next.onclick = () => { q++; question(); };
          $("#test-feedback").after(next);
        };
      }
      question();
    }

    function waitForNext() {
      clearWait();
      sortQueue();
      const dueAt = cards.get(queue[0].id).dueAt;
      app.innerHTML = '<button class="link" id="exit">← My homework</button><section class="panel center"><div class="eyebrow">LEARNING STEP</div><h1>Next card in <span id="wait-time"></span></h1><p class="muted">Learning cards return when their step is due, just like Anki.</p><button class="primary" id="finish-now">Finish this session now</button></section>';
      $("#exit").onclick = () => { clearWait(); if (activeShortcutHandler) document.removeEventListener("keydown", activeShortcutHandler); studentHome(); };
      $("#finish-now").onclick = () => { clearWait(); queue.length = 0; finishReview(); };
      const tick = () => {
        const remaining = Math.max(0, dueAt.getTime() - Date.now());
        const label = $("#wait-time");
        if (label) label.textContent = formatInterval(new Date(Date.now() + remaining));
        if (remaining <= 0) { clearWait(); draw(); }
      };
      tick();
      waitTimer = setInterval(tick, 1000);
    }

    function draw() {
      clearWait();
      if (!queue.length) { finishReview(); return; }
      sortQueue();
      const now = new Date();
      const nextIndex = queue.findIndex(item => cards.get(item.id).dueAt.getTime() <= now.getTime());
      if (nextIndex < 0) { waitForNext(); return; }
      activeItem = queue.splice(nextIndex, 1)[0];
      const card = cards.get(activeItem.id);
      const counts = queueCounts(activeItem);
      const previews = Array.from(scheduler.preview({ card, now }));
      const previewDue = grade => previews.find(x => x.grade === grade)?.card?.dueAt || now;
      const againAt = previewDue(Rating.Again);
      const hardAt = previewDue(Rating.Hard);
      const goodAt = previewDue(Rating.Good);
      cardStarted = Date.now();
      const total = reviewedCount + queue.length + 1;
      app.innerHTML = '<button class="link" id="exit">← My homework</button><div class="practice-head"><span class="pill">ANKI-STYLE · FSRS-6</span><span class="muted">' + (reviewedCount + 1) + ' reviews · ' + queue.length + ' waiting</span></div><div class="anki-queue-counts"><div class="queue-new"><b>' + counts.fresh + '</b><small>NEW</small></div><div class="queue-learn"><b>' + counts.learn + '</b><small>LEARN</small></div><div class="queue-due"><b>' + counts.due + '</b><small>DUE</small></div></div><div class="progress"><i style="width:' + Math.min(100, Math.round(reviewedCount / Math.max(1, total) * 100)) + '%"></i></div><section class="study-card" id="study-card"><div class="eyebrow">UZBEK DEFINITION</div><h1>' + esc(activeItem.definition) + '</h1><div id="answer" class="answer" hidden><div class="eyebrow">ENGLISH WORD</div><h2>' + esc(activeItem.word) + '</h2><button class="secondary" id="speak">🔊 Listen</button></div></section><div class="actions"><button class="secondary" id="reveal">Show answer <kbd>Space</kbd></button><div id="ratings" class="rating-actions" hidden><button class="rating-again" data-rating="again"><small>' + formatInterval(againAt, now) + '</small><b>Again <kbd>1</kbd></b></button><button class="rating-hard" data-rating="hard"><small>' + formatInterval(hardAt, now) + '</small><b>Hard <kbd>2</kbd></b></button><button class="rating-good" data-rating="good"><small>' + formatInterval(goodAt, now) + '</small><b>Good <kbd>3</kbd></b></button></div></div><p class="muted rating-hint" id="ratinghint" hidden>Again: forgot · Hard: remembered with difficulty · Good: remembered. Swipe left/right/up to rate.</p>';
      $("#exit").onclick = () => { clearWait(); studentHome(); };
      let answerRevealed = false;
      const revealAnswer = () => {
        if (answerRevealed) return;
        answerRevealed = true;
        $("#answer").hidden = false; $("#reveal").hidden = true;
        $("#ratings").hidden = false; $("#ratinghint").hidden = false;
        $("#speak").onclick = () => {
          const utterance = new SpeechSynthesisUtterance(activeItem.word);
          utterance.lang = "en-US"; speechSynthesis.speak(utterance);
        };
      };
      $("#reveal").onclick = revealAnswer;
      if (activeShortcutHandler) document.removeEventListener("keydown", activeShortcutHandler);
      const shortcutHandler = ev => {
        if (ev.altKey || ev.ctrlKey || ev.metaKey || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName||"")) return;
        if (ev.code === "Space" && !answerRevealed) { ev.preventDefault(); revealAnswer(); return; }
        if (!answerRevealed) return;
        const rating = ev.key === "1" ? "again" : ev.key === "2" ? "hard" : ev.key === "3" ? "good" : null;
        if (rating) { ev.preventDefault(); record(activeItem,rating,card); }
      };
      activeShortcutHandler = shortcutHandler;
      document.addEventListener("keydown", shortcutHandler);
      const studyCard = $("#study-card");
      let touchStart = null;
      studyCard?.addEventListener("touchstart",ev=>{const t=ev.changedTouches[0];touchStart={x:t.clientX,y:t.clientY};},{passive:true});
      studyCard?.addEventListener("touchend",ev=>{
        if(!touchStart||!answerRevealed)return;
        const t=ev.changedTouches[0],dx=t.clientX-touchStart.x,dy=t.clientY-touchStart.y;
        touchStart=null;
        if(Math.max(Math.abs(dx),Math.abs(dy))<65)return;
        const rating=Math.abs(dx)>Math.abs(dy)?(dx<0?"again":"good"):(dy<0?"hard":null);
        if(rating)record(activeItem,rating,card);
      },{passive:true});
      document.querySelectorAll("[data-rating]").forEach(button => {
        button.onclick = () => record(activeItem, button.dataset.rating, card);
      });
    }

    async function record(item, rating, previousCard) {
      const buttons = document.querySelectorAll("[data-rating]");
      buttons.forEach(button => { button.disabled = true; });
      if (activeShortcutHandler) { document.removeEventListener("keydown", activeShortcutHandler); activeShortcutHandler = null; }
      try {
        const now = new Date();
        const grade = gradeFor[rating];
        if (!grade) throw new Error("Unsupported review rating.");
        const duration = Math.max(1, Math.round((Date.now() - cardStarted) / 1000));
        const clientReviewId = pendingReviewIds.get(item.id) || crypto.randomUUID();
        pendingReviewIds.set(item.id, clientReviewId);
        const { data: serverResult, error: saveError } = await db.functions.invoke("student-review", {
          body: { item_id: item.id, rating, duration_seconds: duration, client_review_id: clientReviewId }
        });
        if (saveError) throw saveError;
        if (!serverResult?.card) throw new Error("The review server did not return the updated card state.");
        const nextCard = {
          ...serverResult.card,
          dueAt: new Date(serverResult.card.dueAt),
          lastReviewAt: serverResult.card.lastReviewAt ? new Date(serverResult.card.lastReviewAt) : null
        };
        const dueAt = nextCard.dueAt;
        const cardJson = JSON.parse(JSON.stringify(nextCard));
        pendingReviewIds.delete(item.id);
        const nextInterval = Number(nextCard.scheduledDays ?? Math.max(0, (dueAt.getTime() - now.getTime()) / 86400000));
        pmap.set(item.id, {
          ...(pmap.get(item.id) || {}), item_id: item.id,
          due_at: dueAt.toISOString(), interval_days: nextInterval,
          repetitions: Number(nextCard.reps || 0), fsrs_card: cardJson,
          fsrs_model_version: "FSRS-6", fsrs_desired_retention: runtime.desiredRetention
        });
        cards.set(item.id, nextCard);
        if (!testCardIds.has(item.id)) { testCardIds.add(item.id); testCards.push(item); }
        reviewedCount++;
        if (nextCard.scheduleStatus === "learning" || nextCard.scheduleStatus === "relearning") queue.push(item);
        draw();
      } catch (saveError) {
        buttons.forEach(button => { button.disabled = false; });
        alert(saveError.message || String(saveError));
      }
    }

    draw();
  } catch (err) {
    alert(err.message || String(err));
  }
}
db.auth.onAuthStateChange(event=>{if(event==="SIGNED_OUT")authScreen()});
boot();
})();
