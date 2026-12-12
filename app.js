// Публичные параметры Supabase. Не вставляйте сюда Secret/service_role key.
const SUPABASE_URL="https://pcaydqqqegnwnzqnhqbl.supabase.co", KEY="sb_publishable_ipT9mQ-PhyiKRKQ0csHaPA_f4UG7mgC";
const db=window.supabase.createClient(SUPABASE_URL,KEY),$=id=>document.getElementById(id);
const today=()=>{let d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`};
const shift=(s,n)=>{let d=new Date(s+"T12:00:00");d.setDate(d.getDate()+n);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`};
const nice=s=>new Date(s+"T12:00:00").toLocaleDateString("ru-RU",{day:"numeric",month:"long",year:"numeric"});
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let user=null,tasks=[],subjects=[],sessions=[],selected=today(),month=new Date(),editing=null,mode="work",work=25,rest=5,remaining=1500,running=false,interval=null,channel=null;
function chooseTaskDate(){if(tasks.some(t=>t.date===selected))return;const upcoming=tasks.filter(t=>t.date>=today()).sort((a,b)=>a.date.localeCompare(b.date));selected=upcoming[0]?.date||[...tasks].sort((a,b)=>b.date.localeCompare(a.date))[0]?.date||today()}
function toast(s){$("toast").textContent=s;$("toast").hidden=false;clearTimeout(toast.t);toast.t=setTimeout(()=>$("toast").hidden=true,2800)}
function status(s){$("sync").textContent=s}
function showAuth(){$("login").hidden=!!user;$("app").hidden=!user;$("email").textContent=user?.email||""}
async function auth(){
  $("today").textContent=new Date().toLocaleDateString("ru-RU",{weekday:"long",day:"numeric",month:"long"});
  bind();
  $("signin").onclick=async()=>{
    const button=$("signin"),msg=$("authmsg");
    button.disabled=true;button.textContent="Переход к Google…";msg.textContent="Открываем страницу входа…";
    try{
      const {error}=await db.auth.signInWithOAuth({provider:"google",options:{redirectTo:location.origin+location.pathname}});
      if(error)throw error;
      msg.textContent="Если переход не начался, проверь настройки Google в Supabase.";
    }catch(error){
      console.error("Google sign-in error:",error);
      msg.textContent="Ошибка входа: "+(error?.message||String(error));
      button.disabled=false;button.textContent="Продолжить с Google";
    }
  };
  $("signout").onclick=()=>db.auth.signOut();
  db.auth.onAuthStateChange((_e,s)=>{user=s?.user||null;showAuth();if(user)load()});
  try{
    const {data:{session},error}=await db.auth.getSession();
    if(error)throw error;
    user=session?.user||null;showAuth();if(user)await load();
  }catch(error){
    console.error("Supabase initialization error:",error);
    $("authmsg").textContent="Не удалось подключиться к Supabase: "+(error?.message||String(error));
  }
  if("serviceWorker"in navigator&&location.protocol.startsWith("http"))navigator.serviceWorker.register("./service-worker.js").catch(()=>{});
}
async function load(){status("Синхронизация…");let r=await Promise.all([db.from("planner_tasks").select("*").order("date").order("time"),db.from("planner_subjects").select("*").order("name"),db.from("planner_sessions").select("*").order("created_at")]);let err=r.find(x=>x.error)?.error;if(err){console.error(err);status("Ошибка базы");toast("Проверь, что выполнила schema.sql из архива.");return}tasks=r[0].data||[];subjects=r[1].data||[];sessions=r[2].data||[];chooseTaskDate();render();status("☁ Синхронизировано");if(channel)db.removeChannel(channel);channel=db.channel("planner-"+user.id).on("postgres_changes",{event:"*",schema:"public",table:"planner_tasks",filter:`user_id=eq.${user.id}`},refreshTasks).on("postgres_changes",{event:"*",schema:"public",table:"planner_subjects",filter:`user_id=eq.${user.id}`},refreshSubjects).on("postgres_changes",{event:"*",schema:"public",table:"planner_sessions",filter:`user_id=eq.${user.id}`},refreshSessions).subscribe()}
async function refreshTasks(){let {data,error}=await db.from("planner_tasks").select("*").order("date").order("time");if(!error){tasks=data||[];chooseTaskDate();render();status("☁ Синхронизировано")}}
async function refreshSubjects(){let {data,error}=await db.from("planner_subjects").select("*").order("name");if(!error){subjects=data||[];renderSubjects();fillSubjects()}}
async function refreshSessions(){let {data,error}=await db.from("planner_sessions").select("*");if(!error){sessions=data||[];renderStats()}}
async function save(table,payload,id){status("Сохранение…");let q=id?db.from(table).update(payload).eq("id",id).eq("user_id",user.id):db.from(table).insert({...payload,user_id:user.id});let {error}=await q;if(error){status("Ошибка");toast(error.message);return false}status("☁ Синхронизировано");return true}
async function del(table,id){let {error}=await db.from(table).delete().eq("id",id).eq("user_id",user.id);if(error){toast(error.message);return false}return true}
function page(n){document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.page===n));document.querySelectorAll(".page").forEach(p=>p.hidden=p.id!==n);if(n==="calendar")renderCalendar();if(n==="stats")renderStats()}
function fillSubjects(){}
function taskHTML(t){return `<div class="task"><input type="checkbox" data-act="toggle" data-id="${t.id}" ${t.done?"checked":""}><div class="taskbody"><div class="taskname ${t.done?"done":""}">${esc(t.title)}</div><div class="meta">${t.time?`◷ ${esc(t.time)}`:""} ${t.subject?`<span class="tag">${esc(t.subject)}</span>`:""}<span class="tag">${esc(t.priority)}</span>${t.reminder?"🔔":""}</div>${t.note?`<p class="muted">${esc(t.note)}</p>`:""}</div><div class="taskactions"><button data-act="edit" data-id="${t.id}">✎</button><button data-act="delete" data-id="${t.id}">×</button></div></div>`}
function renderTasks(){let all=tasks.filter(t=>t.date===selected),f=$("filter").value,shown=all.filter(t=>f==="all"||(f==="done"?t.done:!t.done));$("taskList").innerHTML=shown.length?shown.map(taskHTML).join():'<p class="muted" style="text-align:center;padding:20px">На этот день задач нет 🌷</p>';$("dateLabel").textContent=nice(selected);let done=all.filter(t=>t.done).length;$("progressText").textContent=`Выполнено ${done} из ${all.length}`;$("percent").textContent=(all.length?Math.round(done/all.length*100):0)+"%";$("bar").style.width=(all.length?done/all.length*100:0)+"%"}
function openForm(t){editing=t?.id||null;$("formTitle").textContent=t?"Изменить задачу":"Новая задача";$("title").value=t?.title||"";$("date").value=t?.date||selected;$("time").value=t?.time||"";$("priority").value=t?.priority||"Обычный";$("note").value=t?.note||"";$("reminder").checked=!!t?.reminder;$("taskForm").hidden=false;$("title").focus()}
async function taskSubmit(e){e.preventDefault();let p={title:$("title").value.trim(),date:$("date").value,time:$("time").value||null,subject:null,priority:$("priority").value,note:$("note").value,reminder:$("reminder").checked,done:editing?(tasks.find(t=>t.id===editing)?.done||false):false};if(!p.title||!p.date)return;if(await save("planner_tasks",p,editing)){$("taskForm").hidden=true;selected=p.date;editing=null;await refreshTasks();toast("Задача сохранена 💜");if(p.reminder)remind(p)}}
function remind(t){if(!("Notification"in window))return;Notification.requestPermission().then(p=>{let ms=new Date(t.date+"T"+t.time).getTime()-Date.now();if(p==="granted"&&t.time&&t.date===today()&&ms>0&&ms<86400000)setTimeout(()=>new Notification("Напоминание: "+t.title),ms);else if(p!=="granted")toast("Разреши уведомления в браузере.")})}
async function taskAction(e){let b=e.target.closest("[data-act]");if(!b)return;let t=tasks.find(x=>x.id===b.dataset.id);if(!t)return;if(b.dataset.act==="edit"){openForm(t);return}if(b.dataset.act==="delete"){if(confirm("Удалить задачу?")&&await del("planner_tasks",t.id))await refreshTasks();return}if(b.dataset.act==="toggle"&&await save("planner_tasks",{done:b.checked},t.id))await refreshTasks()}
function renderCalendar(){let y=month.getFullYear(),m=month.getMonth(),off=(new Date(y,m,1).getDay()+6)%7,days=new Date(y,m+1,0).getDate();$("month").textContent=month.toLocaleDateString("ru-RU",{month:"long",year:"numeric"});let h="<span></span>".repeat(off);for(let d=1;d<=days;d++){let s=`${y}-${String(m+1).padStart(2,"0")}-${String(d).padStart(2,"0")}`,has=tasks.some(t=>t.date===s);h+=`<button class="day ${s===selected?"selected":""} ${s===today()?"today":""}" data-date="${s}">${d}${has?'<i class="dot"></i>':'<i style="height:5px"></i>'}</button>`}$("days").innerHTML=h;let list=tasks.filter(t=>t.date===selected);$("dayTitle").textContent="Задачи на "+nice(selected);$("dayTasks").innerHTML=list.length?list.map(taskHTML).join():'<p class="muted">На этот день задач нет.</p>'}
function renderSubjects(){$("subjectList").innerHTML=subjects.length?subjects.map(s=>`<div class="subject"><div>📚 <b>${esc(s.name)}</b><p class="muted">${tasks.filter(t=>t.subject===s.name).length} задач</p></div><button class="link" data-sub="${s.id}">Удалить</button></div>`).join():'<p class="muted">Добавь первый предмет.</p>'}
function renderStats(){let done=tasks.filter(t=>t.done).length,mins=sessions.reduce((a,s)=>a+s.minutes,0);$("doneStat").textContent=done;$("totalStat").textContent=tasks.length;$("minutesStat").textContent=mins;let ds=Array.from({length:7},(_,i)=>shift(today(),i-6)),vs=ds.map(d=>sessions.filter(s=>s.study_date===d).reduce((a,s)=>a+s.minutes,0)),max=Math.max(30,...vs);$("weekly").innerHTML=ds.map((d,i)=>`<div class="col">${vs[i]||""}<div class="bar" style="height:${Math.max(vs[i]?5:2,vs[i]/max*85)}px"></div>${new Date(d+"T12:00:00").toLocaleDateString("ru-RU",{weekday:"short"})}</div>`).join("")}
function render(){renderTasks();renderCalendar();renderStats()}
function updateClock(){$("clock").textContent=String(Math.floor(remaining/60)).padStart(2,"0")+":"+String(remaining%60).padStart(2,"0");$("clockLabel").textContent=mode==="work"?"Время учиться":mode==="short"?"Короткий перерыв":"Длинный отдых";$("start").textContent=running?"Ⅱ Пауза":"▶ "+(remaining<(mode==="work"?work*60:mode==="short"?rest*60:900)?"Продолжить":"Начать")}
function stop(){running=false;clearInterval(interval);interval=null;updateClock()}
async function finish(){stop();if(mode==="work"){let {error}=await db.from("planner_sessions").insert({user_id:user.id,minutes:work,study_date:today(),task_id:$("timerTask").value||null});if(error)toast("Не удалось сохранить сессию");else{await refreshSessions();toast("Отлично! Учебная сессия завершена 🌸");if("Notification"in window&&Notification.permission==="granted")new Notification("Время учёбы завершено! Пора отдохнуть.")}}else toast("Перерыв завершён!");mode=mode==="work"?"short":"work";document.querySelectorAll("[data-mode]").forEach(b=>b.classList.toggle("active",b.dataset.mode===mode));remaining=(mode==="work"?work:rest)*60;updateClock()}
function bind(){
  document.querySelectorAll("[data-page]").forEach(b=>b.onclick=()=>page(b.dataset.page));
  document.querySelectorAll("[data-theme]").forEach(b=>b.onclick=()=>setTheme(b.dataset.theme));
  $("add").onclick=()=>openForm();
  $("calAdd").onclick=()=>{page("tasks");openForm()};
  $("cancel").onclick=()=>{$("taskForm").hidden=true;editing=null};
  $("taskForm").onsubmit=taskSubmit;
  $("taskList").onclick=taskAction;$("taskList").onchange=taskAction;
  $("dayTasks").onclick=taskAction;$("dayTasks").onchange=taskAction;
  $("filter").onchange=renderTasks;
  $("todayBtn").onclick=()=>{selected=today();renderTasks()};
  $("prev").onclick=()=>{month.setMonth(month.getMonth()-1);renderCalendar()};
  $("next").onclick=()=>{month.setMonth(month.getMonth()+1);renderCalendar()};
  $("days").onclick=e=>{let b=e.target.closest("[data-date]");if(b){selected=b.dataset.date;renderCalendar();renderTasks()}};
}
function setTheme(name){
  document.documentElement.dataset.theme=name;
  document.querySelectorAll("[data-theme]").forEach(b=>b.classList.toggle("active",b.dataset.theme===name));
  try{localStorage.setItem("planner-theme",name)}catch(e){}
}
function initTheme(){let saved="lavender";try{saved=localStorage.getItem("planner-theme")||"lavender"}catch(e){}setTheme(saved)}
initTheme();
auth();
