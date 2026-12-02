(function(){
"use strict";
const db=window.supabase.createClient(window.SUPABASE_URL,window.SUPABASE_PUBLISHABLE_KEY);
const app=document.getElementById("app"),userbar=document.getElementById("userbar");
let user=null,profile=null,sets=[],students=[],reviews=[],assignments=[],groups=[],members=[],decks=[],deckGroups=[],tests=[],fsrsSettings=null;
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const $=s=>document.querySelector(s);
function login(){
 userbar.innerHTML="";
 app.innerHTML='<section class="auth"><div class="eyebrow">VOCAB MASTERS • TEACHER ACCESS</div><h1>Teacher dashboard</h1><p class="muted">Sign in with your teacher account to manage vocabulary, groups and homework.</p><form id="login"><label class="field">Email<input id="email" type="email" autocomplete="username" required></label><label class="field">Password<input id="password" type="password" autocomplete="current-password" required></label><button class="primary wide" id="submit">Sign in</button><p class="error" id="error"></p></form></section>';
 $("#login").onsubmit=async e=>{e.preventDefault();$("#submit").disabled=true;try{const {error}=await db.auth.signInWithPassword({email:$("#email").value.trim(),password:$("#password").value});if(error)throw error;await boot()}catch(err){$("#error").textContent=err.message}finally{$("#submit").disabled=false}};
}
async function boot(){
 const {data:{session},error:sessionError}=await db.auth.getSession();
 if(sessionError)throw sessionError;
 user=session?.user||null;
 if(!user){login();return}
 const {data:p,error}=await db.from("profiles").select("id,email,username,name,role").eq("id",user.id).single();
 if(error)throw error;
 profile=p;
 if(profile.role!=="teacher"){await db.auth.signOut();login();const msg=$("#error");if(msg)msg.textContent="This account does not have teacher access.";return}
 userbar.innerHTML='<span>'+esc(profile.name||profile.email)+'</span><button class="secondary" id="signout">Sign out</button>';
 $("#signout").onclick=async()=>{await db.auth.signOut();login()};
 await loadData();render("overview");
}
let itemCounts={};
async function fetchAllRows(query){const rows=[];for(let from=0;;from+=1000){const {data,error}=await query.range(from,from+999);if(error)throw error;rows.push(...(data||[]));if(!data||data.length<1000)break}return rows}
async function countItems(){const rows=await fetchAllRows(db.from("vocabulary_items").select("set_id").order("id"));const counts={};for(const r of rows)counts[r.set_id]=(counts[r.set_id]||0)+1;return counts}
async function loadData(){
 const results=await Promise.all([
  fetchAllRows(db.from("vocabulary_sets").select("*").order("created_at",{ascending:false})),
  fetchAllRows(db.from("profiles").select("id,email,username,name,created_at").eq("role","student").order("created_at",{ascending:false})),
  fetchAllRows(db.from("review_events").select("student_id,is_correct,item_id,reviewed_at,rating,interval_days,duration_seconds,mode").order("reviewed_at",{ascending:false})),
  fetchAllRows(db.from("vocabulary_assignments").select("student_id,set_id,due_at,source_group_id")),
  fetchAllRows(db.from("student_groups").select("*").order("name")),
  fetchAllRows(db.from("group_members").select("group_id,student_id")),
  fetchAllRows(db.from("student_card_progress").select("student_id,item_id,due_at,repetitions,interval_days,fsrs_card")),
  fetchAllRows(db.from("decks").select("*").order("title")),
  fetchAllRows(db.from("deck_groups").select("deck_id,group_id,due_at")),
  fetchAllRows(db.from("revision_test_results").select("student_id,set_id,set_ids,deck_id,correct_answers,total_questions,score_percent,duration_seconds,completed_at").order("completed_at",{ascending:false}))
 ]);
 [sets,students,reviews,assignments,groups,members,window.cardProgress,decks,deckGroups,tests]=results;
 itemCounts=await countItems();
 const {data:settings,error:settingsError}=await db.from("fsrs_settings").select("*").eq("id",true).single();
 if(settingsError)throw settingsError;
 fsrsSettings=settings;
}
function tableSets(list){
 if(!list.length)return '<p class="empty">No vocabulary sets yet. Create your first set above.</p>';
 return '<div class="table-wrap"><table><thead><tr><th>Vocabulary set</th><th>Level</th><th>Words</th><th>Status</th><th>Actions</th></tr></thead><tbody>'+list.map(s=>'<tr><td><b>'+esc(s.title)+'</b><small>'+esc(s.description)+'</small></td><td>'+esc(s.level)+'</td><td>'+(itemCounts[s.id]||0)+'</td><td><span class="pill '+(s.is_published?"green":"")+'">'+(s.is_published?"Published":"Draft")+'</span></td><td><button class="small" data-toggle="'+s.id+'" data-state="'+s.is_published+'">'+(s.is_published?"Unpublish":"Publish")+'</button> <button class="small danger" data-delete="'+s.id+'">Delete</button></td></tr>').join("")+'</tbody></table></div>';
}
function studentTable(){
 if(!students.length)return '<p class="empty">No student accounts yet.</p>';
 return '<div class="table-wrap"><table><thead><tr><th>Student</th><th>Group</th><th>Review attempts</th><th>Retention (30d)</th><th>Mature retention</th><th>Tests (avg/latest)</th><th>Due cards</th><th>Assigned sets</th><th>Study risk</th><th>Assign vocabulary</th><th>Join group</th><th>Account actions</th></tr></thead><tbody>'+students.map(s=>{
 const ev=reviews.filter(x=>x.student_id===s.id),recent=ev.filter(x=>new Date(x.reviewed_at).getTime()>=Date.now()-30*86400000),acc=recent.length?Math.round(recent.filter(x=>x.rating?x.rating!=="again":x.is_correct).length/recent.length*100):null,mature=ev.filter(x=>Number(x.interval_days||0)>=21),matureRate=mature.length?Math.round(mature.filter(x=>x.rating?x.rating!=="again":x.is_correct).length/mature.length*100):null;
 const cardRows=(window.cardProgress||[]).filter(x=>x.student_id===s.id),due=cardRows.filter(x=>new Date(x.due_at).getTime()<=Date.now()).length,overdue=cardRows.filter(x=>Date.now()-new Date(x.due_at).getTime()>3*86400000).length;
 const gs=members.filter(m=>m.student_id===s.id).map(m=>groups.find(g=>g.id===m.group_id)?.name).filter(Boolean).join(", ");
 const st=tests.filter(x=>x.student_id===s.id),avgTest=st.length?Math.round(st.reduce((n,x)=>n+Number(x.score_percent),0)/st.length):null,lastTest=st[0];
 const assignedSets=new Set(assignments.filter(a=>a.student_id===s.id).map(a=>a.set_id)),studentGroups=members.filter(m=>m.student_id===s.id).map(m=>m.group_id);
 for(const link of deckGroups.filter(x=>studentGroups.includes(x.group_id)))for(const set of sets.filter(x=>x.deck_id===link.deck_id&&x.is_published))assignedSets.add(set.id);
 const lastActivity=ev.length?Math.max(...ev.map(x=>new Date(x.reviewed_at).getTime())):0,flashcards=recent.filter(x=>x.mode==="flashcard"),againRate=flashcards.filter(x=>x.rating==="again").length/Math.max(1,flashcards.length),inactive=assignedSets.size>0&&(!lastActivity||Date.now()-lastActivity>7*86400000);
 const risk=overdue>=10||againRate>=0.45||inactive?"High":overdue>=3||againRate>=0.3?"Watch":"On track";
 const nextAction=inactive?"Contact student":overdue>=10?"Clear overdue queue":againRate>=0.45?"Review difficult vocabulary":risk==="Watch"?"Monitor this week":"No action needed";
 return '<tr><td><b>'+esc(s.name||"Student")+'</b><small>@'+esc(s.username||"")+'</small></td><td>'+esc(gs||"—")+'</td><td>'+ev.length+'</td><td>'+(acc===null?'—':acc+'%')+'</td><td>'+(matureRate===null?'—':matureRate+'%')+'</td><td>'+(avgTest===null?'—':avgTest+'% avg · '+Number(lastTest.score_percent).toFixed(0)+'% latest')+'</td><td>'+due+'</td><td>'+assignedSets.size+'</td><td><b>'+risk+'</b><small>'+nextAction+'</small></td><td><div class="unit-line"><select data-set-for="'+s.id+'"><option value="">Choose set</option>'+sets.filter(x=>x.is_published).map(x=>'<option value="'+x.id+'">'+esc(x.title)+'</option>').join("")+'</select><button class="small" data-assign="'+s.id+'">Assign</button></div></td><td><div class="unit-line"><select data-group-for="'+s.id+'"><option value="">Choose group</option>'+groups.map(g=>'<option value="'+g.id+'">'+esc(g.name)+'</option>').join("")+'</select><button class="small" data-join-group="'+s.id+'">Add</button></div></td><td><div class="unit-line"><button class="small" data-reset-student="'+s.id+'">Reset password</button><button class="small danger" data-delete-student="'+s.id+'">Delete</button></div></td></tr>';
 }).join("")+'</tbody></table></div>';
}
function groupsPage(){
 const cards=groups.map(g=>{
  const ids=members.filter(m=>m.group_id===g.id).map(m=>m.student_id);
  return '<article class="group-card"><div class="panel-head"><div><h3>'+esc(g.name)+'</h3><p class="muted">'+ids.length+' students</p></div><button class="small danger" data-delete-group="'+g.id+'">Delete group</button></div><form data-members-form="'+g.id+'"><label class="field">Students in this group<select multiple name="student_ids" size="6">'+students.map(s=>'<option value="'+s.id+'" '+(ids.includes(s.id)?"selected":"")+'>'+esc(s.name||s.username||s.email)+'</option>').join("")+'</select></label><button class="small">Save group members</button></form></article>';
 }).join("");
 return '<section class="panel"><h2>Create a group</h2><form id="groupform" class="unit-line"><input id="groupname" required placeholder="e.g. IELTS Evening Group"><button class="primary">Create group</button></form><p class="muted">Create a class group, then select its students below.</p></section><section class="panel"><h2>Manage groups</h2>'+(cards||'<p class="empty">No groups yet. Create your first group.</p>')+'</section><section class="panel"><h2>Assign homework to a group</h2><p class="muted">Every published vocabulary set in the selected deck will be assigned to this group.</p><form id="groupassign" class="form-grid"><label class="field">Group<select id="assigngroup" required><option value="">Choose group</option>'+groups.map(g=>'<option value="'+g.id+'">'+esc(g.name)+'</option>').join("")+'</select></label><label class="field">Published vocabulary<select id="assignset" required><option value="">Choose set</option>'+sets.filter(s=>s.is_published).map(s=>'<option value="'+s.id+'">'+esc(s.title)+'</option>').join("")+'</select></label><label class="field">Due date (optional)<input id="duedate" type="datetime-local"></label><div class="field"><button class="primary">Assign homework</button><p id="groupmsg" class="muted"></p></div></form></section>';
}
async function manageStudent(studentId,action){try{const {data:{session}}=await db.auth.getSession();const response=await fetch(window.SUPABASE_URL+"/functions/v1/teacher-manage-student",{method:"POST",headers:{"Content-Type":"application/json","apikey":window.SUPABASE_PUBLISHABLE_KEY,"Authorization":"Bearer "+session.access_token},body:JSON.stringify({student_id:studentId,action})});const result=await response.json();if(!response.ok)throw new Error(result.error||"Student action failed.");if(action==="reset_password")alert("Temporary password — copy and share privately with the student:\n\n"+result.temporary_password);await loadData();render("students");if(action==="delete")$("#notice").textContent="Student account deleted."}catch(err){alert(err.message)}}
function fsrsSettingsPage(){
 const weights=Array.isArray(fsrsSettings?.weights)?JSON.stringify(fsrsSettings.weights):"";
 return '<section class="panel"><h2>Shared FSRS scheduling</h2><p class="muted">These settings are shared by both student platforms. Changes apply after students reload their study page.</p><form id="fsrs-settings-form" class="form-grid"><label class="field">Desired retention (0.70–0.99)<input id="fsrs-retention" type="number" min="0.70" max="0.99" step="0.01" value="'+Number(fsrsSettings?.desired_retention||0.9)+'" required></label><label class="field">Maximum interval (days)<input id="fsrs-max-interval" type="number" min="1" max="36500" value="'+Number(fsrsSettings?.maximum_interval||36500)+'" required></label><label class="field">New cards per day<input id="fsrs-new-limit" type="number" min="0" max="500" value="'+Number(fsrsSettings?.new_cards_per_day??20)+'" required></label><label class="field">Maximum reviews per day<input id="fsrs-review-limit" type="number" min="1" max="5000" value="'+Number(fsrsSettings?.max_reviews_per_day??200)+'" required></label><label class="field">Learning steps<input id="fsrs-learning" value="'+esc((fsrsSettings?.learning_steps||["1m","10m"]).join(", "))+'" placeholder="1m, 10m" required></label><label class="field">Relearning steps<input id="fsrs-relearning" value="'+esc((fsrsSettings?.relearning_steps||["10m"]).join(", "))+'" placeholder="10m" required></label><label class="field span2">Optimized FSRS-6 parameters (21 numbers)<textarea id="fsrs-weights" rows="5" placeholder="Paste 21 comma-separated values or a JSON array; blank uses defaults">'+esc(weights)+'</textarea><small>In Anki PC: Deck Options → FSRS → copy the 21 parameters. Paste the JSON array here. Do not paste a collection file or API key.</small></label><div class="field span2"><button class="primary">Save shared FSRS settings</button><p id="fsrs-settings-message" class="muted"></p></div></form></section>';
}
async function saveFsrsSettings(e){
 e.preventDefault();
 const msg=$("#fsrs-settings-message");
 try{
  const retention=Number($("#fsrs-retention").value),maximum=Number($("#fsrs-max-interval").value),newLimit=Number($("#fsrs-new-limit").value),reviewLimit=Number($("#fsrs-review-limit").value);
  const parseSteps=id=>$("#"+id).value.split(",").map(x=>x.trim()).filter(Boolean);
  const learning=parseSteps("fsrs-learning"),relearning=parseSteps("fsrs-relearning"),raw=$("#fsrs-weights").value.trim();
  const weights=raw?(raw.startsWith("[")?JSON.parse(raw):raw.split(/[\s,]+/).filter(Boolean).map(Number)):null;
  if(!Number.isFinite(retention)||retention<0.7||retention>0.99)throw new Error("Desired retention must be between 0.70 and 0.99.");
  if(!Number.isInteger(maximum)||maximum<1||maximum>36500)throw new Error("Maximum interval must be between 1 and 36500 days.");
  if(!Number.isInteger(newLimit)||newLimit<0||newLimit>500)throw new Error("New-card limit must be between 0 and 500.");
  if(!Number.isInteger(reviewLimit)||reviewLimit<1||reviewLimit>5000)throw new Error("Review limit must be between 1 and 5000.");
  if(!learning.length||!relearning.length||[...learning,...relearning].some(x=>!/^\\d+(s|m|h|d)$/.test(x)))throw new Error("Use learning steps such as 1m, 10m and relearning steps such as 1m.");
  if(weights!==null&&(!Array.isArray(weights)||weights.length!==21||weights.some(x=>typeof x!=="number"||!Number.isFinite(x)||x<=0)))throw new Error("FSRS-6 parameters must be exactly 21 positive numbers in a JSON array.");
  msg.textContent="Saving…";
  const {error}=await db.from("fsrs_settings").update({desired_retention:retention,maximum_interval:maximum,new_cards_per_day:newLimit,max_reviews_per_day:reviewLimit,learning_steps:learning,relearning_steps:relearning,weights,updated_by:user.id,updated_at:new Date().toISOString()}).eq("id",true);
  if(error)throw error;
  await loadData();render("settings");
  $("#fsrs-settings-message").textContent="Saved. Reload both student platforms to apply the new schedule.";
 }catch(err){msg.textContent=err.message}
}
function render(page){
 const total=reviews.length,accuracy=total?Math.round(reviews.filter(x=>x.rating?x.rating!=="again":x.is_correct).length/total*100):0,testAverage=tests.length?Math.round(tests.reduce((n,x)=>n+Number(x.score_percent),0)/tests.length):null;
 let body="";
 if(page==="overview")body='<div class="stats"><div class="stat"><span>Students</span><b>'+students.length+'</b></div><div class="stat"><span>Groups</span><b>'+groups.length+'</b></div><div class="stat"><span>Vocabulary sets</span><b>'+sets.length+'</b></div><div class="stat"><span>Review attempts</span><b>'+total+'</b></div><div class="stat"><span>Flashcard recall</span><b>'+(total?accuracy+"%":"—")+'</b></div><div class="stat"><span>Written tests</span><b>'+tests.length+(testAverage===null?"":" · "+testAverage+"% avg")+'</b></div></div><section class="panel"><div class="panel-head"><h2>Student activity</h2><button class="secondary" data-page="students">Manage students</button></div>'+studentTable()+'</section><section class="panel"><h2>Recent vocabulary sets</h2>'+tableSets(sets.slice(0,5))+'</section>';
 if(page==="vocabulary")body='<section class="panel"><h2>Create vocabulary set</h2><p class="muted">Paste one English word and Uzbek definition per line.</p><form id="setform" class="form-grid"><label class="field">Unit title<input id="title" required placeholder="e.g. Unit 42 — Education"></label><label class="field">Level<select id="level"><option>General</option><option>A1</option><option>A2</option><option>B1</option><option>B2</option><option>C1</option><option>C2</option><option>IELTS</option></select></label><label class="field span2">Description<input id="description" placeholder="Optional notes"></label><label class="field span2">Vocabulary<textarea id="words" rows="9" required placeholder="abandon - tark etmoq\\nsubstantial - katta; sezilarli\\ncome across - tasodifan uchratmoq"></textarea></label><label class="field"><span><input id="publish" type="checkbox" checked> Publish immediately</span></label><div class="field"><button class="primary">Save vocabulary set</button><p class="error" id="seterror"></p></div></form></section><section class="panel"><h2>Manage vocabulary sets</h2>'+tableSets(sets)+'</section>';
 if(page==="students")body='<section class="panel"><div class="panel-head"><h2>Students</h2><span class="pill">'+students.length+' students</span></div>'+studentTable()+'</section>';
 if(page==="groups")body=groupsPage();
  if(page==="settings")body=fsrsSettingsPage();
 app.innerHTML='<div class="wrap"><div class="hero"><div><div class="eyebrow">TEACHER WORKSPACE</div><h1>Welcome, '+esc(profile.name||"Teacher")+'</h1><p class="muted">Create vocabulary, organise classes and assign homework.</p></div></div><nav class="nav"><button data-page="overview" class="'+(page==="overview"?"active":"")+'">Overview</button><button data-page="vocabulary" class="'+(page==="vocabulary"?"active":"")+'">Vocabulary</button><button data-page="students" class="'+(page==="students"?"active":"")+'">Students</button><button data-page="groups" class="'+(page==="groups"?"active":"")+'">Groups & homework</button><button data-page="settings">FSRS settings</button></nav><div id="notice"></div>'+body+'</div>';
 document.querySelectorAll("[data-page]").forEach(b=>b.onclick=()=>render(b.dataset.page));
 if(page==="vocabulary"){$("#setform").onsubmit=createSet;attachDeckControls();}
  if(page==="settings")$("#fsrs-settings-form").onsubmit=saveFsrsSettings;
 if(page==="groups"){
  attachGroupDeckSelector();
  $("#groupform").onsubmit=createGroup;
  $("#groupassign").onsubmit=assignGroup;
  document.querySelectorAll("[data-members-form]").forEach(f=>f.onsubmit=saveMembers);
 }
}
async function createDeckPrompt(){const title=prompt('New deck name');if(!title||!title.trim())return;const {error}=await db.from('decks').insert({title:title.trim(),created_by:user.id});if(error){alert(error.message);return}await loadData();render('vocabulary')}
function attachDeckControls(){const form=$('#setform');if(!form)return;const row=document.createElement('div');row.className='field span2';const label=document.createElement('label');label.textContent='Anki deck';const select=document.createElement('select');select.id='deck_id';select.innerHTML='<option value="">No deck (standalone)</option>';decks.forEach(d=>{const o=document.createElement('option');o.value=d.id;o.textContent=d.title;select.appendChild(o)});label.appendChild(select);const btn=document.createElement('button');btn.type='button';btn.className='secondary';btn.textContent='＋ Create deck';btn.onclick=createDeckPrompt;row.append(label,btn);form.insertBefore(row,form.firstChild)}
function attachGroupDeckSelector(){const old=$('#assignset');if(!old)return;const label=old.closest('label');if(!label)return;label.textContent='Deck';const select=document.createElement('select');select.id='assigndeck';select.required=true;select.innerHTML='<option value="">Choose deck</option>';decks.forEach(d=>{const o=document.createElement('option');o.value=d.id;o.textContent=d.title;select.appendChild(o)});label.appendChild(select)}
function parseVocabularyLines(raw){const lines=String(raw||"").replace(/\r\n?/g,"\n").split("\n"),words=[],invalid=[];for(let n=0;n<lines.length;n++){const line=lines[n].trim();if(!line)continue;const match=line.match(/^(.+?)\s+[-–—]\s+(.+)$/);if(!match){invalid.push(n+1);continue}const word=match[1].trim(),definition=match[2].trim();if(!word||!definition){invalid.push(n+1);continue}words.push({word,definition,position:words.length})}return {words,invalid}}
async function createSet(e){e.preventDefault();const msg=$("#seterror"),parsed=parseVocabularyLines($("#words").value);msg.textContent="";if(!parsed.words.length){msg.textContent="No valid words. Use: English word - Uzbek definition (one per line).";return}if(parsed.invalid.length){msg.textContent="Check line(s) "+parsed.invalid.join(", ")+". Use English word - Uzbek definition.";return}msg.textContent="Saving "+parsed.words.length+" words…";try{const {data:s,error}=await db.from("vocabulary_sets").insert({title:$("#title").value.trim(),level:$("#level").value,description:$("#description").value.trim(),is_published:$("#publish").checked,created_by:user.id,deck_id:$("#deck_id")?.value||null}).select().single();if(error)throw error;for(let i=0;i<parsed.words.length;i+=100){const {error:ie}=await db.from("vocabulary_items").insert(parsed.words.slice(i,i+100).map(x=>({...x,set_id:s.id})));if(ie){await db.from("vocabulary_sets").delete().eq("id",s.id);throw new Error("Could not save all words: "+ie.message)}}const {count,error:ce}=await db.from("vocabulary_items").select("id",{count:"exact",head:true}).eq("set_id",s.id);if(ce)throw ce;if(count!==parsed.words.length)throw new Error("Saved "+count+" of "+parsed.words.length+" words. Please retry.");if(s.deck_id){for(const link of deckGroups.filter(x=>x.deck_id===s.deck_id)){const ids=members.filter(m=>m.group_id===link.group_id).map(m=>m.student_id);if(ids.length){const {error:ae}=await db.from("vocabulary_assignments").upsert(ids.map(student_id=>({student_id,set_id:s.id,assigned_by:user.id,due_at:link.due_at||null,source_group_id:link.group_id})),{onConflict:"set_id,student_id",ignoreDuplicates:true});if(ae)throw ae}}}await loadData();render("vocabulary");$("#notice").textContent="Successfully saved "+parsed.words.length+" vocabulary words."}catch(err){msg.textContent=err.message}}
async function createGroup(e){e.preventDefault();const name=$("#groupname").value.trim();const {error}=await db.from("student_groups").insert({name,created_by:user.id});if(error){alert(error.message);return}await loadData();render("groups")}
async function saveMembers(e){
 e.preventDefault();
 const groupId=e.currentTarget.dataset.membersForm,selected=[...e.currentTarget.querySelector("select").selectedOptions].map(o=>o.value),previous=members.filter(m=>m.group_id===groupId).map(m=>m.student_id),removed=previous.filter(id=>!selected.includes(id));
 const {error:delErr}=await db.from("group_members").delete().eq("group_id",groupId);if(delErr){alert(delErr.message);return}
 if(selected.length){const {error}=await db.from("group_members").insert(selected.map(student_id=>({group_id:groupId,student_id})));if(error){alert(error.message);return}}
 const links=deckGroups.filter(x=>x.group_id===groupId),linkedSets=sets.filter(s=>s.is_published&&links.some(x=>x.deck_id===s.deck_id));
 const rows=selected.flatMap(student_id=>linkedSets.map(set=>({student_id,set_id:set.id,assigned_by:user.id,due_at:links.find(x=>x.deck_id===set.deck_id)?.due_at||null,source_group_id:groupId})));
 if(rows.length){const {error}=await db.from("vocabulary_assignments").upsert(rows,{onConflict:"set_id,student_id",ignoreDuplicates:true});if(error){alert(error.message);return}}
 for(const studentId of removed){
  const {data:owned,error}=await db.from("vocabulary_assignments").select("id,set_id").eq("student_id",studentId).eq("source_group_id",groupId);
  if(error){alert(error.message);return}
  for(const assignment of owned||[]){
   const set=sets.find(x=>x.id===assignment.set_id),other=members.filter(m=>m.student_id===studentId&&m.group_id!==groupId).map(m=>m.group_id);
   const alternative=other.find(g=>deckGroups.some(link=>link.group_id===g&&link.deck_id===set?.deck_id));
   if(alternative){const {error:ue}=await db.from("vocabulary_assignments").update({source_group_id:alternative}).eq("id",assignment.id);if(ue){alert(ue.message);return}}
   else{const {error:re}=await db.from("vocabulary_assignments").delete().eq("id",assignment.id);if(re){alert(re.message);return}}
  }
 }
 await loadData();render("groups");
}
async function assignGroup(e){
 e.preventDefault();const msg=$("#groupmsg");msg.textContent="Assigning…";
 const groupId=$("#assigngroup").value,deckId=$("#assigndeck").value,due=$("#duedate").value||null,ids=members.filter(m=>m.group_id===groupId).map(m=>m.student_id);
 if(!ids.length){msg.textContent="Add students to this group first.";return}
 const {error:de}=await db.from("deck_groups").upsert({deck_id:deckId,group_id:groupId,assigned_by:user.id,due_at:due?new Date(due).toISOString():null},{onConflict:"deck_id,group_id"});
 if(de){msg.textContent=de.message;return}
 const setIds=sets.filter(s=>s.deck_id===deckId&&s.is_published).map(s=>s.id),rows=ids.flatMap(student_id=>setIds.map(set_id=>({student_id,set_id,assigned_by:user.id,due_at:due?new Date(due).toISOString():null,source_group_id:groupId})));
 if(rows.length){const {error}=await db.from("vocabulary_assignments").upsert(rows,{onConflict:"set_id,student_id",ignoreDuplicates:true});if(error){msg.textContent=error.message;return}}
 await loadData();render("groups");$("#notice").textContent="Homework assigned to "+ids.length+" students.";
}
document.addEventListener("click",async e=>{
 const t=e.target.closest("[data-toggle]");if(t){const {error}=await db.from("vocabulary_sets").update({is_published:t.dataset.state!=="true"}).eq("id",t.dataset.toggle);if(error)alert(error.message);else{await loadData();render("vocabulary")}}
 const d=e.target.closest("[data-delete]");if(d&&confirm("Delete this vocabulary set and its words?")){const {error}=await db.from("vocabulary_sets").delete().eq("id",d.dataset.delete);if(error)alert(error.message);else{await loadData();render("vocabulary")}}
 const a=e.target.closest("[data-assign]");if(a){const selector=document.querySelector('[data-set-for="'+a.dataset.assign+'"]'),setId=selector?.value;if(!setId){alert("Choose a published vocabulary set first.");return}const {error}=await db.from("vocabulary_assignments").upsert({student_id:a.dataset.assign,set_id:setId,assigned_by:user.id,source_group_id:null},{onConflict:"set_id,student_id"});if(error)alert(error.message);else{await loadData();render("students");$("#notice").textContent="Vocabulary homework assigned."}}
 const join=e.target.closest("[data-join-group]");if(join){const sel=document.querySelector('[data-group-for="'+join.dataset.joinGroup+'"]'),groupId=sel?.value;if(!groupId){alert("Choose a group first.");return}const {error}=await db.from("group_members").upsert({group_id:groupId,student_id:join.dataset.joinGroup},{onConflict:"group_id,student_id"});if(error){alert(error.message);return}const links=deckGroups.filter(x=>x.group_id===groupId),linkedSets=sets.filter(s=>s.is_published&&links.some(x=>x.deck_id===s.deck_id)),rows=linkedSets.map(set=>({student_id:join.dataset.joinGroup,set_id:set.id,assigned_by:user.id,due_at:links.find(x=>x.deck_id===set.deck_id)?.due_at||null,source_group_id:groupId}));if(rows.length){const {error:ae}=await db.from("vocabulary_assignments").upsert(rows,{onConflict:"set_id,student_id",ignoreDuplicates:true});if(ae){alert(ae.message);return}}await loadData();render("students");$("#notice").textContent="Student added to group"+(rows.length?" and given its homework.":".")}
 const reset=e.target.closest("[data-reset-student]");if(reset){if(!confirm("Generate a new temporary password? The student's current password will stop working."))return;await manageStudent(reset.dataset.resetStudent,"reset_password")}
 const remove=e.target.closest("[data-delete-student]");if(remove){if(!confirm("Permanently delete this student account? This cannot be undone."))return;await manageStudent(remove.dataset.deleteStudent,"delete")}
 const g=e.target.closest("[data-delete-group]");if(g&&confirm("Delete this group? Group-sourced homework will be revoked unless the student still receives it through another group. Individual assignments will remain.")){const groupId=g.dataset.deleteGroup,{data:owned,error:oe}=await db.from("vocabulary_assignments").select("id,student_id,set_id").eq("source_group_id",groupId);if(oe){alert(oe.message);return}for(const a of owned||[]){const set=sets.find(x=>x.id===a.set_id),other=members.filter(m=>m.student_id===a.student_id&&m.group_id!==groupId).map(m=>m.group_id),alternative=other.find(id=>deckGroups.some(link=>link.group_id===id&&link.deck_id===set?.deck_id));if(alternative){const {error}=await db.from("vocabulary_assignments").update({source_group_id:alternative}).eq("id",a.id);if(error){alert(error.message);return}}else{const {error}=await db.from("vocabulary_assignments").delete().eq("id",a.id);if(error){alert(error.message);return}}}const {error}=await db.from("student_groups").delete().eq("id",groupId);if(error)alert(error.message);else{await loadData();render("groups")}}
});
db.auth.onAuthStateChange(event=>{if(event==="SIGNED_OUT")login()});
boot().catch(err=>{app.innerHTML='<section class="auth"><h2>Dashboard error</h2><p class="error">'+esc(err.message)+'</p><button class="secondary" onclick="location.reload()">Reload</button></section>'});
})();