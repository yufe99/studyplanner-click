// Summer homework / reading log / back-to-school tools. Runs locally, nothing is uploaded.
(function(){
"use strict";
function $(id){return document.getElementById(id)}
function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
function parseDate(v){if(!v)return null;var p=v.split("-");return new Date(+p[0],+p[1]-1,+p[2])}
function fmt(d){return d.toLocaleDateString("en-US",{month:"short",day:"numeric"})}
function fmtFull(d){return d.toLocaleDateString("en-US",{weekday:"short",month:"short",day:"numeric",year:"numeric"})}
function addDays(d,n){var x=new Date(d);x.setDate(x.getDate()+n);return x}
function iso(d){return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")}
function mondayOf(d){var x=new Date(d);var dow=(x.getDay()+6)%7;x.setDate(x.getDate()-dow);return x}
function num(id,def){var el=$(id);if(!el)return def;var v=parseFloat(el.value);return isNaN(v)?def:v}
var lastText="";

function setSummerDefaults(){
  var start=$("breakStart"),end=$("breakEnd");if(!start||!end)return;
  var now=new Date(),y=now.getFullYear();
  if(now.getMonth()>=8)y+=1; // from September, plan next summer
  var jun1=new Date(y,5,1),s=mondayOf(jun1);if(s<jun1)s=addDays(s,7);
  var aug=new Date(y,7,17),e=mondayOf(aug);
  if(!start.value)start.value=iso(s);
  if(!end.value)end.value=iso(e);
}

window.generateSummer=function(){
  var grade=$("grade")?$("grade").value:"4th grade";
  var start=parseDate($("breakStart").value),end=parseDate($("breakEnd").value);
  var out=$("result");if(!out)return;
  if(!start||!end||end<=start){out.innerHTML='<p class="note warn">Pick a break start date and a later back-to-school date, then generate again.</p>';return}
  var mins=Math.max(5,Math.round(num("minutesDay",20)));
  var pages=Math.max(0,Math.round(num("packetPages",0)));
  var books=Math.max(0,Math.round(num("readingBooks",0)));
  var readMins=Math.max(0,Math.round(num("readingMinutes",15)));
  var daysPerWeek=Math.min(7,Math.max(1,Math.round(num("daysWeek",5))));
  var travelWeeks=Math.max(0,Math.round(num("travelWeeks",0)));
  var travelStart=parseDate($("travelStart")?$("travelStart").value:"");

  // Build Mon-Sun weeks covering the break.
  var weeks=[],cursor=mondayOf(start);
  while(cursor<end){weeks.push({start:new Date(cursor),end:addDays(cursor,6)});cursor=addDays(cursor,7)}
  if(travelWeeks>=weeks.length)travelWeeks=Math.max(0,weeks.length-1);
  // Which weeks are skipped: from travel start if given, else spread through the middle.
  var skip={};
  if(travelWeeks>0){
    var firstSkip;
    if(travelStart){
      firstSkip=weeks.findIndex(function(w){return travelStart>=w.start&&travelStart<=w.end});
      if(firstSkip<0)firstSkip=travelStart<weeks[0].start?0:weeks.length-travelWeeks;
    }else{
      firstSkip=Math.max(1,Math.floor((weeks.length-travelWeeks)/2));
    }
    for(var i=0;i<travelWeeks;i++){var idx=Math.min(weeks.length-1,firstSkip+i);skip[idx]=true}
  }
  var activeWeeks=weeks.filter(function(w,i){return !skip[i]});
  var studyDaysTotal=activeWeeks.length*daysPerWeek;
  var pagesPerDay=pages>0?Math.ceil(pages/Math.max(1,studyDaysTotal)):0;
  var pagesPerWeek=pagesPerDay*daysPerWeek;
  var totalReadMins=readMins*studyDaysTotal;
  var booksPerWeek=books>0&&activeWeeks.length?books/activeWeeks.length:0;

  var warn="";
  if(pagesPerDay>10)warn='<p class="note warn">That is '+pagesPerDay+' packet pages per study day — a lot for a '+mins+'-minute session. Add minutes, add a study day, or start a week earlier so summer still feels like summer.</p>';
  else if(pages>0&&pagesPerDay===0)warn="";

  var dayNames=["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];
  var pageCursor=1,activeIdx=0,rows="",textLines=[];
  textLines.push("Summer Homework Plan — "+grade);
  textLines.push(fmtFull(start)+" to "+fmtFull(end)+" · "+mins+" min/day · "+daysPerWeek+" days/week"+(travelWeeks?" · "+travelWeeks+" travel week(s) skipped":""));
  textLines.push("Packet: "+pages+" pages ("+pagesPerDay+"/study day) · Reading: "+books+" book(s), "+readMins+" min/study day");
  textLines.push("");
  weeks.forEach(function(w,i){
    var label="Week "+(i+1)+" · "+fmt(w.start)+"–"+fmt(w.end);
    if(skip[i]){
      rows+='<tr class="skipweek"><td>'+esc(label)+'</td><td colspan="3">Travel / camp — skip. No packet, no log. Pick up next week.</td></tr>';
      textLines.push(label+": travel/camp — skip");
      return;
    }
    activeIdx++;
    var pStart=pageCursor,pEnd=Math.min(pages,pageCursor+pagesPerWeek-1);
    var packetCell=pages>0?(pStart<=pages?"Packet pp. "+pStart+"–"+pEnd:"Packet done — review / free choice"):"No packet";
    if(pages>0&&pStart<=pages)pageCursor=pEnd+1;
    var bookCell=books>0?("Reading: "+readMins+" min × "+daysPerWeek+" days · on pace for book "+Math.min(books,Math.ceil(booksPerWeek*activeIdx))+" of "+books):"Reading: free choice";
    var checks="";
    for(var d=0;d<daysPerWeek;d++){
      var dayDate=addDays(w.start,d);
      var dayPages=pages>0?Math.min(pagesPerDay,Math.max(0,pages-(pStart-1)-d*pagesPerDay)):0;
      checks+='<label class="checkday"><input type="checkbox"> '+dayNames[d]+" "+fmt(dayDate)+(dayPages?" · "+dayPages+" pp.":"")+(readMins?" · read "+readMins+"m":"")+"</label>";
    }
    rows+="<tr><td><strong>"+esc(label)+"</strong></td><td>"+esc(packetCell)+"</td><td>"+esc(bookCell)+'</td><td class="checks">'+checks+"</td></tr>";
    textLines.push(label+": "+packetCell+"; "+bookCell);
  });

  var logRows="";
  var logCount=Math.max(books,1)*4;
  for(var r=0;r<logCount;r++){
    logRows+="<tr><td>"+(r+1)+"</td><td></td><td></td><td></td><td></td><td></td></tr>";
  }

  out.innerHTML=
    '<div class="summarycards">'
    +'<div class="sumcard"><strong>'+activeWeeks.length+'</strong><span>active weeks'+(travelWeeks?" ("+travelWeeks+" skipped)":"")+"</span></div>"
    +'<div class="sumcard"><strong>'+pagesPerDay+'</strong><span>packet pages / study day</span></div>'
    +'<div class="sumcard"><strong>'+mins+" min</strong><span>per study day, "+daysPerWeek+" days/week</span></div>"
    +'<div class="sumcard"><strong>'+(books||"—")+'</strong><span>books · '+totalReadMins+" reading minutes total</span></div>"
    +"</div>"+warn
    +"<h2>Your weekly plan — "+esc(grade)+"</h2>"
    +'<p class="note">Tick each day as you finish. Packet pages are spread evenly over active weeks only, so travel weeks never create a catch-up pile. Finish the last pages a few days before school starts and keep the final weekend free.</p>'
    +'<div class="tablewrap"><table class="plantable"><thead><tr><th>Week</th><th>Packet</th><th>Reading</th><th>Daily check-off</th></tr></thead><tbody>'+rows+"</tbody></table></div>"
    +"<h2>Printable summer reading log</h2>"
    +'<p>Print this page and fill one row per reading session. Goal: '+books+" book(s), "+readMins+" minutes per study day.</p>"
    +'<div class="tablewrap"><table class="logtable"><thead><tr><th>#</th><th>Date</th><th>Book / title</th><th>Pages</th><th>Minutes</th><th>Parent initials</th></tr></thead><tbody>'+logRows+"</tbody></table></div>";
  lastText=textLines.join("\n");
  var ex=$("exports");if(ex)ex.style.display="flex";
};

window.generateReadingLog=function(){
  var name=($("rlName")&&$("rlName").value.trim())||"";
  var grade=$("rlGrade")?$("rlGrade").value:"";
  var books=Math.max(1,Math.round(num("rlBooks",3)));
  var mins=Math.max(1,Math.round(num("rlMinutes",20)));
  var rowsPerBook=Math.max(1,Math.round(num("rlRows",6)));
  var rows="",n=0;
  for(var b=1;b<=books;b++){
    rows+='<tr class="bookhead"><td colspan="6">Book '+b+" of "+books+" — title: ________________________________________</td></tr>";
    for(var r=0;r<rowsPerBook;r++){n++;rows+="<tr><td>"+n+"</td><td></td><td></td><td></td><td></td><td></td></tr>"}
  }
  var out=$("result");if(!out)return;
  out.innerHTML="<h2>Summer Reading Log"+(name?" — "+esc(name):"")+(grade?" ("+esc(grade)+")":"")+"</h2>"
    +'<p class="note">Goal: '+books+" book(s) · "+mins+" minutes per reading day. One row per session; a parent initials each row.</p>"
    +'<div class="tablewrap"><table class="logtable"><thead><tr><th>#</th><th>Date</th><th>Book / chapter</th><th>Pages read</th><th>Minutes</th><th>Parent initials</th></tr></thead><tbody>'+rows+"</tbody></table></div>";
  lastText="Summer Reading Log"+(name?" — "+name:"")+"\nGoal: "+books+" book(s), "+mins+" minutes per reading day.";
  var ex=$("exports");if(ex)ex.style.display="flex";
};

window.generateBackToSchool=function(){
  var first=parseDate($("firstDay").value);
  var out=$("result");if(!out)return;
  if(!first){out.innerHTML='<p class="note warn">Pick the first day of school, then generate again.</p>';return}
  var grade=$("btsGrade")?$("btsGrade").value:"";
  var wake=($("wakeTime")&&$("wakeTime").value)||"07:00";
  var commute=Math.max(0,Math.round(num("commute",20)));
  function minusTime(t,m){var p=t.split(":");var total=(+p[0])*60+(+p[1])-m;total=((total%1440)+1440)%1440;var h=Math.floor(total/60),mm=total%60;var ap=h>=12?"PM":"AM";var h12=h%12||12;return h12+":"+String(mm).padStart(2,"0")+" "+ap}
  function plusTime(t,m){return minusTime(t,-m)}
  var steps=[
    [14,"Two weeks out",["Confirm school start date, bus route / drop-off and supply list","Check summer packet and reading log are on pace — finish this week, not the last night","Book haircut / dentist / sports physical if your school requires forms"]],
    [7,"One week out",["Shift bedtime and wake-up 15 minutes earlier each day toward "+minusTime(wake,0),"Buy / label supplies, backpack, lunchbox and water bottle","Lay out first-week outfits; check shoes still fit"]],
    [3,"Three days out",["Pack backpack with supplies, folder and finished summer work","Set up homework spot and charging spot for devices","Plan first-week breakfasts and lunches"]],
    [1,"Night before",["Backpack by the door, clothes laid out, alarm set for "+minusTime(wake,0),"Lights-out at school-night bedtime","Quick look at tomorrow: teacher, classroom, pickup plan"]],
    [0,"First morning",["Wake "+minusTime(wake,0)+" · breakfast · teeth · dressed","Out the door by "+plusTime(wake,45)+" (45 min to get ready, then about "+commute+" min travel)","Photo, deep breath — you have got this"]]
  ];
  var html="<h2>Back-to-school countdown"+(grade?" — "+esc(grade):"")+"</h2>"
    +'<p class="note">First day: '+esc(fmtFull(first))+" · wake-up "+esc(minusTime(wake,0))+" · out the door by "+esc(plusTime(wake,45))+". Tick items off as you go.</p>";
  var lines=["Back-to-School Planner — first day "+fmtFull(first)];
  steps.forEach(function(s){
    var d=addDays(first,-s[0]);
    html+='<div class="day"><h3>'+esc(s[1])+" · "+esc(fmt(d))+"</h3><ul class=\"blocks\">"
      +s[2].map(function(t){return '<li class="block"><label><input type="checkbox"> '+esc(t)+"</label></li>"}).join("")
      +"</ul></div>";
    lines.push(s[1]+" ("+fmt(d)+"): "+s[2].join("; "));
  });
  out.innerHTML=html;
  lastText=lines.join("\n");
  var ex=$("exports");if(ex)ex.style.display="flex";
};

window.copySummerPlan=function(){
  if(!lastText)return;
  if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(lastText)}
};
window.downloadSummerPlan=function(){
  if(!lastText)return;
  var blob=new Blob([lastText],{type:"text/plain"});
  var a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="summer-plan.txt";a.click();
  setTimeout(function(){URL.revokeObjectURL(a.href)},2000);
};

document.addEventListener("DOMContentLoaded",function(){
  setSummerDefaults();
  if($("breakStart"))generateSummer();
  if($("rlBooks"))generateReadingLog();
  if($("firstDay")){
    var now=new Date(),y=now.getFullYear();if(now.getMonth()>=8)y+=1;
    var aug=new Date(y,7,17);$("firstDay").value=iso(mondayOf(aug));
    generateBackToSchool();
  }
});
})();
