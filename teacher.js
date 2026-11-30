(function(){
"use strict";
const db=window.supabase.createClient(window.SUPABASE_URL,window.SUPABASE_PUBLISHABLE_KEY);
const app=document.getElementById("app"),userbar=document.getElementById("userbar");
let user=null,profile=null,sets=[],students=[],reviews=[],assignments=[],groups=[],members=[],decks=[],deckGroups=[];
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
async function loadData(){
 const results=await Promise.all([
  db.from("vocabulary_sets").select("*").order("created_at",{ascending:false}),
  db.from("profiles").select("id,email,username,name,created_at").eq("role","student").order("created_at",{ascending:false}),
  db.from("review_events").select("student_id,is_correct,item_id,reviewed_at,rating,interval_days"),
  db.from("vocabulary_assignments").select("student_id,set_id,due_at"),
  db.from("student_groups").select("*").order("name"),
  db.from("group_members").select("group_id,student_id"),
  db.from("student_card_progress").select("student_id,item_id,due_at,repetitions"),
  db.from("decks").select("*").order("title"),
  db.from("deck_groups").select("deck_id,group_id,due_at")
 ]);
 for(const r of results)if(r.error)throw r.error;
 [sets,students,reviews,assignments,groups,members,window.cardProgress,decks,deckGroups]=results.map(r=>r.data||[]);
}
function tableSets(list){
 if(!list.length)return '<p class="empty">No vocabulary sets yet. Create your first set above.</p>';
 return '<div class="table-wrap"><table><thead><tr><th>Vocabulary set</th><th>Level</th><th>Words</th><th>Status</th><th>Actions</th></tr></thead><tbody>'+list.map(s=>'<tr><td><b>'+esc(s.title)+'</b><small>'+esc(s.description)+'</small></td><td>'+esc(s.level)+'</td><td>—</td><td><span class="pill '+(s.is_published?"green":"")+'">'+(s.is_published?"Published":"Draft")+'</span></td><td><button class="small" data-toggle="'+s.id+'" data-state="'+s.is_published+'">'+(s.is_published?"Unpublish":"Publish")+'</button> <button class="small danger" data-delete="'+s.id+'">Delete</button></td></tr>').join("")+'</tbody></table></div>';
}
function studentTable(){
 if(!students.length)return '<p class="empty">No student accounts yet.</p>';
 return '<div class="table-wrap"><table><thead><tr><th>Student</th><th>Group</th><th>Review attempts</th><th>Retention (30d)</th><th>Mature retention</th><th>Due cards</th><th>Assigned sets</th><th>Assign individually</th></tr></thead><tbody>'+students.map(s=>{
 const ev=reviews.filter(x=>x.student_id===s.id),recent=ev.filter(x=>new Date(x.reviewed_at).getTime()>=Date.now()-30*86400000),acc=recent.length?Math.round(recent.filter(x=>x.rating?x.rating!=="again":x.is_correct).length/recent.length*100):null,mature=ev.filter(x=>Number(x.interval_days||0)>=21),matureRate=mature.length?Math.round(mature.filter(x=>x.rating?x.rating!=="again":x.is_correct).length/mature.length*100):null,due=(window.cardProgress||[]).filter(x=>x.student_id===s.id&&new Date(x.due_at).getTime()<=Date.now()).length;
 const gs=members.filter(m=>m.student_id===s.id).map(m=>groups.find(g=>g.id===m.group_id)?.name).filter(Boolean).join(", ");
 return '<tr><td><b>'+esc(s.name||"Student")+'</b><small>@'+esc(s.username||"")+'</small></td><td>'+esc(gs||"—")+'</td><td>'+ev.length+'</td><td>'+(acc===null?'—':acc+'%')+'</td><td>'+(matureRate===null?'—':matureRate+'%')+'</td><td>'+due+'</td><td>'+assignments.filter(a=>a.student_id===s.id).length+'</td><td><div class="unit-line"><select data-set-for="'+s.id+'"><option value="">Choose set</option>'+sets.filter(x=>x.is_published).map(x=>'<option value="'+x.id+'">'+esc(x.title)+'</option>').join("")+'</select><button class="small" data-assign="'+s.id+'">Assign</button></div></td></tr>';
 }).join("")+'</tbody></table></div>';
}
function groupsPage(){
 const cards=groups.map(g=>{
  const ids=members.filter(m=>m.group_id===g.id).map(m=>m.student_id);
  return '<article class="group-card"><div class="panel-head"><div><h3>'+esc(g.name)+'</h3><p class="muted">'+ids.length+' students</p></div><button class="small danger" data-delete-group="'+g.id+'">Delete group</button></div><form data-members-form="'+g.id+'"><label class="field">Students in this group<select multiple name="student_ids" size="6">'+students.map(s=>'<option value="'+s.id+'" '+(ids.includes(s.id)?"selected":"")+'>'+esc(s.name||s.username||s.email)+'</option>').join("")+'</select></label><button class="small">Save group members</button></form></article>';
 }).join("");
 return '<section class="panel"><h2>Create a group</h2><form id="groupform" class="unit-line"><input id="groupname" required placeholder="e.g. IELTS Evening Group"><button class="primary">Create group</button></form><p class="muted">Create a class group, then select its students below.</p></section><section class="panel"><h2>Manage groups</h2>'+(cards||'<p class="empty">No groups yet. Create your first group.</p>')+'</section><section class="panel"><h2>Assign homework to a group</h2><p class="muted">Every published vocabulary set in the selected deck will be assigned to this group.</p><form id="groupassign" class="form-grid"><label class="field">Group<select id="assigngroup" required><option value="">Choose group</option>'+groups.map(g=>'<option value="'+g.id+'">'+esc(g.name)+'</option>').join("")+'</select></label><label class="field">Published vocabulary<select id="assignset" required><option value="">Choose set</option>'+sets.filter(s=>s.is_published).map(s=>'<option value="'+s.id+'">'+esc(s.title)+'</option>').join("")+'</select></label><label class="field">Due date (optional)<input id="duedate" type="datetime-local"></label><div class="field"><button class="primary">Assign homework</button><p id="groupmsg" class="muted"></p></div></form></section>';
}
function render(page){
 const total=reviews.length,accuracy=total?Math.round(reviews.filter(x=>x.is_correct).length/total*100):0;
 let body="";
 if(page==="overview")body='<div class="stats"><div class="stat"><span>Students</span><b>'+students.length+'</b></div><div class="stat"><span>Groups</span><b>'+groups.length+'</b></div><div class="stat"><span>Vocabulary sets</span><b>'+sets.length+'</b></div><div class="stat"><span>Review attempts</span><b>'+total+'</b></div></div><section class="panel"><div class="panel-head"><h2>Student activity</h2><button class="secondary" data-page="students">Manage students</button></div>'+studentTable()+'</section><section class="panel"><h2>Recent vocabulary sets</h2>'+tableSets(sets.slice(0,5))+'</section>';
 if(page==="vocabulary")body='<section class="panel"><h2>Create vocabulary set</h2><p class="muted">Paste one English word and Uzbek definition per line.</p><form id="setform" class="form-grid"><label class="field">Unit title<input id="title" required placeholder="e.g. Unit 42 — Education"></label><label class="field">Level<select id="level"><option>General</option><option>A1</option><option>A2</option><option>B1</option><option>B2</option><option>C1</option><option>C2</option><option>IELTS</option></select></label><label class="field span2">Description<input id="description" placeholder="Optional notes"></label><label class="field span2">Vocabulary<textarea id="words" rows="9" required placeholder="abandon - tark etmoq\\nsubstantial - katta; sezilarli\\ncome across - tasodifan uchratmoq"></textarea></label><label class="field"><span><input id="publish" type="checkbox" checked> Publish immediately</span></label><div class="field"><button class="primary">Save vocabulary set</button><p class="error" id="seterror"></p></div></form></section><section class="panel"><h2>Manage vocabulary sets</h2>'+tableSets(sets)+'</section>';
 if(page==="students")body='<section class="panel"><div class="panel-head"><h2>Students</h2><span class="pill">'+students.length+' students</span></div>'+studentTable()+'</section>';
 if(page==="groups")body=groupsPage();
 app.innerHTML='<div class="wrap"><div class="hero"><div><div class="eyebrow">TEACHER WORKSPACE</div><h1>Welcome, '+esc(profile.name||"Teacher")+'</h1><p class="muted">Create vocabulary, organise classes and assign homework.</p></div></div><nav class="nav"><button data-page="overview" class="'+(page==="overview"?"active":"")+'">Overview</button><button data-page="vocabulary" class="'+(page==="vocabulary"?"active":"")+'">Vocabulary</button><button data-page="students" class="'+(page==="students"?"active":"")+'">Students</button><button data-page="groups" class="'+(page==="groups"?"active":"")+'">Groups & homework</button></nav><div id="notice"></div>'+body+'</div>';
 document.querySelectorAll("[data-page]").forEach(b=>b.onclick=()=>render(b.dataset.page));
 if(page==="vocabulary"){$("#setform").onsubmit=createSet;attachDeckControls();}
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
async function createSet(e){
 e.preventDefault();const msg=$("#seterror");msg.textContent="Saving…";
 const parsed=$("#words").value.split(String.fromCharCode(10)).map(x=>x.trim()).filter(Boolean).map(line=>{const i=line.indexOf("-");return i>0?{word:line.slice(0,i).trim(),definition:line.slice(i+1).trim()}:null}).filter(x=>x&&x.definition).map((x,i)=>({...x,position:i}));
 if(!parsed.length){msg.textContent="Use English word - Uzbek definition, one per line.";return}
 try{const {data:s,error}=await db.from("vocabulary_sets").insert({title:$("#title").value.trim(),level:$("#level").value,description:$("#description").value.trim(),is_published:$("#publish").checked,created_by:user.id,deck_id:$("#deck_id")?.value||null}).select().single();if(error)throw error;const {error:ie}=await db.from("vocabulary_items").insert(parsed.map(x=>({...x,set_id:s.id})));if(ie){await db.from("vocabulary_sets").delete().eq("id",s.id);throw ie}if(s.deck_id){for(const link of deckGroups.filter(x=>x.deck_id===s.deck_id)){const ids=members.filter(m=>m.group_id===link.group_id).map(m=>m.student_id);if(ids.length){const {error:ae}=await db.from("vocabulary_assignments").upsert(ids.map(student_id=>({student_id,set_id:s.id,assigned_by:user.id,due_at:link.due_at||null})),{onConflict:"set_id,student_id"});if(ae)throw ae}}}await loadData();render("vocabulary")}catch(err){msg.textContent=err.message}
}
async function createGroup(e){e.preventDefault();const name=$("#groupname").value.trim();const {error}=await db.from("student_groups").insert({name,created_by:user.id});if(error){alert(error.message);return}await loadData();render("groups")}
async function saveMembers(e){e.preventDefault();const groupId=e.currentTarget.dataset.membersForm,selected=[...e.currentTarget.querySelector("select").selectedOptions].map(o=>o.value);const {error:delErr}=await db.from("group_members").delete().eq("group_id",groupId);if(delErr){alert(delErr.message);return}if(selected.length){const {error}=await db.from("group_members").insert(selected.map(student_id=>({group_id:groupId,student_id})));if(error){alert(error.message);return}const deckIds=deckGroups.filter(x=>x.group_id===groupId).map(x=>x.deck_id),setIds=sets.filter(s=>s.is_published&&deckIds.includes(s.deck_id)).map(s=>s.id);if(setIds.length){const rows=selected.flatMap(student_id=>setIds.map(set_id=>({student_id,set_id,assigned_by:user.id,due_at:deckGroups.find(x=>x.deck_id===deckIds.find(id=>id===x.deck_id)&&x.group_id===groupId)?.due_at||null})));const {error:ae}=await db.from("vocabulary_assignments").upsert(rows,{onConflict:"set_id,student_id"});if(ae){alert(ae.message);return}}}await loadData();render("groups")}
async function assignGroup(e){e.preventDefault();const msg=$("#groupmsg");msg.textContent="Assigning…";const groupId=$("#assigngroup").value,deckId=$("#assigndeck").value,due=$("#duedate").value||null,ids=members.filter(m=>m.group_id===groupId).map(m=>m.student_id);if(!ids.length){msg.textContent="Add students to this group first.";return}const {error:de}=await db.from("deck_groups").upsert({deck_id:deckId,group_id:groupId,assigned_by:user.id,due_at:due?new Date(due).toISOString():null},{onConflict:"deck_id,group_id"});if(de){msg.textContent=de.message;return}const setIds=sets.filter(s=>s.deck_id===deckId&&s.is_published).map(s=>s.id);const rows=ids.flatMap(student_id=>setIds.map(set_id=>({student_id,set_id,assigned_by:user.id,due_at:due?new Date(due).toISOString():null})));if(rows.length){const {error}=await db.from("vocabulary_assignments").upsert(rows,{onConflict:"set_id,student_id"});if(error){msg.textContent=error.message;return}}await loadData();render("groups");$("#notice").textContent="Homework assigned to "+ids.length+" students."}
document.addEventListener("click",async e=>{
 const t=e.target.closest("[data-toggle]");if(t){const {error}=await db.from("vocabulary_sets").update({is_published:t.dataset.state!=="true"}).eq("id",t.dataset.toggle);if(error)alert(error.message);else{await loadData();render("vocabulary")}}
 const d=e.target.closest("[data-delete]");if(d&&confirm("Delete this vocabulary set and its words?")){const {error}=await db.from("vocabulary_sets").delete().eq("id",d.dataset.delete);if(error)alert(error.message);else{await loadData();render("vocabulary")}}
 const a=e.target.closest("[data-assign]");if(a){const setId=document.querySelector('[data-set-for="'+a.dataset.assign+'"]').value;if(!setId){alert("Choose a published vocabulary set first.");return}const {error}=await db.from("vocabulary_assignments").upsert({student_id:a.dataset.assign,set_id:setId,assigned_by:user.id},{onConflict:"set_id,student_id"});if(error)alert(error.message);else{await loadData();render("students");$("#notice").textContent="Vocabulary homework assigned."}}
 const g=e.target.closest("[data-delete-group]");if(g&&confirm("Delete this group? Students and homework will remain.")){const {error}=await db.from("student_groups").delete().eq("id",g.dataset.deleteGroup);if(error)alert(error.message);else{await loadData();render("groups")}}
});
db.auth.onAuthStateChange(event=>{if(event==="SIGNED_OUT")login()});
boot().catch(err=>{app.innerHTML='<section class="auth"><h2>Dashboard error</h2><p class="error">'+esc(err.message)+'</p><button class="secondary" onclick="location.reload()">Reload</button></section>'});
})();