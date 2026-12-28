// StudyPlanner.click — browser-local study plan generator
function addSubject(name, weight, conf) {
  var box = document.getElementById('subjects');
  var div = document.createElement('div'); div.className = 'subj';
  div.innerHTML = '<input class="s-name" placeholder="Subject (e.g. Biology)" value="' + (name||'') + '">' +
    '<select class="s-weight"><option value="1">Light</option><option value="2">Normal</option><option value="3">Heavy</option></select>' +
    '<select class="s-conf"><option value="5">Confident</option><option value="3">Okay</option><option value="1">Shaky</option></select>' +
    '<button type="button" class="del" onclick="this.parentNode.remove()">Remove</button>';
  if (weight) div.querySelector('.s-weight').value = weight;
  if (conf) div.querySelector('.s-conf').value = conf;
  box.appendChild(div);
}
function fmt(d){return d.toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'});}
function iso(d){return d.toISOString().slice(0,10);}

// Core algorithm (also used by self-test): distribute minutes by weight*(6-conf),
// spaced review blocks 1/3/7 days after each subject's first heavy session cycle.
function buildPlan(subjects, start, exam, minutesPerDay, restDays) {
  var days = [];
  var cur = new Date(start); cur.setHours(0,0,0,0);
  var end = new Date(exam); end.setHours(0,0,0,0);
  var totalW = subjects.reduce(function(a,s){return a + s.weight*(6-s.conf);},0) || 1;
  var firstSeen = {};
  while (cur < end) {
    var dow = cur.getDay();
    if (restDays.indexOf(dow) === -1) {
      var blocks = [];
      var daysLeft = Math.max(1, Math.round((end-cur)/86400000));
      subjects.forEach(function(s){
        var share = s.weight*(6-s.conf)/totalW;
        var mins = Math.round(minutesPerDay*share/15)*15;
        if (mins >= 15) {
          var review = false;
          if (firstSeen[s.name] !== undefined) {
            var gap = Math.round((cur-firstSeen[s.name])/86400000);
            if (gap===1||gap===3||gap===7) review = true;
          } else firstSeen[s.name] = new Date(cur);
          blocks.push({subject:s.name, minutes:mins, review:review, final:daysLeft<=2});
        }
      });
      if (blocks.length) days.push({date:iso(cur), label:fmt(cur), blocks:blocks});
    }
    cur.setDate(cur.getDate()+1);
  }
  return days;
}

var lastPlan = [];
function generate() {
  var subjects = [];
  document.querySelectorAll('.subj').forEach(function(el){
    var n = el.querySelector('.s-name').value.trim();
    if (n) subjects.push({name:n, weight:+el.querySelector('.s-weight').value, conf:+el.querySelector('.s-conf').value});
  });
  var exam = document.getElementById('exam').value;
  var hours = parseFloat(document.getElementById('hours').value) || 2;
  var rest = [];
  document.querySelectorAll('.rest:checked').forEach(function(c){rest.push(+c.value);});
  var out = document.getElementById('result');
  if (!subjects.length || !exam) { out.innerHTML = '<p class="note">Add at least one subject and pick your exam date.</p>'; return; }
  var today = new Date(); today.setHours(0,0,0,0);
  if (new Date(exam) <= today) { out.innerHTML = '<p class="note">Exam date must be in the future.</p>'; return; }
  lastPlan = buildPlan(subjects, today, new Date(exam+'T00:00:00'), Math.round(hours*60), rest);
  if (!lastPlan.length) { out.innerHTML = '<p class="note">No study days left — check your rest days.</p>'; return; }
  var html = '<h2>Your study plan</h2><p>' + lastPlan.length + ' study days until ' + exam + '. Review blocks follow 1 / 3 / 7-day spaced repetition.</p>';
  lastPlan.forEach(function(d){
    html += '<div class="day"><h3>' + d.label + '</h3><ul>';
    d.blocks.forEach(function(b){
      html += '<li>' + b.subject + ' — ' + b.minutes + ' min' + (b.review?' <span class="rev">(spaced review)</span>':'') + (b.final?' <span class="rev">(final review)</span>':'') + '</li>';
    });
    html += '</ul></div>';
  });
  out.innerHTML = html;
  document.getElementById('exports').style.display = 'flex';
}
function planText(){
  return lastPlan.map(function(d){return d.label+'\n'+d.blocks.map(function(b){return '  - '+b.subject+' '+b.minutes+' min'+(b.review?' (review)':'');}).join('\n');}).join('\n');
}
function copyPlan(){ navigator.clipboard.writeText(planText()); alert('Plan copied.'); }
function downloadICS(){
  var lines = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//studyplanner.click//EN'];
  lastPlan.forEach(function(d,i){
    var mins = d.blocks.reduce(function(a,b){return a+b.minutes;},0);
    var start = d.date.replace(/-/g,'')+'T160000';
    var endH = 16 + Math.floor(mins/60), endM = mins%60;
    var end = d.date.replace(/-/g,'')+'T'+String(endH).padStart(2,'0')+String(endM).padStart(2,'0')+'00';
    lines.push('BEGIN:VEVENT','UID:plan-'+i+'@studyplanner.click','DTSTART:'+start,'DTEND:'+end,
      'SUMMARY:Study: '+d.blocks.map(function(b){return b.subject;}).join(', '),'END:VEVENT');
  });
  lines.push('END:VCALENDAR');
  var a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([lines.join('\r\n')],{type:'text/calendar'}));
  a.download = 'study-plan.ics'; a.click();
}
if (typeof document !== 'undefined') document.addEventListener('DOMContentLoaded', function(){
  if (!document.querySelector('.subj')) { addSubject('Biology',3,1); addSubject('Math',2,3); addSubject('History',1,5); }
  var ex = document.getElementById('exam');
  if (ex && !ex.value) { var d=new Date(); d.setDate(d.getDate()+21); ex.value = iso(d); }
});
if (typeof module !== 'undefined') module.exports = {buildPlan:buildPlan};
