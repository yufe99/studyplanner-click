// StudyPlanner.click — browser-local study plan generator (custom period, per-day hours, editable sessions)
var uid = 1;
function esc(s){return String(s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function fmt(d){return d.toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'});}
function iso(d){var x=new Date(d);x.setMinutes(x.getMinutes()-x.getTimezoneOffset());return x.toISOString().slice(0,10);}
function parseDate(s){return new Date(s+'T00:00:00');}

function addSubject(name, weight, conf) {
  var box = document.getElementById('subjects'); if(!box) return;
  var div = document.createElement('div'); div.className = 'subj';
  div.innerHTML =
    '<input class="s-name" placeholder="Subject (e.g. Biology)" value="' + esc(name||'') + '">' +
    '<select class="s-weight" title="How heavy is it?"><option value="1">Light</option><option value="2">Normal</option><option value="3">Heavy</option></select>' +
    '<select class="s-conf" title="How confident are you?"><option value="5">Confident</option><option value="3">Okay</option><option value="1">Shaky</option></select>' +
    '<label class="s-sharewrap">Share <span class="s-shareval">auto</span>' +
      '<input type="range" class="s-share" min="0" max="100" step="1" value="0">' +
      '<span class="s-lockwrap"><input type="checkbox" class="s-lock"> lock</span></label>' +
    '<input type="number" class="s-target" min="0" step="1" placeholder="Target hrs (opt.)" title="Optional: total hours you want for this subject">' +
    '<button type="button" class="del" onclick="this.parentNode.remove();refreshShares()">Remove</button>';
  if (weight) div.querySelector('.s-weight').value = weight;
  if (conf) div.querySelector('.s-conf').value = conf;
  div.querySelector('.s-share').addEventListener('input', function(){
    div.querySelector('.s-lock').checked = true; refreshShares();
  });
  div.querySelector('.s-lock').addEventListener('change', refreshShares);
  div.querySelectorAll('.s-weight,.s-conf,.s-name').forEach(function(el){el.addEventListener('change',refreshShares);});
  box.appendChild(div); refreshShares();
}
function readSubjects(){
  var out=[];
  document.querySelectorAll('.subj').forEach(function(el){
    var n=el.querySelector('.s-name').value.trim(); if(!n) return;
    var locked=el.querySelector('.s-lock').checked;
    out.push({name:n, weight:+el.querySelector('.s-weight').value, conf:+el.querySelector('.s-conf').value,
      share: locked ? +el.querySelector('.s-share').value : null, locked:locked,
      targetHours: parseFloat(el.querySelector('.s-target').value)||0});
  });
  return out;
}
// Resolve shares: locked/manual first, remainder split by weight*(6-conf). Returns % per subject.
function resolveShares(subjects){
  var lockedSum=0, autoW=0;
  subjects.forEach(function(s){ if(s.share!==null&&s.share!==undefined) lockedSum+=s.share; else autoW+=s.weight*(6-s.conf); });
  var remain=Math.max(0,100-lockedSum);
  return subjects.map(function(s){
    if(s.share!==null&&s.share!==undefined) return s.share;
    return autoW? remain*(s.weight*(6-s.conf))/autoW : 0;
  });
}
function refreshShares(){
  var subs=readSubjects(); if(!subs.length) return;
  var shares=resolveShares(subs), i=0;
  document.querySelectorAll('.subj').forEach(function(el){
    if(!el.querySelector('.s-name').value.trim()) return;
    var pct=Math.round(shares[i++]);
    el.querySelector('.s-shareval').textContent=pct+'%'+(el.querySelector('.s-lock').checked?' (locked)':' (auto)');
    if(!el.querySelector('.s-lock').checked) el.querySelector('.s-share').value=pct;
  });
}

// opts: {start, end, examMode, weekdayMinutes:{0..6}, exceptions:{iso:minutes}, sessionMinutes, preservedDone:[blocks with date]}
function buildPlanV2(subjects, opts){
  var shares=resolveShares(subjects);
  var dates=[], cur=new Date(opts.start); cur.setHours(0,0,0,0);
  var end=new Date(opts.end); end.setHours(0,0,0,0);
  var last = opts.examMode ? new Date(end.getTime()-86400000) : end;
  while(cur<=last){
    var key=iso(cur);
    var mins = (opts.exceptions && key in opts.exceptions) ? opts.exceptions[key] : (opts.weekdayMinutes[cur.getDay()]||0);
    dates.push({date:key,label:fmt(cur),capacity:Math.max(0,Math.round(mins)),blocks:[]});
    cur.setDate(cur.getDate()+1);
  }
  var totalAvail=dates.reduce(function(a,d){return a+d.capacity;},0);
  var demand=subjects.reduce(function(a,s){return a+(s.targetHours||0)*60;},0);
  var overload=null;
  if(demand>totalAvail && demand>0){
    overload={demandMinutes:demand, availableMinutes:totalAvail, deficitMinutes:demand-totalAvail};
  }
  // subject minute budgets: target if given (capped by share of available when overloaded), else share of available
  var budgets=subjects.map(function(s,i){
    if(s.targetHours>0) return Math.min(s.targetHours*60, totalAvail*shares[i]/100 || s.targetHours*60);
    return totalAvail*shares[i]/100;
  });
  // preserved done blocks consume budget + day capacity
  var doneByDate={};
  (opts.preservedDone||[]).forEach(function(b){
    var idx=subjects.findIndex(function(s){return s.name===b.subject;});
    if(idx>=0) budgets[idx]=Math.max(0,budgets[idx]-b.minutes);
    (doneByDate[b.date]=doneByDate[b.date]||[]).push(b);
  });
  var remaining=budgets.slice(), firstSeen={};
  dates.forEach(function(day,di){
    var cap=day.capacity;
    (doneByDate[day.date]||[]).forEach(function(b){ day.blocks.push(b); cap-=b.minutes; });
    var guard=0;
    while(cap>=15 && guard++<40){
      // pick subject with largest remaining budget share still unplaced
      var best=-1,bestVal=0;
      remaining.forEach(function(r,i){ if(r>bestVal){bestVal=r;best=i;} });
      if(best<0 || bestVal<15) break;
      var size=Math.min(opts.sessionMinutes||45, cap, Math.round(bestVal/5)*5);
      if(size<15) break;
      // avoid leaving a tiny tail on the day if a slightly bigger session fits budget
      var s=subjects[best], review=false;
      if(firstSeen[s.name]!==undefined){ var gap=di-firstSeen[s.name]; if(gap===1||gap===3||gap===7||gap%7===0&&gap>0) review=true; }
      else firstSeen[s.name]=di;
      var daysToEnd=dates.length-1-di;
      day.blocks.push({id:uid++,subject:s.name,minutes:size,review:review,final:!!opts.examMode&&daysToEnd<=1,done:false});
      remaining[best]-=size; cap-=size;
    }
  });
  return {days:dates.filter(function(d){return d.blocks.length;}), overload:overload,
    totalAvailableMinutes:totalAvail, shares:shares};
}
// Back-compat wrapper (old signature)
function buildPlan(subjects,start,exam,minutesPerDay,restDays){
  var wd={}; for(var i=0;i<7;i++) wd[i]=restDays.indexOf(i)>=0?0:minutesPerDay;
  return buildPlanV2(subjects,{start:start,end:exam,examMode:true,weekdayMinutes:wd,exceptions:{},sessionMinutes:45}).days;
}

var lastPlan=[], lastSubjects=[];
function collectOpts(){
  var period=document.getElementById('period').value;
  var startVal=document.getElementById('start').value;
  var start=startVal?parseDate(startVal):new Date(); start.setHours(0,0,0,0);
  var examVal=document.getElementById('exam').value;
  var end, examMode=false;
  if(period==='exam'){ if(!examVal) return null; end=parseDate(examVal); examMode=true; }
  else if(period==='custom'){ var ev=document.getElementById('end').value; if(!ev) return null; end=parseDate(ev); }
  else { end=new Date(start.getTime()+(+period-1)*86400000); }
  var wd={};
  document.querySelectorAll('.wd').forEach(function(el){ wd[+el.dataset.dow]=Math.round((parseFloat(el.value)||0)*60); });
  var exc={};
  document.querySelectorAll('.exc-row').forEach(function(el){
    var d=el.querySelector('.exc-date').value, h=parseFloat(el.querySelector('.exc-hours').value);
    if(d && !isNaN(h)) exc[d]=Math.round(h*60);
  });
  return {start:start,end:end,examMode:examMode,weekdayMinutes:wd,exceptions:exc,
    sessionMinutes:+document.getElementById('session').value};
}
function addException(){
  var box=document.getElementById('exceptions');
  var div=document.createElement('div'); div.className='exc-row row';
  div.innerHTML='<label>Exception date<input type="date" class="exc-date"></label>'+
    '<label>Hours that day (0 = rest)<input type="number" class="exc-hours" min="0" max="16" step="0.5" value="0"></label>'+
    '<button type="button" class="del" onclick="this.parentNode.remove()">Remove</button>';
  box.appendChild(div);
}
function generate(){
  var subjects=readSubjects(), out=document.getElementById('result');
  var opts=collectOpts();
  if(!subjects.length){ out.innerHTML='<p class="note">Add at least one subject.</p>'; return; }
  if(!opts){ out.innerHTML='<p class="note">Pick your exam date (or a custom end date).</p>'; return; }
  if(opts.end<=opts.start){ out.innerHTML='<p class="note">End date must be after the start date.</p>'; return; }
  // preserve checked-off sessions across regeneration
  var preserved=[];
  lastPlan.forEach(function(d){ d.blocks.forEach(function(b){ if(b.done) preserved.push(Object.assign({},b,{date:d.date})); }); });
  opts.preservedDone=preserved;
  var res=buildPlanV2(subjects,opts);
  lastPlan=res.days; lastSubjects=subjects;
  if(!lastPlan.length){ out.innerHTML='<p class="note">No study time in this period — check your per-day hours.</p>'; return; }
  renderPlan(res);
  document.getElementById('exports').style.display='flex';
}
function renderPlan(res){
  var out=document.getElementById('result');
  var totalMin=lastPlan.reduce(function(a,d){return a+d.blocks.reduce(function(x,b){return x+b.minutes;},0);},0);
  var doneMin=lastPlan.reduce(function(a,d){return a+d.blocks.reduce(function(x,b){return x+(b.done?b.minutes:0);},0);},0);
  var html='<div class="sharecard"><h2>Your study plan is ready</h2>'+
    '<div class="stats"><div><strong>'+lastPlan.length+'</strong><span>study days</span></div>'+
    '<div><strong>'+(totalMin/60).toFixed(1)+' h</strong><span>planned</span></div>'+
    '<div><strong>'+lastSubjects.length+'</strong><span>subjects</span></div>'+
    (doneMin?'<div><strong>'+Math.round(doneMin/totalMin*100)+'%</strong><span>done</span></div>':'')+'</div>'+
    '<p>Free forever, no sign-in — share the link and your study buddy sees the same plan.</p>'+
    '<button type="button" onclick="sharePlan()">Share plan</button></div>'+
    '<p>'+lastPlan.length+' study days · '+(totalMin/60).toFixed(1)+' hours planned'+
    (doneMin?' · '+(doneMin/60).toFixed(1)+' h done ('+Math.round(doneMin/totalMin*100)+'%)':'')+
    '. Drag sessions between days, tick them off, delete or add blocks — regenerating keeps your check-offs.</p>';
  if(res && res.overload){
    var o=res.overload;
    html+='<p class="note warn"><strong>Overload warning:</strong> your target hours add up to '+(o.demandMinutes/60).toFixed(1)+
      ' h, but this period only has '+(o.availableMinutes/60).toFixed(1)+' h available — short by '+(o.deficitMinutes/60).toFixed(1)+
      ' h. Add hours per day, extend the period, or trim a subject target; the plan below fits what actually fits.</p>';
  }
  lastPlan.forEach(function(d,di){
    html+='<div class="day" data-day="'+di+'"><h3>'+esc(d.label)+'</h3><ul class="blocks">';
    d.blocks.forEach(function(b,bi){
      html+='<li class="block'+(b.done?' done':'')+'" draggable="true" data-day="'+di+'" data-block="'+bi+'">'+
        '<label><input type="checkbox" class="donebox" data-day="'+di+'" data-block="'+bi+'"'+(b.done?' checked':'')+'> '+
        esc(b.subject)+' — '+b.minutes+' min</label>'+
        (b.review?' <span class="rev">(spaced review)</span>':'')+(b.final?' <span class="rev">(final review)</span>':'')+
        ' <button type="button" class="mini delblock" data-day="'+di+'" data-block="'+bi+'" title="Delete session">×</button></li>';
    });
    html+='</ul><button type="button" class="mini addblock" data-day="'+di+'">+ Add session</button></div>';
  });
  out.innerHTML=html;
  wirePlanEvents();
}
function wirePlanEvents(){
  document.querySelectorAll('.donebox').forEach(function(cb){
    cb.addEventListener('change',function(){
      lastPlan[+cb.dataset.day].blocks[+cb.dataset.block].done=cb.checked; renderPlan(null);
    });
  });
  document.querySelectorAll('.delblock').forEach(function(btn){
    btn.addEventListener('click',function(){
      lastPlan[+btn.dataset.day].blocks.splice(+btn.dataset.block,1);
      lastPlan=lastPlan.filter(function(d){return d.blocks.length;}); renderPlan(null);
    });
  });
  document.querySelectorAll('.addblock').forEach(function(btn){
    btn.addEventListener('click',function(){
      var names=lastSubjects.map(function(s){return s.name;});
      var name=prompt('Subject for the new session:\n'+names.join(', '), names[0]||'Study');
      if(!name) return;
      var mins=parseInt(prompt('Minutes:', document.getElementById('session').value),10);
      if(!mins||mins<5) return;
      lastPlan[+btn.dataset.day].blocks.push({id:uid++,subject:name,minutes:mins,review:false,final:false,done:false});
      renderPlan(null);
    });
  });
  var dragFrom=null;
  document.querySelectorAll('.block').forEach(function(li){
    li.addEventListener('dragstart',function(){ dragFrom={day:+li.dataset.day,block:+li.dataset.block}; });
  });
  document.querySelectorAll('.day').forEach(function(dayEl){
    dayEl.addEventListener('dragover',function(e){ e.preventDefault(); dayEl.classList.add('dragover'); });
    dayEl.addEventListener('dragleave',function(){ dayEl.classList.remove('dragover'); });
    dayEl.addEventListener('drop',function(e){
      e.preventDefault(); dayEl.classList.remove('dragover');
      if(!dragFrom) return;
      var target=+dayEl.dataset.day;
      if(target!==dragFrom.day){
        var moved=lastPlan[dragFrom.day].blocks.splice(dragFrom.block,1)[0];
        lastPlan[target].blocks.push(moved);
        lastPlan=lastPlan.filter(function(d){return d.blocks.length;});
      }
      dragFrom=null; renderPlan(null);
    });
  });
}
function planText(){
  return lastPlan.map(function(d){return d.label+'\n'+d.blocks.map(function(b){
    return '  - '+(b.done?'[x] ':'')+b.subject+' '+b.minutes+' min'+(b.review?' (review)':'');}).join('\n');}).join('\n');
}
function copyPlan(){ navigator.clipboard.writeText(planText()); alert('Plan copied.'); }
function downloadICS(){
  var lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//studyplanner.click//EN'];
  lastPlan.forEach(function(d,i){
    var mins=d.blocks.reduce(function(a,b){return a+b.minutes;},0);
    var start=d.date.replace(/-/g,'')+'T160000';
    var endH=16+Math.floor(mins/60), endM=mins%60;
    var end=d.date.replace(/-/g,'')+'T'+String(endH).padStart(2,'0')+String(endM).padStart(2,'0')+'00';
    lines.push('BEGIN:VEVENT','UID:plan-'+i+'@studyplanner.click','DTSTART:'+start,'DTEND:'+end,
      'SUMMARY:Study: '+d.blocks.map(function(b){return b.subject;}).join(', '),'END:VEVENT');
  });
  lines.push('END:VCALENDAR');
  var a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([lines.join('\r\n')],{type:'text/calendar'}));
  a.download='study-plan.ics'; a.click();
}
if(typeof document!=='undefined') document.addEventListener('DOMContentLoaded',function(){
  if(document.getElementById('subjects') && !document.querySelector('.subj')){
    addSubject('Biology',3,1); addSubject('Math',2,3); addSubject('History',1,5);
  }
  var today=new Date();
  var st=document.getElementById('start'); if(st&&!st.value) st.value=iso(today);
  var ex=document.getElementById('exam');
  if(ex&&!ex.value){ var d=new Date(); d.setDate(d.getDate()+21); ex.value=iso(d); }
  var en=document.getElementById('end');
  if(en&&!en.value){ var d2=new Date(); d2.setDate(d2.getDate()+30); en.value=iso(d2); }
  refreshShares();
});
if(typeof module!=='undefined') module.exports={buildPlan:buildPlan,buildPlanV2:buildPlanV2,resolveShares:resolveShares};

// ---- Free-forever features: presets, saved plans, share links, behind-schedule re-plan ----
var PRESETS={
  sat:{label:'SAT',subjects:[['SAT Math',3,1],['Reading & Writing',3,3],['Vocabulary',1,3]]},
  ap:{label:'AP exams',subjects:[['AP Calculus',3,1],['AP Biology',3,3],['AP English Lang',2,3],['AP US History',2,1]]},
  gcse:{label:'GCSE',subjects:[['Maths',3,1],['English Language',2,3],['Biology',2,3],['Chemistry',2,1],['History',1,3]]},
  finals:{label:'Finals week',subjects:[['Hardest final',3,1],['Second final',3,3],['Third final',2,3],['Lightest final',1,5]]}
};
function applyPreset(key){
  var p=PRESETS[key]; if(!p) return;
  document.getElementById('subjects').innerHTML='';
  p.subjects.forEach(function(s){ addSubject(s[0],s[1],s[2]); });
  refreshShares();
}
function collectState(){
  var wd={}; document.querySelectorAll('.wd').forEach(function(el){ wd[el.dataset.dow]=el.value; });
  var exc=[]; document.querySelectorAll('.exc-row').forEach(function(el){
    exc.push({d:el.querySelector('.exc-date').value,h:el.querySelector('.exc-hours').value}); });
  return {subjects:readSubjects(),period:document.getElementById('period').value,
    start:document.getElementById('start').value,exam:document.getElementById('exam').value,
    end:document.getElementById('end').value,session:document.getElementById('session').value,
    weekday:wd,exceptions:exc,plan:lastPlan};
}
function applyState(st){
  if(!st) return;
  document.getElementById('subjects').innerHTML='';
  (st.subjects||[]).forEach(function(s){
    addSubject(s.name,s.weight,s.conf);
    var el=document.querySelectorAll('.subj'); el=el[el.length-1];
    if(s.locked){ el.querySelector('.s-lock').checked=true; el.querySelector('.s-share').value=s.share||0; }
    if(s.targetHours) el.querySelector('.s-target').value=s.targetHours;
  });
  ['period','start','exam','end','session'].forEach(function(id){ if(st[id]) document.getElementById(id).value=st[id]; });
  if(st.weekday) document.querySelectorAll('.wd').forEach(function(el){ if(st.weekday[el.dataset.dow]!==undefined) el.value=st.weekday[el.dataset.dow]; });
  document.getElementById('exceptions').innerHTML='';
  (st.exceptions||[]).forEach(function(e){ if(!e.d) return; addException();
    var rows=document.querySelectorAll('.exc-row'), r=rows[rows.length-1];
    r.querySelector('.exc-date').value=e.d; r.querySelector('.exc-hours').value=e.h; });
  refreshShares();
  if(st.plan&&st.plan.length){ lastPlan=st.plan; lastSubjects=st.subjects||[];
    renderPlan(null); document.getElementById('exports').style.display='flex'; }
}
var LS_KEY='sp_saved_plans_v1';
function loadSaved(){ try{ return JSON.parse(localStorage.getItem(LS_KEY)||'{}'); }catch(e){ return {}; } }
function refreshSavedList(){
  var sel=document.getElementById('savedPlans'); if(!sel) return;
  var all=loadSaved(), names=Object.keys(all);
  sel.innerHTML='<option value="">Saved plans ('+names.length+')</option>'+
    names.map(function(n){ return '<option value="'+esc(n)+'">'+esc(n)+'</option>'; }).join('');
}
function savePlan(){
  var name=prompt('Name this plan:','My plan'); if(!name) return;
  var all=loadSaved(); all[name]=collectState();
  try{ localStorage.setItem(LS_KEY,JSON.stringify(all)); }catch(e){ alert('Browser storage is full.'); return; }
  refreshSavedList(); alert('Saved "'+name+'" in this browser.');
}
function openSaved(){
  var sel=document.getElementById('savedPlans'); if(!sel||!sel.value) return;
  applyState(loadSaved()[sel.value]);
}
function deleteSaved(){
  var sel=document.getElementById('savedPlans'); if(!sel||!sel.value) return;
  var all=loadSaved(); delete all[sel.value];
  localStorage.setItem(LS_KEY,JSON.stringify(all)); refreshSavedList();
}
function shareLink(){
  var enc=btoa(unescape(encodeURIComponent(JSON.stringify(collectState()))))
    .replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  var url=location.origin+location.pathname+'?p='+enc;
  if(navigator.clipboard) navigator.clipboard.writeText(url);
  prompt('Share link (copied if your browser allowed it):',url);
}
// Result share: native share sheet where available, else copy the plan link.
function sharePlan(){
  if(!lastPlan.length){ alert('Generate a plan first, then share it.'); return; }
  var enc=btoa(unescape(encodeURIComponent(JSON.stringify(collectState()))))
    .replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  var url=location.origin+location.pathname+'?p='+enc;
  var totalMin=lastPlan.reduce(function(a,d){return a+d.blocks.reduce(function(x,b){return x+b.minutes;},0);},0);
  var text='My study plan: '+lastPlan.length+' study days, '+(totalMin/60).toFixed(1)+' hours, '+
    lastSubjects.length+' subjects — made free with StudyPlanner.click (no sign-in).';
  if(navigator.share){
    navigator.share({title:'My study plan',text:text,url:url}).catch(function(){});
  } else if(navigator.clipboard){
    navigator.clipboard.writeText(text+' '+url).then(function(){ alert('Share text and plan link copied.'); })
      .catch(function(){ prompt('Share link:',url); });
  } else {
    prompt('Share link:',url);
  }
}
function stateFromURL(){
  var m=location.search.match(/[?&]p=([^&]+)/); if(!m) return null;
  try{ var b=m[1].replace(/-/g,'+').replace(/_/g,'/');
    return JSON.parse(decodeURIComponent(escape(atob(b)))); }catch(e){ return null; }
}
// Move unfinished sessions from past days forward into upcoming capacity. Pure, testable.
function replanBehind(plan,todayIso,weekdayMinutes){
  var pending=[], kept=[];
  plan.forEach(function(d){
    var done=d.blocks.filter(function(b){return b.done;});
    var undone=d.blocks.filter(function(b){return !b.done;});
    if(d.date<todayIso){ pending=pending.concat(undone); if(done.length) kept.push({date:d.date,label:d.label,capacity:d.capacity,blocks:done}); }
    else kept.push({date:d.date,label:d.label,capacity:d.capacity,blocks:d.blocks.slice()});
  });
  if(!pending.length) return {days:kept,moved:0,unplaced:0};
  var byDate={}; kept.forEach(function(d){ byDate[d.date]=d; });
  var cur=parseDate(todayIso), moved=0, guard=0;
  while(pending.length&&guard++<180){
    var key=iso(cur);
    var cap=weekdayMinutes[cur.getDay()]||0;
    if(cap>0){
      var day=byDate[key];
      if(!day){ day={date:key,label:fmt(cur),capacity:cap,blocks:[]}; byDate[key]=day; kept.push(day); }
      var used=day.blocks.reduce(function(a,b){return a+b.minutes;},0);
      while(pending.length&&used+pending[0].minutes<=Math.max(cap,used+pending[0].minutes)&&used<cap){
        var b=pending.shift(); day.blocks.push(b); used+=b.minutes; moved++;
      }
    }
    cur.setDate(cur.getDate()+1);
  }
  kept.sort(function(a,b){ return a.date<b.date?-1:1; });
  return {days:kept.filter(function(d){return d.blocks.length;}),moved:moved,unplaced:pending.length};
}
function fellBehind(){
  if(!lastPlan.length){ alert('Generate a plan first.'); return; }
  var wd={}; document.querySelectorAll('.wd').forEach(function(el){ wd[+el.dataset.dow]=Math.round((parseFloat(el.value)||0)*60); });
  var res=replanBehind(lastPlan,iso(new Date()),wd);
  if(!res.moved){ alert('Nothing behind schedule — no unfinished sessions in past days.'); return; }
  lastPlan=res.days; renderPlan(null);
  alert('Re-planned: '+res.moved+' unfinished session(s) moved forward'+(res.unplaced?', '+res.unplaced+' could not fit in 180 days':'')+'.');
}
if(typeof document!=='undefined') document.addEventListener('DOMContentLoaded',function(){
  var tool=document.querySelector('.tool'); if(!tool) return;
  var bar=document.createElement('div'); bar.className='presetbar';
  bar.innerHTML='<label style="font-size:13.5px;color:#55606e">Exam preset</label>'+
    '<select id="preset"><option value="">Choose a preset (free)</option>'+
    Object.keys(PRESETS).map(function(k){ return '<option value="'+k+'">'+PRESETS[k].label+'</option>'; }).join('')+'</select>';
  tool.insertBefore(bar,tool.firstChild);
  document.getElementById('preset').addEventListener('change',function(){ applyPreset(this.value); });
  var plan=document.createElement('div'); plan.className='planbar';
  plan.innerHTML='<select id="savedPlans"></select>'+
    '<button type="button" class="ghost" onclick="savePlan()">Save plan</button>'+
    '<button type="button" class="ghost" onclick="openSaved()">Open</button>'+
    '<button type="button" class="ghost" onclick="deleteSaved()">Delete</button>'+
    '<button type="button" class="ghost" onclick="shareLink()">Share link</button>'+
    '<button type="button" class="ghost" onclick="fellBehind()">Fell behind? Re-plan</button>';
  var exportsEl=document.getElementById('exports');
  if(exportsEl) exportsEl.parentNode.insertBefore(plan,exportsEl);
  refreshSavedList();
  var shared=stateFromURL(); if(shared) applyState(shared);
});
if(typeof module!=='undefined') module.exports.replanBehind=replanBehind;
