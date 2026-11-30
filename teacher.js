(function(){
"use strict";
const db=window.supabase.createClient(window.SUPABASE_URL,window.SUPABASE_PUBLISHABLE_KEY);
const app=document.getElementById("app"),userbar=document.getElementById("userbar");
let user=null,profile=null,sets=[],students=[],reviews=[],assignments=[];
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const $=s=>document.querySelector(s);
function login(){
 userbar.innerHTML="";
 app.innerHTML='<section class="auth"><div class="eyebrow">VOCAB MASTERS • TEACHER ACCESS</div><h1>Teacher dashboard</h1><p class="muted">Sign in with your teacher account to manage vocabulary and student progress.</p><form id="login"><label class="field">Email<input id="email" type="email" autocomplete="username" required placeholder="teacher@example.com"></label><label class="field">Password<input id="password" type="password" autocomplete="current-password" required placeholder="Your password"></label><button class="primary wide" id="submit">Sign in</button><p class="error" id="error"></p></form></section>';
 $("#login").onsubmit=async e=>{e.preventDefault();$("#submit").disabled=true;$("#error").textContent="";try{const {data,error}=await db.auth.signInWithPassword({email:$("#email").value.trim(),password:$("#password").value});if(error)throw error;await boot()}catch(err){$("#error").textContent=err.message}finally{$("#submit").disabled=false}};
}
async function boot(){
 const {data:{user:u},error:ue}=await db.auth.getUser();if(ue)throw ue;user=u;
 if(!user){login();return}
 const {data:p,error}=await db.from("profiles").select("id,email,username,name,role").eq("id",user.id).single();if(error)throw error;profile=p;
 if(profile.role!=="teacher"){await db.auth.signOut();login();$("#error").textContent="This account does not have teacher access.";return}
 userbar.innerHTML='<span>'+esc(profile.name||profile.email)+'</span><button class="secondary" id="signout">Sign out</button>';
 $("#signout").onclick=async()=>{await db.auth.signOut();login()};
 await loadData();render("overview");
}
async function loadData(){
 const results=await Promise.all([
  db.from("vocabulary_sets").select("*").order("created_at",{ascending:false}),
  db.from("profiles").select("id,email,username,name,created_at").eq("role","student").order("created_at",{ascending:false}),
  db.from("review_events").select("student_id,is_correct,item_id,reviewed_at"),
  db.from("vocabulary_assignments").select("student_id,set_id")
 ]);
 for(const r of results)if(r.error)throw r.error;
 [sets,students,reviews,assignments]=results.map(r=>r.data||[]);
}
function tableSets(list){if(!list.length)return '<p class="empty">No vocabulary sets yet. Create your first set above.</p>';return '<div class="table-wrap"><table><thead><tr><th>Vocabulary set</th><th>Level</th><th>Words</th><th>Status</th><th>Actions</th></tr></thead><tbody>'+list.map(s=>'<tr><td><b>'+esc(s.title)+'</b><small>'+esc(s.description)+'</small></td><td>'+esc(s.level)+'</td><td>'+((s.items_count)||"—")+'</td><td><span class="pill '+(s.is_published?"green":"")+'">'+(s.is_published?"Published":"Draft")+'</span></td><td><button class="small" data-toggle="'+s.id+'" data-state="'+s.is_published+'">'+(s.is_published?"Unpublish":"Publish")+'</button> <button class="small danger" data-delete="'+s.id+'">Delete</button></td></tr>').join("")+'</tbody></table></div>'}
function studentTable(){
 if(!students.length)return '<p class="empty">No student accounts yet.</p>';
 return '<div class="table-wrap"><table><thead><tr><th>Student</th><th>Review attempts</th><th>Accuracy</th><th>Assigned sets</th><th>Assign vocabulary</th></tr></thead><tbody>'+students.map(s=>{const ev=reviews.filter(x=>x.student_id===s.id),acc=ev.length?Math.round(ev.filter(x=>x.is_correct).length/ev.length*100):0;return '<tr><td><b>'+esc(s.name||"Student")+'</b><small>@'+esc(s.username||"")+'</small></td><td>'+ev.length+'</td><td>'+acc+'%</td><td>'+assignments.filter(a=>a.student_id===s.id).length+'</td><td><div class="unit-line"><select data-set-for="'+s.id+'"><option value="">Choose set</option>'+sets.filter(x=>x.is_published).map(x=>'<option value="'+x.id+'">'+esc(x.title)+'</option>').join("")+'</select><button class="small" data-assign="'+s.id+'">Assign</button></div></td></tr>'}).join("")+'</tbody></table></div>';
}
function render(page){
 const total=reviews.length,accuracy=total?Math.round(reviews.filter(x=>x.is_correct).length/total*100):0;
 let body="";
 if(page==="overview")body='<div class="stats"><div class="stat"><span>Students</span><b>'+students.length+'</b></div><div class="stat"><span>Vocabulary sets</span><b>'+sets.length+'</b></div><div class="stat"><span>Review attempts</span><b>'+total+'</b></div><div class="stat"><span>Accuracy</span><b>'+accuracy+'%</b></div></div><section class="panel"><div class="panel-head"><h2>Student activity</h2><button class="secondary" data-page="students">Manage students</button></div>'+studentTable()+'</section><section class="panel"><h2>Recent vocabulary sets</h2>'+tableSets(sets.slice(0,5))+'</section>';
 if(page==="vocabulary")body='<section class="panel"><h2>Create vocabulary set</h2><p class="muted">Paste one English word and Uzbek definition per line.</p><form id="setform" class="form-grid"><label class="field">Unit title<input id="title" required placeholder="e.g. Unit 42 — Education"></label><label class="field">Level<select id="level"><option>General</option><option>A1</option><option>A2</option><option>B1</option><option>B2</option><option>C1</option><option>C2</option><option>IELTS</option></select></label><label class="field span2">Description<input id="description" placeholder="Optional notes"></label><label class="field span2">Vocabulary<textarea id="words" rows="9" required placeholder="abandon - tark etmoq\nsubstantial - katta; sezilarli\ncome across - tasodifan uchratmoq"></textarea></label><label class="field"><span><input id="publish" type="checkbox" checked> Publish immediately</span></label><div class="field"><button class="primary">Save vocabulary set</button><p class="error" id="seterror"></p></div></form></section><section class="panel"><h2>Manage vocabulary sets</h2>'+tableSets(sets)+'</section>';
 if(page==="students")body='<section class="panel"><div class="panel-head"><h2>Students</h2><span class="pill">'+students.length+' students</span></div>'+studentTable()+'</section>';
 app.innerHTML='<div class="wrap"><div class="hero"><div><div class="eyebrow">TEACHER WORKSPACE</div><h1>Welcome, '+esc(profile.name||"Teacher")+'</h1><p class="muted">Create vocabulary sets, assign them and track student revision.</p></div></div><nav class="nav"><button data-page="overview" class="'+(page==="overview"?"active":"")+'">Overview</button><button data-page="vocabulary" class="'+(page==="vocabulary"?"active":"")+'">Vocabulary</button><button data-page="students" class="'+(page==="students"?"active":"")+'">Students</button></nav><div id="notice"></div>'+body+'</div>';
 document.querySelectorAll("[data-page]").forEach(b=>b.onclick=()=>render(b.dataset.page));
 if(page==="vocabulary")$("#setform").onsubmit=createSet;
}
async function createSet(e){
 e.preventDefault();const msg=$("#seterror");msg.textContent="Saving…";
 const parsed=$("#words").value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean).map(line=>{const i=line.indexOf("-");return i>0?{word:line.slice(0,i).trim(),definition:line.slice(i+1).trim()}:null}).filter(x=>x&&x.definition).map((x,i)=>({...x,position:i}));
 if(!parsed.length){msg.textContent="Use English word - Uzbek definition, one per line.";return}
 try{const {data:s,error}=await db.from("vocabulary_sets").insert({title:$("#title").value.trim(),level:$("#level").value,description:$("#description").value.trim(),is_published:$("#publish").checked,created_by:user.id}).select().single();if(error)throw error;const {error:ie}=await db.from("vocabulary_items").insert(parsed.map(x=>({...x,set_id:s.id})));if(ie){await db.from("vocabulary_sets").delete().eq("id",s.id);throw ie}await loadData();render("vocabulary")}catch(err){msg.textContent=err.message}
}
document.addEventListener("click",async e=>{
 const t=e.target.closest("[data-toggle]");if(t){const {error}=await db.from("vocabulary_sets").update({is_published:t.dataset.state!=="true"}).eq("id",t.dataset.toggle);if(error)alert(error.message);else{await loadData();render("vocabulary")}}
 const d=e.target.closest("[data-delete]");if(d&&confirm("Delete this vocabulary set and its words?")){const {error}=await db.from("vocabulary_sets").delete().eq("id",d.dataset.delete);if(error)alert(error.message);else{await loadData();render("vocabulary")}}
 const a=e.target.closest("[data-assign]");if(a){const select=document.querySelector('[data-set-for="'+a.dataset.assign+'"]'),setId=select?.value;if(!setId){alert("Choose a published vocabulary set first.");return}const {error}=await db.from("vocabulary_assignments").upsert({student_id:a.dataset.assign,set_id:setId,assigned_by:user.id},{onConflict:"set_id,student_id"});if(error)alert(error.message);else{await loadData();render("students");$("#notice").textContent="Vocabulary set assigned successfully."}}
});
db.auth.onAuthStateChange(event=>{if(event==="SIGNED_OUT")login()});
boot().catch(err=>{app.innerHTML='<section class="auth"><h2>Dashboard error</h2><p class="error">'+esc(err.message)+'</p><button class="secondary" onclick="location.reload()">Reload</button></section>'});
})();