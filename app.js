// Публичные параметры Supabase. Не вставляйте сюда Secret/service_role key.
const SUPABASE_URL="https://pcaydqqqegnwnzqnhqbl.supabase.co", KEY="sb_publishable_ipT9mQ-PhyiKRKQ0csHaPA_f4UG7mgC";
let db=window.supabase?.createClient?window.supabase.createClient(SUPABASE_URL,KEY):null;
const $=id=>document.getElementById(id);
async function ensureSupabase(){
  if(window.supabase?.createClient){if(!db)db=window.supabase.createClient(SUPABASE_URL,KEY);return db}
  const sources=["https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2","https://unpkg.com/@supabase/supabase-js@2"];
  for(const src of sources){
    try{
      await new Promise((resolve,reject)=>{
        const script=document.createElement("script");
        script.src=src;script.async=true;script.onload=resolve;script.onerror=()=>reject(new Error("Не удалось загрузить библиотеку авторизации"));
        document.head.appendChild(script);
      });
      if(window.supabase?.createClient){db=window.supabase.createClient(SUPABASE_URL,KEY);return db}
    }catch(error){console.warn("Supabase CDN unavailable:",src,error)}
  }
  throw new Error("Не удалось загрузить модуль входа. Проверь подключение к интернету и обнови страницу.");
}
const today=()=>{let d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`};
const shift=(s,n)=>{let d=new Date(s+"T12:00:00");d.setDate(d.getDate()+n);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`};
const nice=s=>new Date(s+"T12:00:00").toLocaleDateString("ru-RU",{day:"numeric",month:"long",year:"numeric"});
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let user=null,tasks=[],events=[],sessions=[],selected=today(),calendarSelected=today(),month=new Date(),miniMonth=new Date(),editing=null,eventEditing=null,mode="work",work=25,rest=5,remaining=1500,running=false,interval=null,channel=null;
function chooseTaskDate(){if(!selected)selected=today()}
function toast(s){$("toast").textContent=s;$("toast").hidden=false;clearTimeout(toast.t);toast.t=setTimeout(()=>$("toast").hidden=true,2800)}
function status(s){const el=$("sync");if(el)el.textContent=s}
function showAuth(){$("login").hidden=!!user;$("app").hidden=!user;$("email").textContent=user?.email||""}
async function auth(){
  $("signin").onclick=async()=>{
    const button=$("signin"),msg=$("authmsg");
    button.disabled=true;button.textContent="Переход к Google…";msg.textContent="Открываем страницу входа…";
    try{
      const email=$( "loginEmail" ).value.trim();
      const client=await ensureSupabase();
      const options={redirectTo:location.origin+location.pathname};
      if(email && /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email))options.queryParams={login_hint:email};
      const {error}=await client.auth.signInWithOAuth({provider:"google",options});
      if(error)throw error;
      msg.textContent="Если переход не начался, проверь настройки Google в Supabase.";
    }catch(error){
      console.error("Google sign-in error:",error);
      msg.textContent="Ошибка входа: "+(error?.message||String(error));
      button.disabled=false;button.textContent="Продолжить с Google";
    }
  };
  try{bind()}catch(error){console.error("Planner UI initialization:",error)}
  $("signout").onclick=async()=>{
    try{
      const client=await ensureSupabase();
      const {error}=await client.auth.signOut();
      if(error)throw error;
    }catch(error){
      console.error("Sign-out error:",error);
      toast("Не удалось выйти из аккаунта: "+(error?.message||String(error)));
    }
  };
  try{
    const client=await ensureSupabase();
    client.auth.onAuthStateChange((_e,s)=>{
      const previousUserId=user?.id;
      user=s?.user||null;
      showAuth();
      if(!user){
        if(channel){client.removeChannel(channel);channel=null}
        tasks=[];events=[];sessions=[];
      }else if(user.id!==previousUserId){
        // Do not await database requests inside the auth callback.
        setTimeout(()=>load(),0);
      }
    });
    const {data:{session},error}=await client.auth.getSession();
    if(error)throw error;
    if(user?.id!==session?.user?.id){
      user=session?.user||null;
      showAuth();
      if(user)await load();
    }
  }catch(error){
    console.error("Supabase initialization error:",error);
    $("authmsg").textContent="Не удалось подключиться к Supabase: "+(error?.message||String(error));
  }
  if("serviceWorker"in navigator&&location.protocol.startsWith("http"))navigator.serviceWorker.register("./service-worker.js").catch(()=>{});
}
async function load(){
  status("Синхронизация…");
  const [taskResult,sessionResult,eventResult]=await Promise.all([
    db.from("planner_tasks").select("*").order("date").order("time"),
    db.from("planner_sessions").select("*").order("created_at"),
    db.from("planner_calendar_events").select("*").order("date").order("time")
  ]);
  if(taskResult.error){console.error(taskResult.error);tasks=[];renderTasks();status("Ошибка базы");toast("Не удалось загрузить задачи. Проверь таблицу planner_tasks в Supabase.");return}
  tasks=taskResult.data||[];
  sessions=sessionResult.error?[]:(sessionResult.data||[]);
  if(sessionResult.error)console.warn("Таблица занятий недоступна:",sessionResult.error);
  events=eventResult.error?[]:(eventResult.data||[]);
  chooseTaskDate();
  render();
  status(eventResult.error?"☁ Задачи синхронизированы":"☁ Синхронизировано");
  if(eventResult.error)console.warn("Отдельный календарь недоступен. Проверь planner_calendar_events в Supabase.",eventResult.error);
  if(channel)db.removeChannel(channel);
  channel=db.channel("planner-"+user.id)
    .on("postgres_changes",{event:"*",schema:"public",table:"planner_tasks",filter:`user_id=eq.${user.id}`},refreshTasks)
    .on("postgres_changes",{event:"*",schema:"public",table:"planner_sessions",filter:`user_id=eq.${user.id}`},refreshSessions)
    .on("postgres_changes",{event:"*",schema:"public",table:"planner_calendar_events",filter:`user_id=eq.${user.id}`},refreshEvents)
    .subscribe();
}
async function refreshTasks(){let {data,error}=await db.from("planner_tasks").select("*").order("date").order("time");if(!error){tasks=data||[];chooseTaskDate();render();status("☁ Синхронизировано")}}
async function refreshSessions(){let {data,error}=await db.from("planner_sessions").select("*");if(!error){sessions=data||[];renderStats()}}
async function save(table,payload,id){status("Сохранение…");let q=id?db.from(table).update(payload).eq("id",id).eq("user_id",user.id):db.from(table).insert({...payload,user_id:user.id});let {error}=await q;if(error){status("Ошибка");toast(error.message);return false}status("☁ Синхронизировано");return true}
async function del(table,id){let {error}=await db.from(table).delete().eq("id",id).eq("user_id",user.id);if(error){toast(error.message);return false}return true}
async function refreshEvents(){let {data,error}=await db.from("planner_calendar_events").select("*").order("date").order("time");if(error){console.error("Calendar refresh failed:",error);status("Ошибка календаря");toast("Не удалось обновить календарь: "+error.message);return false}events=data||[];renderCalendar();status("☁ Синхронизировано");return true}
function page(n){document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.page===n));document.querySelectorAll(".page").forEach(p=>p.hidden=p.id!==n);if(n==="calendar")renderCalendar();if(n==="stats")renderStats()}
function fillSubjects(){}
let expandedTaskId=null;
let taskSearchQuery="";
function taskHTML(t){
 const subs=Array.isArray(t.subtasks)?t.subtasks:[];
 const expanded=String(expandedTaskId)===String(t.id), id=esc(t.id);
 const dateLabel=t.date?new Date(t.date+"T12:00:00").toLocaleDateString("ru-RU",{day:"numeric",month:"short",year:"numeric"}):"";
 const icons={delete:'<path d="M3 6h18M8 6V3h8v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>',edit:'<path d="M12 5H5v14h14v-7M10 14l2-5 8-7 3 3-8 8z"/>',complete:'<rect x="3" y="3" width="18" height="18" rx="3"/><path d="m7 12 3 3 7-7"/>'};
 const action=(act,label)=>'<button type="button" data-act="'+act+'" data-id="'+id+'"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icons[act]+'</svg>'+label+'</button>';
 const title='<button type="button" class="task-title-button" data-act="expand" data-id="'+id+'" aria-expanded="'+expanded+'">'+esc(t.title)+'</button>';
 const summary='<div class="task-summary">'+(dateLabel?'<span>'+dateLabel+'</span>':'')+(subs.length?'<span>'+subs.filter(x=>x.done).length+'/'+subs.length+'</span>':'')+'</div>';
 if(!expanded)return '<div class="task"><input type="checkbox" data-act="toggle" data-id="'+id+'" aria-label="Завершить задачу"><div class="taskbody">'+title+summary+'</div></div>';
 return '<div class="task expanded"><div class="taskbody">'+title+summary+
 '<div class="task-expanded-panel"><button type="button" class="inline-detail" data-act="note" data-id="'+id+'"><span aria-hidden="true">▤</span><span>'+ (t.note?esc(t.note):'Добавить описание')+'</span></button>'+
 subs.map((sub,i)=>'<label class="task-subtask '+(sub.done?'done':'')+'"><input type="checkbox" data-act="subtask" data-id="'+id+'" data-index="'+i+'" '+(sub.done?'checked':'')+'><span>'+esc(sub.title)+'</span></label>').join('')+
 '<button type="button" class="inline-detail" data-act="addsub" data-id="'+id+'"><span aria-hidden="true">○</span><span>Добавить подзадачу</span></button>'+
 '<div class="task-detail-actions">'+action('delete','Удалить')+action('edit','Изменить')+action('complete','Выполнено')+'</div></div></div></div>';
}
function renderMiniCalendar(){
  const y=miniMonth.getFullYear(),m=miniMonth.getMonth(),offset=(new Date(y,m,1).getDay()+6)%7,total=new Date(y,m+1,0).getDate();
  $("miniMonth").textContent=miniMonth.toLocaleDateString("ru-RU",{month:"long",year:"numeric"});
  let out="";
  for(let i=0;i<offset;i++)out+='<span class="mini-empty"></span>';
  for(let d=1;d<=total;d++){
    const key=y+"-"+String(m+1).padStart(2,"0")+"-"+String(d).padStart(2,"0");
    const hasTasks=tasks.some(t=>t.date===key&&!t.done);
    out+='<button type="button" class="mini-day '+(key===selected?"selected":"")+(key===today()?" today":"")+(hasTasks?" has-tasks":"")+'" data-mini-date="'+key+'">'+d+'</button>';
  }
  $("miniDays").innerHTML=out;
}
function renderTasks(){let all=tasks.filter(t=>!t.done&&t.title.toLocaleLowerCase("ru").includes(taskSearchQuery)).sort((a,b)=>(a.date||"").localeCompare(b.date||""));const list=$("taskList");list.replaceChildren();if(!all.length){list.innerHTML='<p class="muted" style="text-align:center;padding:20px">Задач пока нет</p>';return}all.forEach(t=>list.insertAdjacentHTML("beforeend",taskHTML(t)))}
function openForm(t){editing=t?.id||null;$("formTitle").textContent=t?"Изменить задачу":"Новая задача";$("title").value=t?.title||"";$("date").value=t?.date||selected;$("note").value=t?.note||"";renderSubtaskInputs(Array.isArray(t?.subtasks)?t.subtasks:[]);$("taskForm").hidden=false;$("title").focus()}
function subtaskInputHTML(v=""){return '<div class="subtask-input-row"><input type="text" maxlength="120" placeholder="Название подзадачи" value="'+esc(v)+'"><button type="button" class="remove-subtask">×</button></div>'}
function renderSubtaskInputs(a=[]){$("subtaskInputs").innerHTML=a.map(s=>subtaskInputHTML(s.title)).join("")}
function addSubtaskInput(){$("subtaskInputs").insertAdjacentHTML("beforeend",subtaskInputHTML());$("subtaskInputs").lastElementChild.querySelector("input").focus()}
async function taskSubmit(e){e.preventDefault();let old=editing?tasks.find(t=>t.id===editing):null;let prev=Array.isArray(old?.subtasks)?old.subtasks:[];let subtasks=[...$("subtaskInputs").querySelectorAll(".subtask-input-row")].map((r,i)=>({title:r.querySelector("input").value.trim(),done:!!prev[i]?.done})).filter(s=>s.title);let p={title:$("title").value.trim(),date:$("date").value,note:$("note").value.trim(),subtasks,done:false};if(!p.title||!p.date)return;if(await save("planner_tasks",p,editing)){$("taskForm").hidden=true;editing=null;await refreshTasks();toast("Задача сохранена 💜");if(p.reminder)remind(p)}}
function remind(t){if(!("Notification"in window))return;Notification.requestPermission().then(p=>{let ms=new Date(t.date+"T"+t.time).getTime()-Date.now();if(p==="granted"&&t.time&&t.date===today()&&ms>0&&ms<86400000)setTimeout(()=>new Notification("Напоминание: "+t.title),ms);else if(p!=="granted")toast("Разреши уведомления в браузере.")})}
async function taskAction(e){
  const b=e.target.closest("[data-act]");
  if(!b)return;
  const action=b.dataset.act;
  // Buttons react to clicks; checkboxes react only to changes.
  if((action==="edit"||action==="delete"||action==="expand"||action==="complete")&&e.type!=="click")return;
  if((action==="toggle"||action==="subtask")&&e.type!=="change")return;
  if(b.disabled)return;
  const t=tasks.find(x=>x.id===b.dataset.id);
  if(!t)return;
  if(action==="expand"){expandedTaskId=String(expandedTaskId)===String(t.id)?null:t.id;renderTasks();return}
  if(action==="note"&&e.type==="click"){openForm(t);$("note").focus();return}
  if(action==="addsub"&&e.type==="click"){openForm(t);addSubtaskInput();return}
  if(action==="edit"){openForm(t);return}
  if(action==="complete"){b.disabled=true;if(await save("planner_tasks",{done:true},t.id)){expandedTaskId=null;await refreshTasks()}else b.disabled=false;return}
  if(action==="delete"){
    if(confirm("Удалить задачу?")&&await del("planner_tasks",t.id))await refreshTasks();
    return;
  }
  b.disabled=true;
  try{
    if(action==="toggle"){
      if(await save("planner_tasks",{done:b.checked},t.id))await refreshTasks();
      else b.checked=!b.checked;
    }else if(action==="subtask"){
      const a=Array.isArray(t.subtasks)?[...t.subtasks]:[];
      const i=Number(b.dataset.index);
      if(!a[i])return;
      a[i]={...a[i],done:b.checked};
      if(await save("planner_tasks",{subtasks:a},t.id))await refreshTasks();
      else b.checked=!b.checked;
    }
  }finally{b.disabled=false}
}
function eventHTML(t){return '<div class="task"><div class="taskbody"><div class="taskname">'+esc(t.title)+'</div><div class="meta">'+(t.time?"◷ "+esc(t.time):"")+'</div>'+(t.note?'<p class="muted">'+esc(t.note)+'</p>':"")+'</div><div class="taskactions"><button type="button" data-event-act="edit" data-id="'+t.id+'">✎</button><button type="button" data-event-act="delete" data-id="'+t.id+'">×</button></div></div>'}
function openEventForm(t){eventEditing=t?.id||null;$("calendarForm").querySelector("h3").textContent=t?"Изменить событие":"Новое событие";$("eventTitle").value=t?.title||"";$("eventDate").value=t?.date||calendarSelected;$("eventTime").value=t?.time||"";$("eventNote").value=t?.note||"";$("calendarForm").hidden=false;$("eventTitle").focus()}
async function eventSubmit(e){e.preventDefault();let p={title:$("eventTitle").value.trim(),date:$("eventDate").value,time:$("eventTime").value||null,note:$("eventNote").value.trim()};if(!p.title||!p.date)return;if(await save("planner_calendar_events",p,eventEditing)){$("calendarForm").hidden=true;calendarSelected=p.date;eventEditing=null;await refreshEvents();toast("Событие сохранено")}}
async function eventAction(e){const b=e.target.closest("[data-event-act]");if(!b)return;e.preventDefault();e.stopPropagation();if(b.dataset.busy==="1")return;b.dataset.busy="1";try{const id=b.dataset.id;let t=events.find(x=>String(x.id)===String(id));if(!t){const result=await db.from("planner_calendar_events").select("*").eq("id",id).eq("user_id",user.id).maybeSingle();if(result.error)throw result.error;t=result.data}if(!t)throw new Error("Событие не найдено");if(b.dataset.eventAct==="edit"){openEventForm(t);return}if(b.dataset.eventAct==="delete"){if(!confirm("Удалить событие?"))return;const ok=await del("planner_calendar_events",t.id);if(!ok)return;await refreshEvents();toast("Событие удалено")}}catch(error){console.error("Calendar event action failed:",error);toast("Не удалось выполнить действие: "+(error.message||String(error)))}finally{b.dataset.busy="0"}}
function renderCalendar(){let y=month.getFullYear(),m=month.getMonth(),off=(new Date(y,m,1).getDay()+6)%7,days=new Date(y,m+1,0).getDate();$("month").textContent=month.toLocaleDateString("ru-RU",{month:"long",year:"numeric"});let h="<span></span>".repeat(off);for(let d=1;d<=days;d++){let s=String(y)+"-"+String(m+1).padStart(2,"0")+"-"+String(d).padStart(2,"0"),has=events.some(t=>t.date===s);h+='<button class="day '+(s===calendarSelected?"selected":"")+(s===today()?" today":"")+'" data-date="'+s+'">'+d+(has?'<i class="dot"></i>':'<i style="height:5px"></i>')+'</button>'}$("days").innerHTML=h;let list=events.filter(t=>t.date===calendarSelected);$("dayTitle").textContent="События на "+nice(calendarSelected);$("dayTasks").innerHTML=list.length?list.map(eventHTML).join(""):'<p class="muted">На этот день событий нет.</p>'}
function renderSubjects(){$("subjectList").innerHTML=subjects.length?subjects.map(s=>`<div class="subject"><div>📚 <b>${esc(s.name)}</b><p class="muted">${tasks.filter(t=>t.subject===s.name).length} задач</p></div><button class="link" data-sub="${s.id}">Удалить</button></div>`).join():'<p class="muted">Добавь первый предмет.</p>'}
function renderStats(){let done=tasks.filter(t=>t.done).length,mins=sessions.reduce((a,s)=>a+s.minutes,0);$("doneStat").textContent=done;$("totalStat").textContent=tasks.length;$("minutesStat").textContent=mins;let ds=Array.from({length:7},(_,i)=>shift(today(),i-6)),vs=ds.map(d=>sessions.filter(s=>s.study_date===d).reduce((a,s)=>a+s.minutes,0)),max=Math.max(30,...vs);$("weekly").innerHTML=ds.map((d,i)=>`<div class="col">${vs[i]||""}<div class="bar" style="height:${Math.max(vs[i]?5:2,vs[i]/max*85)}px"></div>${new Date(d+"T12:00:00").toLocaleDateString("ru-RU",{weekday:"short"})}</div>`).join("")}
function render(){renderTasks();renderCalendar();renderStats()}
function updateClock(){$("clock").textContent=String(Math.floor(remaining/60)).padStart(2,"0")+":"+String(remaining%60).padStart(2,"0");$("clockLabel").textContent=mode==="work"?"Время учиться":mode==="short"?"Короткий перерыв":"Длинный отдых";$("start").textContent=running?"Ⅱ Пауза":"▶ "+(remaining<(mode==="work"?work*60:mode==="short"?rest*60:900)?"Продолжить":"Начать")}
function stop(){running=false;clearInterval(interval);interval=null;updateClock()}
async function finish(){stop();if(mode==="work"){let {error}=await db.from("planner_sessions").insert({user_id:user.id,minutes:work,study_date:today(),task_id:$("timerTask").value||null});if(error)toast("Не удалось сохранить сессию");else{await refreshSessions();toast("Отлично! Учебная сессия завершена 🌸");if("Notification"in window&&Notification.permission==="granted")new Notification("Время учёбы завершено! Пора отдохнуть.")}}else toast("Перерыв завершён!");mode=mode==="work"?"short":"work";document.querySelectorAll("[data-mode]").forEach(b=>b.classList.toggle("active",b.dataset.mode===mode));remaining=(mode==="work"?work:rest)*60;updateClock()}
function bind(){
  document.querySelectorAll("[data-page]").forEach(b=>b.onclick=()=>page(b.dataset.page));
  document.querySelectorAll("[data-theme]").forEach(b=>b.onclick=()=>{setTheme(b.dataset.theme);document.querySelector(".theme-menu").classList.remove("open")});
  $("add").addEventListener("click",e=>{e.preventDefault();e.stopPropagation();document.querySelector(".theme-menu")?.classList.remove("open");const panel=$("taskMiniCalendar");panel.hidden=!panel.hidden;if(!panel.hidden){miniMonth=new Date(selected+"T12:00:00");renderMiniCalendar()}});
  if($("addTask"))$("addTask").onclick=()=>openForm();
  if($("floatingAddTask"))$("floatingAddTask").onclick=()=>{openForm();$("taskForm").scrollIntoView({behavior:"smooth",block:"start"})};
  const search=$("taskSearch");if(search)search.addEventListener("input",()=>{taskSearchQuery=search.value.trim().toLocaleLowerCase("ru");renderTasks()});
  const searchToggle=$("taskSearchToggle");if(searchToggle)searchToggle.onclick=()=>{const field=$("taskSearch");field.hidden=!field.hidden;if(!field.hidden)field.focus();else{field.value="";taskSearchQuery="";renderTasks()}};
  const moon=document.querySelector(".moon-button");moon.onclick=e=>{e.stopPropagation();$("taskMiniCalendar").hidden=true;document.querySelector(".theme-menu").classList.toggle("open")};
  $("miniPrev").onclick=()=>{miniMonth.setMonth(miniMonth.getMonth()-1);renderMiniCalendar()};
  $("miniNext").onclick=()=>{miniMonth.setMonth(miniMonth.getMonth()+1);renderMiniCalendar()};
  $("miniDays").onclick=e=>{const b=e.target.closest("[data-mini-date]");if(!b)return;selected=b.dataset.miniDate;$("taskMiniCalendar").hidden=true;renderTasks()};
  document.addEventListener("click",e=>{if(!e.target.closest(".theme-menu"))document.querySelector(".theme-menu")?.classList.remove("open");if(!$("taskMiniCalendar").hidden&&!e.target.closest("#taskMiniCalendar")&&!e.target.closest("#add"))$("taskMiniCalendar").hidden=true});
  $("calAdd").onclick=()=>openEventForm();
  $("calendarForm").onsubmit=eventSubmit;
  $("eventCancel").onclick=()=>{$("calendarForm").hidden=true;eventEditing=null};
   $("dayTasks").addEventListener("click",eventAction);
  $("cancel").onclick=()=>{$("taskForm").hidden=true;editing=null};
  $("taskForm").onsubmit=taskSubmit;
  $("addSubtask").onclick=addSubtaskInput;
  $("subtaskInputs").onclick=e=>{let b=e.target.closest(".remove-subtask");if(b)b.closest(".subtask-input-row").remove()};
  $("taskList").onclick=taskAction;$("taskList").onchange=taskAction;

  $("prev").onclick=()=>{month.setMonth(month.getMonth()-1);renderCalendar()};
  $("next").onclick=()=>{month.setMonth(month.getMonth()+1);renderCalendar()};
  $("days").onclick=e=>{let b=e.target.closest("[data-date]");if(b){calendarSelected=b.dataset.date;renderCalendar()}};
}
function setTheme(name){
  document.documentElement.dataset.theme=name;
  document.querySelectorAll("[data-theme]").forEach(b=>b.classList.toggle("active",b.dataset.theme===name));
  try{localStorage.setItem("planner-theme",name)}catch(e){}
}
function initTheme(){let saved="lavender";try{saved=localStorage.getItem("planner-theme")||"lavender"}catch(e){}setTheme(saved)}
initTheme();
auth();
