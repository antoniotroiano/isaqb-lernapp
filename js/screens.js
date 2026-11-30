"use strict";
const SRS_DAY=86400000;
const SRS_INT=[0, SRS_DAY, 3*SRS_DAY, 7*SRS_DAY, 16*SRS_DAY, 35*SRS_DAY];
function gradeStat(id, ok, soft){   // soft: richtig, aber geraten/auswendig -> zählt als richtig, Box und Streak bleiben
  const s=qStat(id); s.seen++;
  if(ok && soft){ s.correct++; s.box=s.box||0; }
  else if(ok){ s.correct++; s.streak++; s.box=Math.min(5,(s.box||0)+1); }
  else { s.wrong++; s.streak=0; s.box=0; }
  s.due = Date.now() + SRS_INT[s.box||0];
  saveStore();
}
function recordStat(it){
  it.snap = JSON.stringify(store.stats[it.q.id]||null);          // Stand vor der Wertung, damit „geraten“ auch nachträglich gesetzt werden kann
  gradeStat(it.q.id, it.correct, !!it.guess);
}
function regradeGuess(it){   // nachträglich geraten/auswendig an- oder abwählen (nur Übungsmodus, nur nach dem Prüfen)
  if(!it.snap) return;
  const bm=qStat(it.q.id).bm, old=JSON.parse(it.snap);
  if(old) store.stats[it.q.id]=old; else delete store.stats[it.q.id];
  qStat(it.q.id).bm=bm;
  gradeStat(it.q.id, it.correct, !!it.guess);
}

/* ============================================================
   Results
   ============================================================ */
function renderMockExam(){
  if(typeof MOCKEXAM==="undefined") return;
  const meta=$("#mockMeta"); if(meta) meta.textContent = MOCKEXAM.questions.length+T(" Fragen · "," questions · ")+MOCKEXAM.maxPoints+T(" Punkte · "," points · ")+MOCKEXAM.durationMin+T(" Min · "," min · ")+MOCKEXAM.passPct+T(" % zum Bestehen"," % to pass");
  const h=$("#mockLast"); const hist=store.mockHistory||[];
  if(h){
    if(hist.length){ const last=hist[hist.length-1], best=Math.max.apply(null,hist.map(x=>x.pct));
      h.style.display=""; h.innerHTML=T("Letzter Versuch: ","Last attempt: ")+"<b>"+last.pct+" %</b> ("+(last.passed?T("bestanden","passed"):T("nicht bestanden","not passed"))+")"+T(" · Bester: "," · Best: ")+"<b>"+best+" %</b> · "+hist.length+T(" Versuch(e)"," attempt(s)");
    } else { h.style.display="none"; }
  }
}
function finishQuiz(){
  stopExamTimer();
  clearSession();
  const exam = session.mode==="exam";
  const mock = !!session.mock;
  const total=session.items.length;
  const box=$("#resByChapter"); box.innerHTML="";

  if(exam){
    // Prüfungsmodus wertet die FINALE Auswahl (nach evtl. Zurück-Navigation); submitted-Flag ist dafür egal
    session.items.forEach(it=>{ it.correct = hasSelection(it) ? isCorrect(it.q, it.selected) : false; });
    if(!mock){ session.items.forEach(it=>{ if(hasSelection(it)) recordStat(it); }); }
    let earned=0, maxpts=0; const byCh={};
    session.items.forEach(it=>{
      const p=questionPoints(it.q), sc=scoreQuestion(it.q, it.selected);
      earned+=sc; maxpts+=p;
      const c=it.q.chapter; (byCh[c]=byCh[c]||{e:0,m:0}); byCh[c].e+=sc; byCh[c].m+=p;
    });
    const pct = maxpts? Math.round(earned/maxpts*100):0;
    $("#resScore").textContent = pct+"%";
    const pass = pct>=60;
    const pe=$("#resPass"); pe.textContent = pass?T("Bestanden (≥ 60 %)","Passed (≥ 60 %)"):T("Nicht bestanden (< 60 %)","Not passed (< 60 %)"); pe.className="pass "+(pass?"ok":"no");
    const usedMs = session.durationMs ? Math.min(session.durationMs, session.durationMs-Math.max(0, session.endsAt-Date.now())) : 0;
    $("#resDetail").textContent = round1(earned)+T(" von "," of ")+maxpts+T(" Punkten · Zeit: "," points · time: ")+fmtTime(usedMs)+T(" min · 60 % nötig (offizielle iSAQB-Bewertung).", " min · 60 % required (official iSAQB scoring).")+(mock?T(" · offizielle iSAQB-Beispielprüfung"," · official iSAQB example exam"):(session.orig?T(" · Katalogfragen im Mix der Beispielprüfung"," · catalogue questions in the mix of the example exam"):T(" ⚠ Übungsfragen – tendenziell leichter als die echte Prüfung; für einen realistischen Check die 🎓 Musterprüfung nutzen."," ⚠ Practice questions – tend to be easier than the real exam; use the 🎓 mock exam for a realistic check.")));
    const hist={d:Date.now(),earned:round1(earned),max:maxpts,pct,passed:pass,n:total,usedMs};
    if(mock){ store.mockHistory=(store.mockHistory||[]); store.mockHistory.push(hist); if(store.mockHistory.length>50) store.mockHistory=store.mockHistory.slice(-50); }
    else { store.examHistory=(store.examHistory||[]); store.examHistory.push(hist); if(store.examHistory.length>50) store.examHistory=store.examHistory.slice(-50); }
    saveStore();
    Object.keys(byCh).sort().forEach(c=>{ const o=byCh[c]; const p=o.m?Math.round(o.e/o.m*100):0; box.appendChild(barRow(T("K","Ch")+c, p, round1(o.e)+"/"+o.m+T(" P."," pts"))); });
  } else {
    const correct=session.items.filter(x=>x.correct===true).length;
    const pct=Math.round(correct/total*100);
    $("#resScore").textContent = pct+"%";
    const pass=pct>=60;
    const pe=$("#resPass"); pe.textContent=pass?T("Bestanden-Niveau (≥ 60 %)","Passing level (≥ 60 %)"):T("Noch unter 60 %","Still below 60 %"); pe.className="pass "+(pass?"ok":"no");
    $("#resDetail").textContent = correct+T(" von "," of ")+total+T(" Fragen komplett richtig. (Übungsmodus – ohne Punktewertung; für die echte Simulation „Prüfung wie im Original“ nutzen.)"," questions fully correct. (Practice mode – no points; use “Exam like the original” for the real simulation.)");
    const byCh={};
    session.items.forEach(it=>{ const c=it.q.chapter; (byCh[c]=byCh[c]||{t:0,c:0}); byCh[c].t++; if(it.correct) byCh[c].c++; });
    Object.keys(byCh).sort().forEach(c=>{ const o=byCh[c]; const p=Math.round(o.c/o.t*100); box.appendChild(barRow(T("K","Ch")+c, p, o.c+"/"+o.t)); });
  }
  show("result");
}
function barRow(name,pct,right){
  const row=document.createElement("div"); row.className="bar-row";
  row.innerHTML="<span class='name'>"+name+"</span><span class='bar'><i style='width:"+pct+"%'></i></span><span class='pct'>"+(right||pct+"%")+"</span>";
  return row;
}

/* ============================================================
   Stats screen
   ============================================================ */
function renderReview(){
  if(!session||!session.items){ show("result"); return; }
  const box=$("#reviewList"); box.innerHTML="";
  const wrong=session.items.filter(x=>x.correct!==true);
  $("#reviewTitle").textContent=T("Antworten durchsehen — ","Review answers — ")+wrong.length+T(" von "," of ")+session.items.length+T(" offen"," open");
  if(wrong.length===0){ box.innerHTML="<div class='card'><p class='hint'>"+T("Alle Fragen vollständig richtig – super! 🎉","All questions fully correct – great! 🎉")+"</p></div>"; show("review"); return; }
  wrong.forEach(it=>{
    const q=it.q; const card=document.createElement("div"); card.className="card";
    let h="<div class='qmeta' style='margin-bottom:6px'><span>"+(q.r?("<span class='badge "+q.r.toLowerCase()+"'>"+q.r+"</span> "):"")+"<span class='lz' style='margin:0'>"+(q.chapter?T("Kap. ","Ch. ")+q.chapter+" · ":"")+lzLink(q.lz)+"</span></span></div>";
    h+="<div class='qtext' style='font-size:1rem'>"+escapeHtml(Lq(q))+"</div>";
    if(q.type==="k"){
      q.rows.forEach((row,ri)=>{ const sel=it.selected[ri]; const ok=sel===row.cat;
        h+="<div class='revrow'>"+escapeHtml(Lrow(row))+"<br><span class='"+(ok?"revok":"revno")+"'>"+(ok?"✓":"✗")+T(" Deine Zuordnung: "," Your assignment: ")+(sel==null?"—":escapeHtml(Lcats(q)[sel]))+"</span>"+(ok?"":" · <span class='revok'>"+T("Richtig: ","Correct: ")+escapeHtml(Lcats(q)[row.cat])+"</span>")+"</div>";
      });
    } else {
      h+="<div class='qtype'>"+T("Wählen Sie "+q.correct.length+" Antwort"+(q.correct.length>1?"en":"")+".","Select "+q.correct.length+" answer"+(q.correct.length>1?"s":"")+".")+"</div>";
      const ord=(it.order&&it.order.length===q.options.length)?it.order:q.options.map((_,i)=>i);
      ord.forEach((oi,pos)=>{ const opt=Lopts(q)[oi]; const isC=q.correct.includes(oi); const isS=it.selected.includes(oi);
        const cls=isC?(isS?"revok":"revok revmiss"):(isS?"revno":""); const pre=isC?"✓ ":(isS?"✗ ":"○ ");
        h+="<div class='revopt "+cls+"'>"+pre+"<b>"+optLetter(pos)+"</b> "+escapeHtml(opt)+"</div>";
      });
    }
    h+="<div style='margin-top:10px'>"+feedbackHtml(q, it.selected||[], it.order, it.correct===true, true)+"</div>";
    card.innerHTML=h; box.appendChild(card);
  });
  show("review");
}
function barColor(p){ return p>=80?"var(--correct)":(p>=50?"var(--r2)":"var(--wrong)"); }
function statBar(name,pct,right){
  const row=document.createElement("div"); row.className="bar-row";
  row.innerHTML="<span class='name'>"+name+"</span><span class='bar'><i style='width:"+pct+"%;background:"+barColor(pct)+"'></i></span><span class='pct'>"+(right||pct+"%")+"</span>";
  return row;
}
function renderStats(){ fillStats(); show("stats"); }
/* Startseite am Desktop: „Dein Stand“ unter den Kacheln – nutzt den leeren Platz für Fortschritt, Fälliges, Weitermachen und Schwächen.
   Zählt R1+R2 (wie die Prüfungsreife), unabhängig von der Auswahl auf der Startseite. */
function renderHomeDash(){
  const box=$("#homeDash"); if(!box) return;
  if(!refMQ.matches){ box.innerHTML=""; return; }
  const QS=QUESTIONS.filter(q=>q.r!=="R3");
  let seen=0,c=0,w=0,mastered=0,weakN=0; const byLz={};
  QS.forEach(q=>{ const s=store.stats[q.id]; const id=lzId(q); const o=id?(byLz[id]=byLz[id]||{c:0,w:0}):null;
    if(!s) return; if(s.seen>0) seen++; c+=s.correct||0; w+=s.wrong||0; if((s.streak||0)>=3) mastered++; if(isWeak(q.id)) weakN++; if(o){ o.c+=s.correct||0; o.w+=s.wrong||0; } });
  const acc=(c+w)?Math.round(c/(c+w)*100):null;
  const dueQ=dueQuestions().length;   // wie der „Wiederholen“-Button (Auswahl der Startseite)
  const dueGl=(typeof glDueCount==="function" && (store.glossarySrs && Object.keys(store.glossarySrs).length)) ? glDueCount() : 0;
  const card=(cls,title,body)=>"<div class='card hd-card "+cls+"'><div class='hd-h'>"+title+"</div>"+body+"</div>";
  const act=(id,label,sub,dis)=>"<button class='hd-act' data-act='"+id+"'"+(dis?" disabled":"")+"><span>"+label+"</span>"+(sub!=null?"<b>"+sub+"</b>":"")+"</button>";
  // 1 Fortschritt
  const p=Math.round(seen/QS.length*100);
  let h=card("hd-prog",T("📊 Dein Fortschritt (R1+R2)","📊 Your progress (R1+R2)"),
    "<div class='hd-kpis'><div><b>"+seen+"</b><small>/"+QS.length+" "+T("bearbeitet","done")+"</small></div><div><b>"+(acc==null?"–":acc+"%")+"</b><small>"+T("Trefferquote","accuracy")+"</small></div><div><b>"+mastered+"</b><small>"+T("sicher","mastered")+"</small></div></div>"+
    "<div class='bar hd-bar'><i style='width:"+p+"%'></i></div>"+
    "<button class='hd-link' data-act='stats'>"+T("Zur Statistik →","View statistics →")+"</button>");
  // 2 Fällig
  h+=card("hd-due",T("🔁 Heute dran","🔁 Due today"),
    act("srs",T("Fragen wiederholen","Repeat questions"),dueQ,!dueQ)+
    act("weak",T("Fehlerfragen üben","Practise mistakes"),weakN,!weakN)+
    act("gl",T("Begriffe lernen","Study terms"),dueGl||null,false)+
    (!dueQ&&!weakN&&!seen?"<p class='hint hd-empty'>"+T("Noch nichts fällig – starte links eine erste Runde.","Nothing due yet – start a first round on the left.")+"</p>":""));
  // 3 Weitermachen
  const last=store.refLast, all=(typeof REFERENCE!=="undefined")?refAll():[], le=all.find(x=>x.e.lz===last);
  const ex=(store.examHistory||[]).slice(-1)[0];
  let b3="";
  if(le) b3+=act("ref",T("Weiterlesen: ","Continue reading: ")+le.e.lz+" · "+escapeHtml(LE(le.e,"title")),null,false);
  else b3+=act("ref",T("Lernstoff von vorn beginnen","Start the study material"),null,false);
  if(ex){ const loc=LANG==="en"?"en-GB":"de-DE"; b3+="<div class='hd-exam'><span>"+T("Letzte Prüfungssimulation","Last exam simulation")+" · "+new Date(ex.d).toLocaleDateString(loc)+"</span><span class='pill "+(ex.passed?"ok":"no")+"'>"+ex.pct+"%</span></div>"; }
  else b3+="<p class='hint hd-empty'>"+T("Noch keine Prüfungssimulation. Wenn du sicherer bist: 🎯 „Prüfung wie im Original“.","No exam simulation yet. Once you feel ready: 🎯 \"Exam like the original\".")+"</p>";
  h+=card("hd-cont",T("📍 Weitermachen","📍 Pick up"),b3);
  // 4 Schwächste Lernziele
  const weakLz=Object.keys(byLz).map(id=>{ const o=byLz[id], t=o.c+o.w; return {id,t,p:t?o.c/t:1}; }).filter(x=>x.t>=4).sort((a,b)=>a.p-b.p||b.t-a.t).slice(0,3);
  h+=card("hd-weak",T("🎯 Schwächste Lernziele","🎯 Weakest learning goals"),
    weakLz.length ? weakLz.map(x=>"<button class='hd-act' data-lz='"+x.id+"'><span>"+x.id+" · "+escapeHtml(lzShort(x.id))+"</span><b style='color:"+barColor(Math.round(x.p*100))+"'>"+Math.round(x.p*100)+"%</b></button>").join("")
      : "<p class='hint hd-empty'>"+T("Erscheint, sobald du pro Lernziel mindestens 4 Antworten gegeben hast.","Shows up once you have at least 4 answers per learning goal.")+"</p>");
  box.innerHTML="<h2 class='homeh hd-title'>"+T("Dein Stand","Where you stand")+"</h2>"+h;
  box.querySelectorAll("[data-act]").forEach(b=>b.onclick=()=>{ const a=b.dataset.act;
    if(a==="stats") $("#statsBtn").click(); else if(a==="srs") $("#srsBtn").click(); else if(a==="weak") drillWeak(new Set(["R1","R2"]));
    else if(a==="gl"){ $("#glossaryBtn").click(); if(dueGl) startGlossaryStudy(); }
    else if(a==="ref"){ if(le) openReference(le.e.lz); else $("#refBtn").click(); } });
  box.querySelectorAll("[data-lz]").forEach(b=>b.onclick=()=>drillLz(b.dataset.lz, new Set(["R1","R2"])));
}
/* Füllt alle Statistik-Karten. Der R-Filter oben (Standard R1+R2) wirkt auf alle Karten außer Prüfungsreife (fest R1/R2)
   und Prüfungshistorie; Umschalten rendert ohne Sprung nach oben neu. */
function fillStats(){
  const rs=statR();
  $$("#statR .chip").forEach(c=>{ c.classList.toggle("active", rs.has(c.dataset.r));
    c.onclick=()=>{ const cur=statR(), r=c.dataset.r;
      if(cur.has(r)){ if(cur.size===1) return; cur.delete(r); } else cur.add(r);   // mindestens eine Stufe bleibt gewählt
      store.settings=store.settings||{}; store.settings.statR=["R1","R2","R3"].filter(x=>cur.has(x)); saveStore(); fillStats(); }; });
  const QS=QUESTIONS.filter(q=>rs.has(q.r));
  const total=QS.length;
  let seen=0,correct=0,wrong=0,mastered=0,bm=0;
  QS.forEach(q=>{ const s=store.stats[q.id]; if(!s)return; if(s.seen>0)seen++; correct+=s.correct; wrong+=s.wrong; if(s.streak>=3)mastered++; if(s.bm)bm++; });
  $("#stSeen").innerHTML=seen+"<small class='of'>/"+total+"</small>";
  $("#stAcc").textContent = (correct+wrong)>0 ? Math.round(correct/(correct+wrong)*100)+"%" : "–";
  $("#stMastered").textContent=mastered;
  $("#stBookmarks").textContent=bm;

  // Prüfungsreife (Trefferquote auf R1/R2)
  let ec=0,ew=0; QUESTIONS.forEach(q=>{ if(q.r==="R3")return; const s=store.stats[q.id]; if(!s)return; ec+=s.correct; ew+=s.wrong; });
  const ans=ec+ew, rd=$("#readiness");
  if(ans<25){ rd.innerHTML="<p class='hint'>"+T("Noch zu wenig Daten – beantworte mehr R1/R2-Fragen für eine Einschätzung.","Not enough data yet – answer more R1/R2 questions for an estimate.")+"</p>"; }
  else { const p=Math.round(ec/ans*100); const v=p>=60?"<span class='pill ok'>"+T("gute Übungsquote","good practice score")+"</span>":(p>=50?"<span class='pill mid'>"+T("grenzwertig","borderline")+"</span>":"<span class='pill no'>"+T("mehr üben","keep practising")+"</span>");
    rd.innerHTML="<div style='font-size:2.2rem;font-weight:800'>"+p+"%</div><div class='lbl'>"+T("Trefferquote auf R1/R2 (","Accuracy on R1/R2 (")+ans+T(" beantwortet) &nbsp;"," answered) &nbsp;")+v+"</div><p class='hint'>"+T("Grobe Übungsquote (zählt nur komplett richtige Antworten). <strong>Kein Prüfungsergebnis:</strong> Die Katalogfragen sind tendenziell <strong>leichter</strong> als die echte Prüfung – für eine realistische Einschätzung die 🎓 <strong>Musterprüfung</strong> nutzen.","Rough practice score (counts only fully correct answers). <strong>Not an exam result:</strong> the catalogue questions tend to be <strong>easier</strong> than the real exam – use the 🎓 <strong>mock exam</strong> for a realistic assessment.")+"</p>"; }

  // Abdeckung
  const cov=$("#statCoverage"); cov.innerHTML="";
  cov.appendChild(statBar(T("Ges.","Total"), Math.round(seen/total*100), seen+"/"+total));
  cov.appendChild(statBar(T("Sich.","Mastered"), Math.round(mastered/total*100), mastered+"/"+total));

  // nach R-Level
  const byR={}; QS.forEach(q=>{ const s=store.stats[q.id]; if(!s)return; (byR[q.r]=byR[q.r]||{c:0,w:0}); byR[q.r].c+=s.correct; byR[q.r].w+=s.wrong; });
  const rbox=$("#statByR"); rbox.innerHTML="";
  ["R1","R2","R3"].forEach(r=>{ const o=byR[r]; if(!o)return; const t=o.c+o.w; if(!t)return; const p=Math.round(o.c/t*100); rbox.appendChild(statBar(r,p,p+"%")); });
  if(!rbox.children.length) rbox.innerHTML="<p class='hint'>"+T("Noch keine Daten.","No data yet.")+"</p>";

  // nach Fragetyp
  const tlbl={single:"A",multi:"P",k:"K"};
  const byT={}; QS.forEach(q=>{ const s=store.stats[q.id]; if(!s)return; (byT[q.type]=byT[q.type]||{c:0,w:0}); byT[q.type].c+=s.correct; byT[q.type].w+=s.wrong; });
  const tbox=$("#statByType"); tbox.innerHTML="";
  ["single","multi","k"].forEach(ty=>{ const o=byT[ty]; if(!o)return; const t=o.c+o.w; if(!t)return; const p=Math.round(o.c/t*100); tbox.appendChild(statBar(tlbl[ty],p,p+"%")); });
  if(!tbox.children.length) tbox.innerHTML="<p class='hint'>"+T("Noch keine Daten.","No data yet.")+"</p>";

  // pro Kapitel
  const byCh={};
  QS.forEach(q=>{ const s=store.stats[q.id]; if(s&&s.seen>0){ (byCh[q.chapter]=byCh[q.chapter]||{c:0,w:0}); byCh[q.chapter].c+=s.correct; byCh[q.chapter].w+=s.wrong; } });
  const cbox=$("#statByChapter"); cbox.innerHTML="";
  if(!Object.keys(byCh).length){ cbox.innerHTML="<p class='hint'>"+T("Noch keine Daten – starte eine Runde.","No data yet – start a round.")+"</p>"; }
  Object.keys(byCh).sort().forEach(c=>{ const o=byCh[c]; const t=o.c+o.w; const p=t?Math.round(o.c/t*100):0; cbox.appendChild(statBar(T("K","Ch")+c,p,p+"%")); });

  // schwächste Kapitel
  const weak=Object.keys(byCh).map(c=>{ const o=byCh[c]; const t=o.c+o.w; return {c:+c,t,p:t?o.c/t:1}; }).filter(x=>x.t>=3).sort((a,b)=>a.p-b.p).slice(0,3);
  const wbox=$("#statWeak"); wbox.innerHTML="";
  if(!weak.length){ wbox.innerHTML="<p class='hint'>"+T("Noch zu wenig Daten (mind. 3 Antworten pro Kapitel).","Not enough data yet (min. 3 answers per chapter).")+"</p>"; }
  else weak.forEach(x=>{ const row=document.createElement("div"); row.className="weakrow";
    const sp=document.createElement("span"); sp.innerHTML=T("K","Ch")+x.c+" · "+escapeHtml(chapName(x.c))+" · <b>"+Math.round(x.p*100)+"%</b>";
    const b=document.createElement("button"); b.textContent=T("üben","practice"); b.onclick=()=>drillChapter(x.c, rs);
    row.appendChild(sp); row.appendChild(b); wbox.appendChild(row); });

  // Fehlerfragen
  const wq=QS.filter(q=>isWeak(q.id)).length;
  const wqbox=$("#statWeakQ"); wqbox.innerHTML="";
  { const row=document.createElement("div"); row.className="weakrow";
    const sp=document.createElement("span");
    sp.innerHTML="<b>"+wq+"</b> "+T("Fragen schon einmal falsch beantwortet und noch nicht 3× in Folge richtig","questions answered wrongly before and not yet right 3× in a row");
    row.appendChild(sp);
    if(wq){ const g=document.createElement("span"); g.className="btns";
      const l=document.createElement("button"); l.textContent=T("ansehen","view"); l.onclick=()=>browseWeak(rs); g.appendChild(l);
      const b=document.createElement("button"); b.textContent=T("üben","practice"); b.onclick=()=>drillWeak(rs); g.appendChild(b);
      row.appendChild(g); }
    wqbox.appendChild(row); }

  // pro Lernziel + schwächste Lernziele
  renderLzStats(rs);

  // Prüfungshistorie
  const hist=(store.examHistory||[]).slice().reverse().slice(0,8);
  const hbox=$("#statExamHist"); hbox.innerHTML="";
  if(!hist.length){ hbox.innerHTML="<p class='hint'>"+T("Noch keine Prüfungssimulation absolviert.","No exam simulation completed yet.")+"</p>"; }
  else hist.forEach(h=>{ const row=document.createElement("div"); row.className="histrow";
    const loc=LANG==="en"?"en-GB":"de-DE"; const d=new Date(h.d), ds=d.toLocaleDateString(loc)+" "+d.toLocaleTimeString(loc,{hour:"2-digit",minute:"2-digit"});
    row.innerHTML="<span>"+ds+" · "+h.pct+"% ("+round1(h.earned)+"/"+h.max+T(" P.)"," pts)")+"</span><span class='pill "+(h.passed?"ok":"no")+"'>"+(h.passed?T("bestanden","passed"):T("nicht best.","not passed"))+"</span>";
    hbox.appendChild(row); });
}
/* R-Filter der Statistikseite (Standard R1+R2). Gefiltert wird nach der Relevanz der FRAGEN: Gemischte Lernziele (z. B. R1–R3)
   bleiben sichtbar und zählen nur ihre passenden Fragen; ein Lernziel erscheint, sobald es mindestens eine passende Frage hat. */
function statR(){ const s=store.settings||{}; return new Set(Array.isArray(s.statR)&&s.statR.length ? s.statR : ["R1","R2"]); }
/* Relevanz laut Curriculum (z. B. „R1–R3“) aus dem Lernstoff */
function lzCurrR(id){
  const chs=(typeof REFERENCE!=="undefined" && REFERENCE.chapters) || [];
  const ch=chs.find(c=>c.num===lzChapter(id)); const e=ch && ch.lzs.find(x=>x.lz===id);
  return e && e.r ? String(e.r) : "";
}
function renderLzStats(rs){

  const lbox=$("#statByLz");
  const open=new Set($$("#statByLz details[open]").map(d=>d.dataset.ch));   // aufgeklappte Kapitel beim Umschalten behalten
  const byLz={};
  QUESTIONS.forEach(q=>{ const id=lzId(q); if(!id || !rs.has(q.r)) return; const o=(byLz[id]=byLz[id]||{n:0,seen:0,c:0,w:0,weak:0}); o.n++;
    const s=store.stats[q.id]; if(s&&s.seen>0){ o.seen++; o.c+=s.correct; o.w+=s.wrong; } if(isWeak(q.id)) o.weak++; });
  lbox.innerHTML="";
  const lzIds=Object.keys(byLz).sort();
  if(refMQ.matches && lzIds.length){   // Desktop: Kachel-Übersicht – eine Zeile pro Kapitel, Farbe = Trefferquote, Klick = üben
    lbox.classList.add("lzheat");
    [...new Set(lzIds.map(lzChapter))].forEach(ch=>{
      const ids=lzIds.filter(id=>lzChapter(id)===ch); let c=0,w=0; ids.forEach(id=>{ c+=byLz[id].c; w+=byLz[id].w; });
      const col=document.createElement("div"); col.className="lzh-col";
      col.innerHTML="<div class='lzh-hd'><span>"+T("K","Ch")+ch+" · "+escapeHtml(chapName(ch))+"</span><b>"+((c+w)?Math.round(c/(c+w)*100)+"%":"–")+"</b></div><div class='lzh-tiles'></div>";
      const tiles=col.querySelector(".lzh-tiles");
      ids.forEach(id=>{ const o=byLz[id], t=o.c+o.w, p=t?Math.round(o.c/t*100):null;
        const b=document.createElement("button"); b.className="lzh-tile"+(p===null?" none":"");
        if(p!==null) b.style.setProperty("--lzc", barColor(p));
        b.title=id+" · "+lzShort(id)+" – "+T("üben","practice");
        b.innerHTML="<span class='lzh-top'><b>"+id+"</b><span class='lzh-p'>"+(p===null?"–":p+"%")+"</span></span><span class='lzh-n'>"+escapeHtml(lzShort(id))+"</span>"+
          "<span class='lzh-meta'>"+o.seen+"/"+o.n+(o.weak?" · ✗ "+o.weak:"")+"</span>";
        b.onclick=()=>drillLz(id, rs); tiles.appendChild(b); });
      lbox.appendChild(col);
    });
    const lg=document.createElement("p"); lg.className="hint lzh-legend"; lg.textContent=T("Farbe = Trefferquote, grau = noch nicht geübt. Kachel anklicken, um das Lernziel zu üben.","Colour = accuracy, grey = not practised yet. Click a tile to practise that learning goal."); lbox.appendChild(lg);
  } else lbox.classList.remove("lzheat");
  if(!lbox.classList.contains("lzheat")) [...new Set(lzIds.map(lzChapter))].forEach(ch=>{
    const ids=lzIds.filter(id=>lzChapter(id)===ch);
    let c=0,w=0; ids.forEach(id=>{ c+=byLz[id].c; w+=byLz[id].w; });
    const det=document.createElement("details"); det.className="lzgroup"; det.dataset.ch=ch; if(open.has(String(ch))) det.open=true;
    det.innerHTML="<summary><span>"+T("K","Ch")+ch+" · "+escapeHtml(chapName(ch))+"</span><span class='hint'>"+((c+w)?Math.round(c/(c+w)*100)+"%":"–")+"</span></summary>";
    ids.forEach(id=>{ const o=byLz[id], t=o.c+o.w, p=t?Math.round(o.c/t*100):0, cr=lzCurrR(id);
      const row=document.createElement("div"); row.className="lzrow";
      row.innerHTML="<div class='lzhead'><span><b>"+id+"</b> "+escapeHtml(lzShort(id))+(cr?" <span class='lzr'>"+escapeHtml(cr)+"</span>":"")+"</span><span class='hint'>"+o.seen+"/"+o.n+T(" bearbeitet"," done")+(o.weak?" · ✗ "+o.weak:"")+"</span></div>"+
        "<div class='bar-row'><span class='bar'><i style='width:"+p+"%;background:"+barColor(p)+"'></i></span><span class='pct'>"+(t?p+"%":"–")+"</span></div>";
      const b=document.createElement("button"); b.textContent=T("üben","practice"); b.onclick=()=>drillLz(id, rs);
      row.querySelector(".lzhead").appendChild(b);
      det.appendChild(row); });
    lbox.appendChild(det);
  });
  if(!lzIds.length) lbox.innerHTML="<p class='hint'>"+T("Keine Lernziele für diese Auswahl.","No learning goals for this selection.")+"</p>";

  // schwächste Lernziele (gleicher R-Filter)
  const weakLz=lzIds.map(id=>{ const o=byLz[id], t=o.c+o.w; return {id,t,p:t?o.c/t:1}; }).filter(x=>x.t>=4).sort((a,b)=>a.p-b.p||b.t-a.t).slice(0,5);
  const wlbox=$("#statWeakLz"); wlbox.innerHTML="";
  if(!weakLz.length){ wlbox.innerHTML="<p class='hint'>"+T("Noch zu wenig Daten (mind. 4 Antworten pro Lernziel).","Not enough data yet (min. 4 answers per learning goal).")+"</p>"; }
  else weakLz.forEach(x=>{ const row=document.createElement("div"); row.className="weakrow";
    const sp=document.createElement("span"); sp.innerHTML=T("LZ ","LG ")+x.id+" · "+escapeHtml(lzShort(x.id))+" · <b>"+Math.round(x.p*100)+"%</b>";
    const b=document.createElement("button"); b.textContent=T("üben","practice"); b.onclick=()=>drillLz(x.id, rs);
    row.appendChild(sp); row.appendChild(b); wlbox.appendChild(row); });
}
function confirmDiscardSession(){ return !store.session || confirm(T("Es gibt eine unterbrochene Runde. Neue Runde starten und die alte verwerfen?","There is an interrupted round. Start a new round and discard the old one?")); }
function startDrill(){
  const pool=poolQuestions().length;
  updatePool();
  if(!pool){ alert(T("Für diese Auswahl gibt es keine Fragen.","There are no questions for this selection.")); return; }
  ui.num=Math.min(Math.max(ui.num,10), pool);
  const r=$("#numRange"); if(r){ r.value=Math.max(5,ui.num); $("#numLabel").textContent=ui.num; }
  clearSession(); buildSession();
}
function drillChapter(ch, rset){
  if(!confirmDiscardSession()) return;
  ui.mode="practice";
  if(rset && rset.size) ui.rlevels=new Set(rset);
  ui.chapters=new Set([ch]); ui.lzs=new Set(); ui.onlyBookmarks=false; ui.onlyWeak=false;
  buildChapterChips(); syncOptionChips();
  startDrill();
}
/* Ein Lernziel üben: Kapitel und Lernziel setzen (optional mit der R-Auswahl der Statistik);
   hat es bei dieser R-Auswahl keine Fragen (nur R3), R3 dazunehmen */
function drillLz(id, rset){
  if(!confirmDiscardSession()) return;
  ui.mode="practice";
  if(rset && rset.size) ui.rlevels=new Set(rset);
  ui.chapters=new Set([lzChapter(id)]); ui.lzs=new Set([id]); ui.onlyBookmarks=false; ui.onlyWeak=false;
  if(!poolQuestions().length) ui.rlevels.add("R3");
  buildChapterChips(); syncOptionChips();
  startDrill();
}
/* Alle Fehlerfragen üben (über alle Kapitel; R-Auswahl der Statistik, sonst die der Startseite) */
function drillWeak(rset){
  if(!confirmDiscardSession()) return;
  ui.mode="practice";
  if(rset && rset.size) ui.rlevels=new Set(rset);
  ui.chapters=new Set(Object.keys(CHAPTERS).map(Number)); ui.lzs=new Set(); ui.onlyBookmarks=false; ui.onlyWeak=true;
  buildChapterChips(); syncOptionChips();
  startDrill();
}
/* Fehlerfragen als Liste ansehen (alle Kapitel, R-Auswahl der Statistik) */
function browseWeak(rset){
  if(rset && rset.size) ui.rlevels=new Set(rset);
  ui.chapters=new Set(Object.keys(CHAPTERS).map(Number)); ui.lzs=new Set();
  buildChapterChips(); syncOptionChips();
  ui.browseF="weak"; renderBrowse();
}
/* ---- Export / Import ---- */
function openData(){ try{ $("#exportArea").value=JSON.stringify(store); }catch(e){ $("#exportArea").value=""; } $("#importArea").value=""; show("data"); }
function copyExport(){ const t=$("#exportArea"); t.focus(); t.select(); let ok=false; try{ if(navigator.clipboard&&navigator.clipboard.writeText){ navigator.clipboard.writeText(t.value); ok=true; } }catch(e){} if(!ok){ try{ document.execCommand("copy"); ok=true; }catch(e){} } alert(ok?T("In die Zwischenablage kopiert.","Copied to clipboard."):T("Bitte den markierten Text manuell kopieren.","Please copy the selected text manually.")); }
function downloadExport(){ try{ const blob=new Blob([$("#exportArea").value],{type:"application/json"}); const url=URL.createObjectURL(blob); const a=document.createElement("a"); a.href=url; a.download="isaqb-fortschritt.json"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url),1000); }catch(e){ alert(T("Download nicht möglich – bitte den Text kopieren.","Download not possible – please copy the text.")); } }
function doImport(){
  const raw=($("#importArea").value||"").trim();
  if(!raw){ alert(T("Bitte zuerst einen gesicherten Text einfügen.","Please paste a backed-up text first.")); return; }
  let obj; try{ obj=JSON.parse(raw); }catch(e){ alert(T("Ungültiges Format (kein gültiges JSON).","Invalid format (not valid JSON).")); return; }
  if(!obj||typeof obj!=="object"||!obj.stats){ alert(T("Das sieht nicht nach einem Fortschritts-Backup aus (kein 'stats').","This doesn't look like a progress backup (no 'stats').")); return; }
  if(!confirm(T("Aktuellen Fortschritt durch den importierten ersetzen?","Replace the current progress with the imported one?"))) return;
  store=Object.assign({ stats:{}, settings:{}, examHistory:[], recent:[] }, obj);   // alle Felder übernehmen (Glossar-SRS, Musterprüfung, Fragen-Stand …)
  saveStore(); alert(T("Fortschritt importiert.","Progress imported.")); location.reload();
}

/* ============================================================
   Karteikarten · Durchblättern · Lösungsanzeige
   ============================================================ */
function mkBtn(txt,cls,fn){ const b=document.createElement("button"); b.className=cls; b.textContent=txt; b.style.marginTop="0"; b.onclick=fn; return b; }
function solutionHtml(q){
  let h="";
  if(q.type==="k"){
    q.rows.forEach(row=>{ h+="<div class='revrow'>"+escapeHtml(Lrow(row))+"<br><span class='revok'>→ "+escapeHtml(Lcats(q)[row.cat])+"</span></div>"; });
  } else {
    h+="<div class='qtype'>"+T("Wählen Sie "+q.correct.length+" Antwort"+(q.correct.length>1?"en":"")+".","Select "+q.correct.length+" answer"+(q.correct.length>1?"s":"")+".")+"</div>";
    const oe=LoptExpl(q); Lopts(q).forEach((opt,oi)=>{ const isC=q.correct.includes(oi); const why=(oe&&oe[oi])?"<div class='revwhy'>"+escapeHtml(oe[oi])+"</div>":""; h+="<div class='revopt "+(isC?"revok":"")+"'>"+(isC?"✓ ":"○ ")+escapeHtml(opt)+why+"</div>"; });
  }
  h+="<div class='explain' style='margin-top:10px'><b>"+T("Erklärung","Explanation")+"</b>"+escapeHtml(Lexpl(q))+"</div>";
  return h;
}
let flash=null;
function startFlash(){
  const pool=poolQuestions().filter(q=>q.type!=="k"); // Zuordnungsfragen (K) eignen sich nicht als Karteikarten
  if(!pool.length){ alert(T("Keine Karteikarten im aktuellen Filter (Zuordnungsfragen sind hier ausgenommen).","No flashcards in the current filter (assignment questions are excluded here).")); return; }
  flash={ items:shuffle(pool).slice(0, ui.num), idx:0, revealed:false, known:0 };
  renderFlash(); show("flash");
}
/* Karteikarten-Buttons: Smartphone in der festen Leiste unten, Desktop direkt in der Karte */
function flashPlaceActions(){ const a=$("#flashActions"), t=refMQ.matches?$("#flashActSlot"):$("#flashBar"); if(a&&t&&a.parentElement!==t) t.appendChild(a); }
function renderFlash(){
  const q=flash.items[flash.idx], total=flash.items.length;
  $("#flashCounter").textContent=T("Karte ","Card ")+(flash.idx+1)+"/"+total;
  $("#flashScore").textContent = flash.idx>0 ? (T("gewusst ","known ")+flash.known+"/"+flash.idx) : "";
  $("#flashProg").style.width=(flash.idx/total*100)+"%";
  const sg=$("#flashSeg"); if(sg){ sg.children[0].style.width=(flash.known/total*100)+"%"; sg.children[1].style.width=((flash.idx-flash.known)/total*100)+"%"; }
  const b=$("#flashBadge"); if(q.r){ b.style.display=""; b.textContent=q.r; b.className="badge "+q.r.toLowerCase(); } else { b.style.display="none"; }
  $("#flashChapter").textContent=(q.chapter?T("Kap. ","Ch. ")+q.chapter+" · "+chapName(q.chapter):"")+(q.lz?" · "+q.lz:"");
  $("#flashQ").textContent=Lq(q);
  const body=$("#flashBody"), act=$("#flashActions"); act.innerHTML="";
  if(!flash.revealed){
    body.innerHTML = q.type==="k" ? "<p class='hint'>"+T("Ordne im Kopf jede Zeile zu – dann aufdecken.","Assign each row in your head – then reveal.")+"</p>" : "<p class='hint'>"+T("Überlege die Antwort ("+q.correct.length+" richtig) – dann aufdecken.","Think of the answer ("+q.correct.length+" correct) – then reveal.")+"</p>";
    const quit=mkBtn(T("Beenden","Quit"),"btn secondary",()=>{ show("home"); updatePool(); }); quit.style.flex="0 0 90px";
    act.appendChild(quit); act.appendChild(mkBtn(T("Antwort zeigen","Show answer"),"btn",()=>{ flash.revealed=true; renderFlash(); }));
  } else {
    body.innerHTML=solutionHtml(q);
    act.appendChild(mkBtn(T("✗ Nicht gewusst","✗ Didn't know"),"btn secondary",()=>rateFlash(false)));
    act.appendChild(mkBtn(T("✓ Gewusst","✓ Knew it"),"btn",()=>rateFlash(true)));
  }
}
function rateFlash(ok){
  const q=flash.items[flash.idx]; gradeStat(q.id, ok); if(ok) flash.known++;
  flash.idx++; flash.revealed=false;
  if(flash.idx>=flash.items.length){ alert(T("Karteikarten fertig: ","Flashcards done: ")+flash.known+"/"+flash.items.length+T(" gewusst."," known.")); updatePool(); show("home"); return; }
  renderFlash();
}
function renderBrowse(){
  const box=$("#browseList"); box.innerHTML="";
  const base=QUESTIONS.filter(q=>ui.chapters.has(q.chapter) && ui.rlevels.has(q.r));
  const F={all:()=>true, weak:q=>isWeak(q.id)};
  if(!F[ui.browseF]) ui.browseF="all";
  const lbl={all:T("Alle","All"), weak:T("✗ Fehlerfragen","✗ Mistakes")};
  const tip={all:"", weak:T("Falsch beantwortet und noch nicht 3× in Folge richtig","Answered wrongly and not yet right 3× in a row")};
  document.querySelectorAll("#browseF .chip").forEach(c=>{ const f=c.dataset.f; c.textContent=lbl[f]+" ("+base.filter(F[f]).length+")"; c.title=tip[f]; c.classList.toggle("active", f===ui.browseF);
    c.onclick=()=>{ if(ui.browseF===f) return; ui.browseF=f; renderBrowse(); }; });
  // nach Kapitel und Lernziel sortieren (der Katalog ist nicht so geordnet) – sonst wiederholen sich die Kapitelüberschriften
  const pool=base.filter(F[ui.browseF]).map((q,i)=>[q,i]).sort((a,b)=>(a[0].chapter-b[0].chapter)||String(a[0].lz).localeCompare(String(b[0].lz))||(a[1]-b[1])).map(x=>x[0]);
  if(refMQ.matches) return renderBrowseDesk(pool);
  $("#browse").classList.remove("desk"); $("#browseChaps").innerHTML=""; $("#browseDetail").innerHTML="";
  $("#browseTitle").textContent=T("Fragen durchblättern (","Browse questions (")+pool.length+")";
  if(!pool.length){ box.innerHTML="<div class='card'><p class='hint'>"+(ui.browseF==="all"
      ? T("Keine Fragen im aktuellen Filter – Kapitel/Prüfungsrelevanz auf der Startseite anpassen.","No questions in the current filter – adjust chapters/exam relevance on the start page.")
      : T("Keine falsch beantworteten Fragen in den gewählten Kapiteln und Prüfungsrelevanzen. 🎉","No wrongly answered questions in the selected chapters and exam relevance levels. 🎉"))+"</p></div>"; show("browse"); return; }
  let cur=0;
  pool.forEach(q=>{
    if(q.chapter!==cur){ cur=q.chapter; const hd=document.createElement("div"); hd.className="browsehd"; hd.textContent=T("Kapitel ","Chapter ")+cur+" · "+chapName(cur); box.appendChild(hd); }
    const card=document.createElement("div"); card.className="card browsecard";
    const head=document.createElement("div"); head.className="browsehead";
    const st=store.stats[q.id], wr=(st&&st.wrong)||0;
    const mark=wr ? " <span class='brwrong' title='"+T("falsch / richtig in Folge","wrong / right in a row")+"'>✗ "+wr+(st.streak?" · ✓ "+st.streak+T(" in Folge"," in a row"):"")+"</span>" : "";
    head.innerHTML=(q.r?"<span class='badge "+q.r.toLowerCase()+"'>"+q.r+"</span> ":"")+"<span class='lz' style='margin:0'>"+q.lz+"</span>"+mark+"<div class='qtext' style='font-size:.98rem;margin-top:4px'>"+escapeHtml(Lq(q))+"</div>";
    const sol=document.createElement("div"); sol.style.display="none"; sol.style.marginTop="10px"; let built=false;
    head.onclick=()=>{ if(!built){ sol.innerHTML=solutionHtml(q); built=true; } sol.style.display=(sol.style.display==="none"?"":"none"); };
    card.appendChild(head); card.appendChild(sol); box.appendChild(card);
  });
  show("browse");
}
/* Desktop (ab 900px): links Suche, Filter und kompakte Fragenliste, rechts die gewählte Frage mit Lösung.
   Beide Spalten scrollen für sich, die Seite selbst nicht. Smartphone: unverändert die Kartenliste. */
const browseTextCache=new WeakMap();
function browseText(q){ const k=LANG+"|"; let c=browseTextCache.get(q); if(!c||c.k!==k){ c={k, t:("lz "+q.lz+" "+JSON.stringify([Lq(q),Lopts(q),Lexpl(q),(LANG==="en"&&q.optExpl_en)?q.optExpl_en:(q.optExpl||""),(q.rows||[]).map(Lrow)])).toLowerCase()}; browseTextCache.set(q,c); } return c.t; }   // Frage, Optionen, Erklärungen, K-Zeilen
function browseMark(q){ const st=store.stats[q.id], wr=(st&&st.wrong)||0;
  return wr ? " <span class='brwrong' title='"+T("falsch / richtig in Folge","wrong / right in a row")+"'>✗ "+wr+(st.streak?" · ✓ "+st.streak+T(" in Folge"," in a row"):"")+"</span>" : ""; }
function renderBrowseDesk(pool){
  const sec=$("#browse"), box=$("#browseList"); sec.classList.add("desk");
  const f=refNorm($("#browseSearch").value);
  const list=f ? pool.filter(q=>browseText(q).includes(f)) : pool;
  ui.browseList=list;
  // Suchtreffer, die Kapitel-/Relevanzfilter der Startseite ausblenden (z. B. R3) – als Hinweis zeigen
  const hidden = f && ui.browseF==="all" ? QUESTIONS.filter(q=>!(ui.chapters.has(q.chapter)&&ui.rlevels.has(q.r)) && browseText(q).includes(f)) : [];
  const hiddenNote = hidden.length ? "<p class='hint brhidden'>"+T(hidden.length+" weitere Treffer sind durch den Filter der Startseite ausgeblendet ("+[...new Set(hidden.map(q=>q.r))].sort().join(", ")+" bzw. abgewählte Kapitel).", hidden.length+" more matches are hidden by the start page filter ("+[...new Set(hidden.map(q=>q.r))].sort().join(", ")+" or deselected chapters).")+"</p>" : "";
  $("#browseTitle").textContent=T("Fragen durchblättern (","Browse questions (")+(f?list.length+T(" von "," of "):"")+pool.length+")";
  const chs=[...new Set(list.map(q=>q.chapter))];
  $("#browseChaps").innerHTML=chs.length>1 ? chs.map(c=>"<button class='chip brchap' data-ch='"+c+"' title='"+escapeHtml(chapName(c))+"'>"+T("K","Ch")+c+" <span class='lzn'>"+list.filter(q=>q.chapter===c).length+"</span></button>").join("") : "";
  $("#browseChaps").querySelectorAll(".brchap").forEach(b=>b.onclick=()=>browseJumpChap(b.dataset.ch));
  if(!list.length){
    box.innerHTML="<p class='hint brempty'>"+(f ? T("Keine Frage passt zu deiner Suche.","No question matches your search.")
      : ui.browseF==="all" ? T("Keine Fragen im aktuellen Filter – Kapitel/Prüfungsrelevanz auf der Startseite anpassen.","No questions in the current filter – adjust chapters/exam relevance on the start page.")
      : T("Keine falsch beantworteten Fragen in den gewählten Kapiteln und Prüfungsrelevanzen. 🎉","No wrongly answered questions in the selected chapters and exam relevance levels. 🎉"))+"</p>"+hiddenNote;
    $("#browseDetail").innerHTML=""; show("browse"); return;
  }
  let cur=0, h=hiddenNote;
  list.forEach(q=>{
    if(q.chapter!==cur){ cur=q.chapter; h+="<div class='browsehd' id='brch-"+cur+"'>"+T("Kapitel ","Chapter ")+cur+" · "+escapeHtml(chapName(cur))+"</div>"; }
    h+="<button class='brrow' data-id='"+escapeHtml(String(q.id))+"'><span class='brrow-meta'>"+(q.r?"<span class='badge "+q.r.toLowerCase()+"'>"+q.r+"</span> ":"")+"<span class='lz' style='margin:0'>"+escapeHtml(q.lz||"")+"</span>"+browseMark(q)+"</span><span class='brrow-q'>"+escapeHtml(Lq(q))+"</span></button>";
  });
  box.innerHTML=h;
  box.querySelectorAll(".brrow").forEach(r=>r.onclick=()=>browseSelect(r.dataset.id));
  ui.browseChapClicked=null; box.onscroll=browseSpy;
  if(!list.some(q=>String(q.id)===String(ui.browseSel))) ui.browseSel=list[0].id;
  show("browse");
  browseSelect(ui.browseSel, true);
}
function browseSelect(id, scroll){
  ui.browseSel=id;
  let curRow=null; document.querySelectorAll("#browseList .brrow").forEach(r=>{ const on=r.dataset.id===String(id); r.classList.toggle("cur",on); if(on) curRow=r; });
  if(scroll && curRow){ curRow.scrollIntoView({block:"nearest"}); browseSpy(); }
  // Fokus mitziehen: sonst bleibt der Fokusrahmen auf der zuvor angeklickten Zeile stehen (↑ ↓, Vor/Zurück-Buttons)
  const ae=document.activeElement; if(curRow && ae && ae!==curRow && ae.closest && ae.closest("#browseList, #browseDetail")) curRow.focus({preventScroll:true});
  const box=$("#browseDetail"), list=ui.browseList||[], i=list.findIndex(q=>String(q.id)===String(id)), q=list[i];
  if(!q){ box.innerHTML=""; return; }
  const nav=(x,dir)=>x?"<button class='refnav-btn "+dir+"' data-id='"+escapeHtml(String(x.id))+"'><small>"+(dir==="prev"?T("← Vorherige","← Previous"):T("Nächste →","Next →"))+"</small><span>"+escapeHtml(Lq(x))+"</span></button>":"<span></span>";
  box.innerHTML="<div class='brdetail-in'>"+
    "<div class='qmeta brdmeta'><span>"+(q.r?"<span class='badge "+q.r.toLowerCase()+"'>"+q.r+"</span> ":"")+"<span class='lz' style='margin:0'>"+(q.chapter?T("Kap. ","Ch. ")+q.chapter+" · ":"")+lzLink(q.lz)+"</span>"+browseMark(q)+"</span><span class='brdpos'>"+(i+1)+" / "+list.length+"</span></div>"+
    "<div class='qtext brdq'>"+escapeHtml(Lq(q))+"</div>"+
    "<div class='brdsol'>"+solutionHtml(q)+"</div>"+
    "<div class='refnav'>"+nav(list[i-1],"prev")+nav(list[i+1],"next")+"</div>"+
    "<p class='kbdhint'>"+T("<kbd>↑</kbd> <kbd>↓</kbd> vorherige / nächste Frage","<kbd>↑</kbd> <kbd>↓</kbd> previous / next question")+"</p></div>";
  box.querySelectorAll(".refnav-btn").forEach(b=>b.onclick=()=>browseSelect(b.dataset.id, true));
  box.scrollTop=0;
}
/* Kapitel-Sprung: eine angeheftete (sticky) Überschrift meldet ihre Klebe-Position als offsetTop – daher über die erste Frage des Kapitels rechnen */
function browseChapTop(ch){ const h=document.getElementById("brch-"+ch), r=h&&h.nextElementSibling; return r ? r.offsetTop-h.offsetHeight : 0; }
function browseJumpChap(ch){ const box=$("#browseList"); ui.browseChapClicked=String(ch); box.scrollTop=browseChapTop(ch); browseSpy(); }
/* Aktives Kapitel im Chip markieren (beim Scrollen und nach einem Sprung) */
function browseSpy(){
  const box=$("#browseList"), chips=[...document.querySelectorAll("#browseChaps .brchap")]; if(!chips.length) return;
  let cur=chips[0].dataset.ch;
  chips.forEach(b=>{ if(browseChapTop(b.dataset.ch)<=box.scrollTop+2) cur=b.dataset.ch; });
  if(box.scrollTop+box.clientHeight>=box.scrollHeight-2){   // ganz unten: kurze letzte Kapitel erreichen nie die Oberkante
    const c=ui.browseChapClicked; cur = (c && browseChapTop(c)>=box.scrollTop-2) ? c : chips[chips.length-1].dataset.ch;
  }
  chips.forEach(b=>b.classList.toggle("active", b.dataset.ch===cur));
}
function browseStep(dir){ const list=ui.browseList||[], i=list.findIndex(q=>String(q.id)===String(ui.browseSel)), n=list[i+dir]; if(n) browseSelect(n.id, true); }

/* ============================================================
   Theme
   ============================================================ */

/* --- Lernstoff / Referenz --- */
function refBadgeClass(r){ if(/R1/.test(r)) return "r1"; if(/R2/.test(r)) return "r2"; return "r3"; }
/* Relevanz-Filter: R1/R2/R3 im Lernstoff ein- und ausblenden.
   Der Geltungsbereich steht als data-r='1' | '2' | '3' | '2 3' im Lernstoff (gepflegt mit tools/tag_relevance.py).
   Ein Element verschwindet, wenn keine seiner Stufen gewählt ist. Unmarkierter Text gehört zum Lernziel. */
let refForce=null;               // Lernziel, das trotz Filter angezeigt wird (direkt geöffnet, z. B. aus einer Frage)
function refR(){ const s=store.settings||{}; return new Set(Array.isArray(s.refR)&&s.refR.length ? s.refR : ["R1","R2","R3"]); }
function refLzLevels(r){   // "R1, R3" → R1,R3 · "R1–R3" → R1,R2,R3
  const out=new Set();
  String(r||"").split(",").forEach(p=>{ const n=(p.match(/R([123])/g)||[]).map(x=>+x[1]); if(!n.length) return;
    for(let i=Math.min(...n);i<=Math.max(...n);i++) out.add("R"+i); });
  return out;
}
function refLzShown(e){ const lv=refLzLevels(e.r), rs=refR(); return !lv.size || [...lv].some(x=>rs.has(x)) || refForce===e.lz; }
function refElHidden(el,rs){ return !el.dataset.r.split(" ").some(n=>rs.has("R"+n)); }
function refInHidden(el){ const rs=refR(); if(el.closest(".rforce")) return false;
  for(let a=el.closest("[data-r]"); a; a=a.parentElement && a.parentElement.closest("[data-r]")) if(refElHidden(a,rs)) return true;
  return false; }
function refApplyR(){
  const rs=refR(), sec=$("#reference"); if(!sec) return;
  ["R1","R2","R3"].forEach(x=>sec.classList.toggle("rh"+x[1], !rs.has(x)));
  const box=$("#refR"); if(!box) return;
  box.innerHTML="<span class='selh'>"+T("Anzeigen:","Show:")+"</span>"+["R1","R2","R3"].map(x=>
    "<button class='chip r"+(rs.has(x)?" active":"")+"' data-r='"+x+"' aria-pressed='"+rs.has(x)+"' title='"+
    (rs.has(x)?T(x+"-Inhalte ausblenden","Hide "+x+" content"):T(x+"-Inhalte einblenden","Show "+x+" content"))+"'>"+x+"</button>").join("");
  box.querySelectorAll(".chip").forEach(c=>c.onclick=()=>{ const cur=refR(), r=c.dataset.r;
    if(cur.has(r)){ if(cur.size===1) return; cur.delete(r); } else cur.add(r);   // mindestens eine Stufe bleibt gewählt
    refSetR(cur); });
}
function refSetR(set){
  store.settings=store.settings||{}; store.settings.refR=["R1","R2","R3"].filter(x=>set.has(x)); saveStore();
  const y=window.scrollY; renderReference($("#refSearch")?$("#refSearch").value:""); window.scrollTo(0,y);
}
/* Hinweis im Lernziel: wie viel ausgeblendet ist; bei direkt geöffnetem, ausgeblendetem Lernziel ein eigener Hinweis */
function refDecorate(body,e,f){
  if(!body) return;
  const rs=refR(), lzlv=refLzLevels(e.r), forced=refForce===e.lz && lzlv.size>0 && ![...lzlv].some(x=>rs.has(x));
  body.classList.toggle("rforce", forced);
  let note="";
  if(forced){
    note=T("Dieses Lernziel ist "+escapeHtml(e.r)+" und im Lernstoff ausgeblendet. Du siehst es, weil du es direkt geöffnet hast.",
           "This learning goal is "+escapeHtml(e.r)+" and hidden in the study material. You see it because you opened it directly.");
  } else {
    const hid=[...body.querySelectorAll("[data-r]")].filter(el=>refElHidden(el,rs) && !(el.parentElement && el.parentElement.closest("[data-r]") && refInHidden(el.parentElement)));
    if(hid.length){
      const lv=[...new Set(hid.flatMap(el=>el.dataset.r.split(" ").map(n=>"R"+n)))].filter(x=>!rs.has(x)).sort();
      note=T(hid.length+(hid.length===1?" Stelle":" Stellen")+" mit "+lv.join("/")+" ausgeblendet.",
             hid.length+(hid.length===1?" passage":" passages")+" with "+lv.join("/")+" hidden.");
      const vis=body.cloneNode(true); vis.querySelectorAll("[data-r]").forEach(el=>{ if(vis.contains(el) && refElHidden(el,rs)) el.remove(); });
      if(f && !vis.textContent.toLowerCase().includes(f) && body.textContent.toLowerCase().includes(f))
        note+=" "+T("Dein Suchbegriff steht nur im ausgeblendeten Teil.","Your search term only appears in the hidden part.");
    }
  }
  const old=body.querySelector(":scope > .refrnote"); if(old) old.remove();
  if(!note) return;
  const lv=forced ? [...lzlv] : null;
  const n=document.createElement("p"); n.className="refrnote";
  n.innerHTML="<span>🙈 "+note+"</span><button class='linkbtn'>"+T("Einblenden","Show")+"</button>";
  n.querySelector("button").onclick=()=>{ const cur=refR();
    (lv || [...body.querySelectorAll("[data-r]")].filter(el=>refElHidden(el,cur)).flatMap(el=>el.dataset.r.split(" ").map(x=>"R"+x))).forEach(x=>cur.add(x));
    refSetR(cur); };
  body.prepend(n);
}
function refItemHtml(e){
  return "<div class='refitem' id='ref-"+e.lz+"'>"+
    "<div class='refitem-head'><span class='refbadge "+refBadgeClass(e.r)+"'>"+escapeHtml(e.r||"–")+"</span>"+
    "<span class='rt'>"+escapeHtml(LE(e,"title"))+"</span><span class='lznum'>LZ "+e.lz+"</span></div>"+
    "<div class='refbody hidden'>"+LE(e,"body")+"</div></div>";
}
/* Desktop (ab 900px): Master-Detail – Inhaltsleiste links, genau ein Lernziel in der Mitte, ab 1200px Abschnitte rechts.
   Smartphone: unverändert die Akkordeon-Liste. */
const refMQ=window.matchMedia("(min-width:900px)");
let refSel=null;                 // gewähltes Lernziel (z. B. "03-01") oder "intro" / "sources"
const refOpenCh=new Set();       // aufgeklappte Kapitel in der Inhaltsleiste
function refNorm(s){ return (s||"").trim().toLowerCase().replace(/\s+/g," "); }
function refAll(){ const a=[]; REFERENCE.chapters.forEach(c=>c.lzs.forEach(e=>a.push({c,e}))); return a; }
function refHit(c,e,f){ return refLzShown(e) && refMatch(c,e,f); }
function refMatch(c,e,f){ return !f || (T("kapitel","chapter")+" "+c.num+" "+LE(c,"title")).toLowerCase().includes(f) || ("lz "+e.lz+" "+LE(e,"title")+" "+LE(e,"body")).toLowerCase().includes(f); }
function refPlaceSearch(desk){
  const s=$("#refSearch"); if(!s) return;
  const slot=desk ? $("#refTocSearch") : document.querySelector("#reference .refhead");
  if(slot && s.parentElement!==slot) slot.appendChild(s);
  const r=$("#refR"); if(slot && r && r.parentElement!==slot) slot.appendChild(r);
}
function refSelect(id){
  if(id!==refForce) refForce=null;
  refSel=id; if(id && id!=="intro" && id!=="sources"){ refOpenCh.add(lzChapter(id)); store.refLast=id; saveStore(); }
  renderReference($("#refSearch")?$("#refSearch").value:""); window.scrollTo(0,0);
}
function refStep(dir){
  const f=refNorm($("#refSearch")?$("#refSearch").value:"");
  const list=refAll().filter(x=>refHit(x.c,x.e,f)).map(x=>x.e.lz);
  const i=list.indexOf(refSel); const n=i<0 ? (dir>0?0:list.length-1) : i+dir;
  if(n>=0 && n<list.length) refSelect(list[n]);
}
function renderReferenceDesk(f){
  const sec=$("#reference"), box=$("#refList"), toc=$("#refTocList"), side=$("#refSide");
  sec.classList.add("desk"); refPlaceSearch(true);
  const all=refAll(), shown=all.filter(x=>refLzShown(x.e)), hits=all.filter(x=>refHit(x.c,x.e,f));
  if(!refSel) refSel = (store.refLast && shown.some(x=>x.e.lz===store.refLast)) ? store.refLast : "intro";
  if(refSel!=="intro" && refSel!=="sources" && !shown.some(x=>x.e.lz===refSel)){   // per Filter ausgeblendet: zum nächsten sichtbaren Lernziel
    const k=all.findIndex(x=>x.e.lz===refSel), nx=all.slice(k+1).find(x=>refLzShown(x.e)) || shown[shown.length-1];
    refSel = nx ? nx.e.lz : "intro";
  }
  if(f && hits.length && !hits.some(x=>x.e.lz===refSel)) refSel=hits[0].e.lz;   // Suche: erster Treffer, wenn der aktuelle nicht passt
  if(refSel!=="intro" && refSel!=="sources") refOpenCh.add(lzChapter(refSel));

  // Inhaltsleiste
  const tocBtn=(id,label)=>"<button class='tocitem"+(refSel===id?" cur":"")+"' data-sel='"+id+"'>"+label+"</button>";
  let h = f ? "" : tocBtn("intro", T("ⓘ Einführung &amp; Legende","ⓘ Introduction &amp; legend"));
  REFERENCE.chapters.forEach(c=>{
    const items=c.lzs.filter(e=>refHit(c,e,f)); if(!items.length && (f || c.lzs.length)) return;
    const open = !!f || refOpenCh.has(c.num);
    h+="<div class='tocch"+(open?" open":"")+"'><button class='tocch-head' data-ch='"+c.num+"' aria-expanded='"+open+"'><span class='tocch-n'>"+c.num+"</span><span class='tocch-t' title='"+escapeHtml(LE(c,"title"))+"'>"+escapeHtml(chapName(c.num)||LE(c,"title"))+"</span><span class='tocch-c'>"+items.length+"</span></button><div class='tocch-body'>"+
      items.map(e=>"<button class='toclz"+(refSel===e.lz?" cur":"")+"' data-sel='"+e.lz+"' title='"+escapeHtml(LE(e,"title"))+"'><span class='refbadge "+refBadgeClass(e.r)+"'>"+escapeHtml(e.r||"–")+"</span><span class='toclz-n'>"+e.lz+"</span><span class='toclz-t'>"+escapeHtml(LE(e,"title"))+"</span></button>").join("")+
      "</div></div>";
  });
  const hidHits = f ? all.filter(x=>!refLzShown(x.e) && refMatch(x.c,x.e,f)).length : 0;
  if(f && !hits.length) h+="<p class='hint' style='padding:4px 8px'>"+T("Keine Treffer.","No matches.")+(hidHits?" "+T(hidHits+" in ausgeblendeten Lernzielen.",hidHits+" in hidden learning goals."):"")+"</p>";
  if(!f && LE(REFERENCE,"sources")) h+=tocBtn("sources", T("📎 Quellen","📎 Sources"));
  toc.innerHTML=h;
  toc.querySelectorAll("[data-sel]").forEach(b=>b.onclick=()=>refSelect(b.dataset.sel));
  toc.querySelectorAll(".tocch-head").forEach(b=>b.onclick=()=>{ const n=+b.dataset.ch; if(refOpenCh.has(n)) refOpenCh.delete(n); else refOpenCh.add(n); renderReference($("#refSearch").value); });
  const cur=toc.querySelector(".cur"); if(cur){ const r=cur.getBoundingClientRect(), tr=$("#refToc").getBoundingClientRect(); if(r.top<tr.top+80 || r.bottom>tr.bottom) cur.scrollIntoView({block:"nearest"}); }

  // Lesebereich
  const hit = f && !hits.length ? null : all.find(x=>x.e.lz===refSel);
  if(f && !hits.length){ box.innerHTML="<div class='refpage card'><p class='hint'>"+T("Kein Lernziel passt zu deiner Suche.","No learning goal matches your search.")+(hidHits?" "+T("Treffer gibt es in "+(hidHits===1?"einem Lernziel, das":hidHits+" Lernzielen, die")+" der Relevanz-Filter ausblendet.","There are matches in "+hidHits+" learning goal"+(hidHits===1?"":"s")+" hidden by the relevance filter."):"")+"</p></div>"; side.innerHTML=""; return; }
  if(!hit){
    const isSrc=refSel==="sources";
    box.innerHTML="<article class='refpage card'><h2>"+(isSrc?T("📎 Quellen","📎 Sources"):t("ref.title"))+"</h2><div class='refbody'>"+(isSrc?LE(REFERENCE,"sources"):LE(REFERENCE,"intro"))+"</div>"+
      (isSrc||!all.length?"":"<p class='hint refpage-hint'>"+T("Wähle links ein Lernziel. Mit <kbd>←</kbd> <kbd>→</kbd> blätterst du zum vorherigen oder nächsten.","Pick a learning goal on the left. Use <kbd>←</kbd> <kbd>→</kbd> to move to the previous or next one.")+"</p>"+
        "<div class='refnav'><span></span><button class='btn secondary refstart' data-sel='"+(shown[0]||all[0]).e.lz+"'>"+T("Los geht's mit ","Start with ")+(shown[0]||all[0]).e.lz+" →</button></div>")+"</article>";
    box.querySelectorAll("[data-sel]").forEach(b=>b.onclick=()=>refSelect(b.dataset.sel));
    side.innerHTML=""; return;
  }
  const {c,e}=hit, list=(f?hits:shown), i=list.findIndex(x=>x.e.lz===e.lz), prev=list[i-1], next=list[i+1];
  const navBtn=(x,dir)=>x?"<button class='refnav-btn "+dir+"' data-sel='"+x.e.lz+"'><small>"+(dir==="prev"?T("← Vorheriges","← Previous"):T("Nächstes →","Next →"))+"</small><span>"+x.e.lz+" · "+escapeHtml(LE(x.e,"title"))+"</span></button>":"<span></span>";
  box.innerHTML="<article class='refitem refpage open' id='ref-"+e.lz+"'>"+
    "<div class='refcrumb'>"+T("Kapitel","Chapter")+" "+c.num+" · "+escapeHtml(LE(c,"title"))+"</div>"+
    "<h2 class='refpage-h'><span class='refbadge "+refBadgeClass(e.r)+"'>"+escapeHtml(e.r||"–")+"</span><span>"+escapeHtml(LE(e,"title"))+"</span><span class='lznum'>LZ "+e.lz+"</span></h2>"+
    "<div class='refbody'>"+LE(e,"body")+"</div>"+
    "<div class='refnav'>"+navBtn(prev,"prev")+navBtn(next,"next")+"</div></article>";
  box.querySelectorAll("[data-sel]").forEach(b=>b.onclick=()=>refSelect(b.dataset.sel));
  if(f) box.querySelectorAll("details.refdeep").forEach(d=>{ if(d.textContent.toLowerCase().includes(f)) d.open=true; });
  refDecorate(box.querySelector(".refbody"), e, f);

  // Seitenleiste: Abschnitte dieses Lernziels + Weiterlernen
  const secs=[...box.querySelectorAll(".refbody h4, .refbody .refbox > b:first-child, .refbody details.refdeep > summary")].filter(el=>!refInHidden(el));
  let s="";
  if(secs.length){
    s+="<div class='refside-h'>"+T("Auf dieser Seite","On this page")+"</div>";
    secs.forEach((el,k)=>{ el.id="refsec-"+k; s+="<button class='refside-l' data-sec='"+k+"'>"+escapeHtml(el.textContent.replace(/\s+/g," ").trim())+"</button>"; });
  }
  const nq=(typeof QUESTIONS!=="undefined") ? QUESTIONS.filter(q=>lzId(q)===e.lz).length : 0;
  const inCm=(typeof CMAP!=="undefined" && CMAP.lz && CMAP.lz[e.lz]);
  s+="<div class='refside-h'>"+T("Weiter lernen","Keep learning")+"</div>";
  if(nq) s+="<button class='refside-l act' data-act='drill'>✍️ "+T(nq+" Fragen üben",nq+" questions to practise")+"</button>";
  if(inCm) s+="<button class='refside-l act' data-act='cm'>🗺 "+T("In der Concept Map","In the concept map")+"</button>";
  side.innerHTML="<div class='refside-in'>"+s+"</div>";
  side.querySelectorAll("[data-sec]").forEach(b=>b.onclick=()=>{ const el=document.getElementById("refsec-"+b.dataset.sec); if(!el) return; const d=el.closest("details"); if(d) d.open=true; el.scrollIntoView({behavior:"smooth",block:"start"}); });
  side.querySelectorAll("[data-act]").forEach(b=>b.onclick=()=>{ if(b.dataset.act==="drill") drillLz(e.lz); else { renderConceptMap(); show("conceptmap"); cmSelect(e.lz); } });
}
function renderReference(filter){
  const box=$("#refList"); if(!box||typeof REFERENCE==="undefined") return;
  const f=refNorm(filter);
  refApplyR();
  if(refMQ.matches) return renderReferenceDesk(f);
  $("#reference").classList.remove("desk"); refPlaceSearch(false); $("#refTocList").innerHTML=""; $("#refSide").innerHTML="";
  $("#refIntro").innerHTML=LE(REFERENCE,"intro")||"";
  box.innerHTML="";
  REFERENCE.chapters.forEach(c=>{
    let items=c.lzs.filter(e=>refLzShown(e));
    if(c.lzs.length && !items.length) return;   // alle Lernziele des Kapitels ausgeblendet
    const chapMatch = f && (T("kapitel","chapter")+" "+c.num+" "+LE(c,"title")).toLowerCase().includes(f);
    if(f && !chapMatch) items=items.filter(e=>(("lz "+e.lz+" "+LE(e,"title")+" "+LE(e,"body")).toLowerCase().includes(f)));
    if(f && !items.length && !(chapMatch) && !(c.lzs.length===0 && chapMatch)) return;
    if(f && !items.length && c.lzs.length>0) return;
    const hd=document.createElement("div"); hd.className="refchap"; hd.id="refchap-"+c.num;
    hd.textContent=T("Kapitel","Chapter")+" "+c.num+" · "+LE(c,"title"); box.appendChild(hd);
    if(c.lzs.length===0){ const d=document.createElement("div"); d.className="refitem"; d.innerHTML="<div class='refbody'>"+LE(c,"intro")+"</div>"; box.appendChild(d); }
    items.forEach(e=>{ const w=document.createElement("div"); w.innerHTML=refItemHtml(e); const it=w.firstChild; box.appendChild(it); refDecorate(it.querySelector(".refbody"), e, f); });
  });
  box.querySelectorAll(".refitem-head").forEach(h=>h.onclick=()=>{ const b=h.nextElementSibling; if(b) b.classList.toggle("hidden"); h.parentElement.classList.toggle("open"); });
  if(f) box.querySelectorAll(".refbody").forEach(b=>b.classList.remove("hidden"));
  if(f) box.querySelectorAll("details.refdeep").forEach(d=>{ if(d.textContent.toLowerCase().includes(f)) d.open=true; });   // Treffer in der Vertiefung: aufklappen
  if(!f && LE(REFERENCE,"sources")){ const s=document.createElement("div"); s.className="refbody"; s.style.marginTop="18px"; s.innerHTML="<div class='refchap' style='margin-top:0'>"+T("Quellen","Sources")+"</div>"+LE(REFERENCE,"sources"); box.appendChild(s); }
}
let refReturn=null;
function updateRefBackBtn(){ const b=$("#refBackBtn"); if(!b) return; if(!refReturn){ b.classList.add("hidden"); return; } b.classList.remove("hidden"); b.textContent = refReturn.kind==="cm" ? T("← Zurück zur Concept Map","← Back to concept map") : refReturn.kind==="glossary" ? (glStudy ? T("← Zurück zur Karteikarte","← Back to the flashcard") : T("← Zurück zum Glossar","← Back to the glossary")) : T("← Zurück zur Frage","← Back to the question"); }
function openReference(lz,origin){
  refReturn = origin==="cm" ? {kind:"cm",id:lz} : origin==="quiz" ? {kind:"quiz",y:window.scrollY} : origin==="glossary" ? {kind:"glossary",y:window.scrollY} : null; updateRefBackBtn();
  const rs=$("#refSearch"); if(rs) rs.value="";
  refForce = refAll().some(x=>x.e.lz===lz) ? lz : null;   // direkt geöffnet: auch zeigen, wenn der Filter es ausblendet
  if(refMQ.matches){   // Desktop: Lernziel direkt im Lesebereich öffnen
    const all=refAll(); const ch=lzChapter(lz);
    refSel = all.some(x=>x.e.lz===lz) ? lz : ((all.find(x=>x.c.num===ch)||{e:{lz:"intro"}}).e.lz);
    if(refSel!=="intro") refOpenCh.add(lzChapter(refSel));
    renderReference(""); show("reference");
    const el=document.getElementById("ref-"+refSel); if(el){ el.classList.add("flash"); setTimeout(()=>el.classList.remove("flash"),1300); }
    return;
  }
  renderReference(""); show("reference");
  const el=document.getElementById("ref-"+lz);
  if(el){ const b=el.querySelector(".refbody"); if(b) b.classList.remove("hidden"); el.classList.add("open"); el.classList.add("flash");
    el.scrollIntoView({behavior:"smooth",block:"start"}); setTimeout(()=>el.classList.remove("flash"),1300); }
  else { const ch=parseInt(String(lz).slice(0,2),10); const c=document.getElementById("refchap-"+ch); if(c) c.scrollIntoView({behavior:"smooth",block:"start"}); }
}

/* ============================================================
   Glossar (Begriffsübersicht + Karteikarten)
   ============================================================ */
function GL(o,f){ return (typeof LANG!=="undefined" && LANG==="en") ? (o[f+"_en"]||o[f]) : o[f]; }
function glBadgeClass(r){ return (r||"").toLowerCase(); }
/* R-Filter + getrenntes Spaced-Repetition für Begriffe (eigener Speicher, unabhängig von den Fragen-Stats) */
let glFilter = new Set(["R1","R2","R3"]);
function glStat(key){ return (store.glossarySrs && store.glossarySrs[key]) || {box:0,due:0,seen:0}; }  // reiner Lesezugriff, legt nichts an
function glGrade(key, ok){ store.glossarySrs=store.glossarySrs||{}; const s=store.glossarySrs[key]||(store.glossarySrs[key]={box:0,due:0,seen:0}); s.seen++; s.box = ok?Math.min(5,(s.box||0)+1):0; s.due=Date.now()+SRS_INT[s.box||0]; saveStore(); }
function glProgressStats(){
  const now=Date.now(), srs=store.glossarySrs||{};
  const a={all:{t:0,l:0,s:0,d:0}, R1:{t:0,l:0,s:0}, R2:{t:0,l:0,s:0}, R3:{t:0,l:0,s:0}};
  GLOSSARY.categories.forEach(c=>c.terms.forEach(term=>{
    const e=srs[term.t], seen=!!(e&&e.seen>0), box=e?(e.box||0):0, due=!e||(e.due||0)<=now;
    const R=a[term.r]||(a[term.r]={t:0,l:0,s:0}); a.all.t++; R.t++;
    if(seen){ a.all.l++; R.l++; if(box>=4){ a.all.s++; R.s++; } }
    if(due) a.all.d++;
  })); return a;
}
function glProgressEl(){
  const a=glProgressStats(), box=document.createElement("div"); box.className="card";
  const hd=document.createElement("div"); hd.className="glproghd"; hd.textContent=T("📖 Dein Glossar-Fortschritt","📖 Your glossary progress"); box.appendChild(hd);
  const sub=document.createElement("div"); sub.className="hint"; sub.style.margin="0 0 10px";
  sub.textContent=a.all.l+" / "+a.all.t+" "+T("gelernt","learned")+"  ·  ✅ "+a.all.s+" "+T("sicher (Box 4–5)","solid (box 4–5)")+"  ·  🔁 "+a.all.d+" "+T("fällig","due");
  box.appendChild(sub);
  ["R1","R2","R3"].forEach(r=>{ const o=a[r]; if(!o||!o.t) return; const p=Math.round(o.l/o.t*100); box.appendChild(barRow(r, p, o.l+"/"+o.t+" · "+o.s+"✓")); });
  return box;
}
function glTermCard(t){
  return "<div class='glitem'>"+
    "<div class='glhead'><span class='refbadge "+glBadgeClass(t.r)+"'>"+escapeHtml(t.r||"–")+"</span>"+
    "<span class='glterm'>"+escapeHtml(GL(t,"t"))+"</span>"+
    (t.lz?"<span class='lznum'>"+lzLink("LZ "+t.lz)+"</span>":"")+"</div>"+
    "<div class='gldef'>"+escapeHtml(GL(t,"d"))+"</div>"+
    (GL(t,"ex")?"<div class='glex'><b>"+T("Beispiel","Example")+":</b> "+escapeHtml(GL(t,"ex"))+"</div>":"")+
    "<div class='glmerke'><b>"+T("Merke","Remember")+":</b> "+escapeHtml(GL(t,"m"))+"</div></div>";
}
function renderGlossary(filter){
  const box=$("#glList"); if(!box||typeof GLOSSARY==="undefined") return;
  const tt=$("#glTitle"); if(tt) tt.textContent=T("📖 Glossar","📖 Glossary");
  const gi=$("#glIntro"); if(gi) gi.innerHTML=GL(GLOSSARY,"intro")||"";
  const se=$("#glSearch"); if(se) se.placeholder=T("Begriff suchen …","Search term …");
  const due=glDueCount();
  const sb=$("#glStudyBtn"); if(sb) sb.textContent=T("🃏 Begriffe lernen","🃏 Study terms")+(due?" ("+due+")":"");
  $$("#glFilter .chip.r").forEach(ch=>{ const r=ch.getAttribute("data-r"); ch.classList.toggle("active", glFilter.has(r)); });
  const gp=$("#glProgress"); if(gp){ gp.innerHTML=""; gp.appendChild(glProgressEl()); }
  const f=(filter||"").trim().toLowerCase();
  box.innerHTML="";
  let nav="";
  GLOSSARY.categories.forEach((c,ci)=>{
    let terms=c.terms.filter(t=>glFilter.has(t.r));
    if(f) terms=terms.filter(t=>((GL(t,"t")+" "+GL(t,"d")+" "+GL(t,"m")+" "+GL(t,"ex")).toLowerCase().includes(f)));
    if(!terms.length) return;
    const hd=document.createElement("div"); hd.className="refchap glcat"; hd.id="glcat-"+ci; hd.textContent=GL(c,"cat")+" · "+terms.length; box.appendChild(hd);
    terms.forEach(t=>{ const w=document.createElement("div"); w.innerHTML=glTermCard(t); box.appendChild(w.firstChild); });
    nav+="<button class='glnav-l' data-ci='"+ci+"'><span>"+escapeHtml(GL(c,"cat"))+"</span><span class='glnav-n'>"+terms.length+"</span></button>";
  });
  if(!box.children.length){ box.innerHTML="<div class='card'><p class='hint'>"+T("Kein Begriff gefunden.","No term found.")+"</p></div>"; }
  // Desktop-Seitenleiste: Sprung zu Kategorien, aktive Kategorie folgt dem Scrollen
  const gn=$("#glNav");
  if(gn){ gn.innerHTML=nav?"<div class='refside-h'>"+T("Kategorien","Categories")+"</div>"+nav:"";
    gn.querySelectorAll(".glnav-l").forEach(b=>b.onclick=()=>{ const h=document.getElementById("glcat-"+b.dataset.ci); if(h){ glNavClicked=b.dataset.ci; h.scrollIntoView({block:"start"}); glSpy(); } });
    glNavClicked=null; setTimeout(glSpy,0); }   // erst nach show("glossary") messbar
}
let glNavClicked=null;
function glSpy(){
  const btns=[...document.querySelectorAll("#glNav .glnav-l")]; if(!btns.length || $("#glossary").classList.contains("hidden")) return;
  const line=100; let cur=btns[0].dataset.ci;   // Linie knapp unter der festen Kopfzeile
  btns.forEach(b=>{ const h=document.getElementById("glcat-"+b.dataset.ci); if(h && h.getBoundingClientRect().top<=line) cur=b.dataset.ci; });
  if(window.innerHeight+window.scrollY>=document.documentElement.scrollHeight-2){   // ganz unten: angeklickte Kategorie behalten, sonst die letzte
    const c=glNavClicked, h=c!=null&&document.getElementById("glcat-"+c); cur = (h && h.getBoundingClientRect().top>=0) ? c : btns[btns.length-1].dataset.ci;
  }
  btns.forEach(b=>b.classList.toggle("cur", b.dataset.ci===cur));
}

/* --- Begriffs-Karteikarten: kurze Runden (5/10), fällige zuerst, beide Richtungen --- */
let glStudy=null;
function glPrefs(){ const p=store.glStudyPrefs||{}; return {size:p.size===10?10:5, dir:p.dir==="def"?"def":"term", r:(Array.isArray(p.r)&&p.r.length)?p.r:["R1","R2"]}; }
function glSavePrefs(p){ store.glStudyPrefs=p; saveStore(); }
function glTermsIn(rs){ const a=[]; GLOSSARY.categories.forEach(c=>c.terms.forEach(t=>{ if(rs.includes(t.r)) a.push(t); })); return a; }
function glIsDue(t,now){ const s=(store.glossarySrs||{})[t.t]; return !s || (s.due||0)<=now; }
function glDueCount(rs){ const now=Date.now(); return glTermsIn(rs||glPrefs().r).filter(t=>glIsDue(t,now)).length; }
/* Auswahl: zuerst überfällige bereits gelernte (drohen vergessen zu werden), dann neue, dann die als Nächstes fälligen */
function glStudySet(rs,size){
  const now=Date.now(), srs=store.glossarySrs||{};
  const key=t=>{ const s=srs[t.t]; if(s&&s.seen&&(s.due||0)<=now) return 0; if(!s||!s.seen) return 1; return 2; };
  return shuffle(glTermsIn(rs)).map(t=>({t,k:key(t),due:(srs[t.t]||{}).due||0})).sort((a,b)=>a.k-b.k||a.due-b.due).slice(0,size).map(x=>x.t);
}
/* Im Modus „Definition → Begriff“ den gesuchten Begriff im Text verdecken */
function glMask(text,t){
  const name=GL(t,"t"), parts=new Set([name]);
  const m=name.match(/^(.*?)\s*\((.*)\)\s*$/); if(m){ parts.add(m[1]); parts.add(m[2]); }
  [...parts].forEach(p=>p.split(/\s*(?:\/|\bvs\.|↔)\s*/).forEach(x=>parts.add(x)));
  // markante Einzelwörter des Namens ebenfalls verdecken; allgemeine Wörter bleiben lesbar
  const GEN=/^(architektur|architecture|software|diagramm|diagram|analyse|analysis|sicht|view|prinzip|principle|entwurf|design|muster|pattern|schnittstellen?|interfaces?|kopplung|coupling|entscheidung|decision|qualität|quality|technische|technical|dokumentation|documentation|anforderungen?|requirements?|punkt|point|guter|good|eigenschaften|properties|interne|internal|externe|external|statische|static|dynamische|dynamic|implizite|implicit|funktionale|functional|rolle|role|ebenen|levels|modell|model|datenmodell|data|risiko|risk|annahme|assumption|kosten|cost|nutzen|benefit|vorgehen|record|domains?|und|and|the|der|die|das|vs)$/i;
  [...parts].forEach(p=>p.split(/[\s\-()]+/).forEach(w=>{ if(w.length>=4 && !GEN.test(w)){ parts.add(w); const st=w.replace(/(en|er|es|e|s)$/i,""); if(st.length>=5) parts.add(st); } }));
  let out=text;
  [...parts].map(p=>p.trim()).filter(p=>p.length>=3).sort((a,b)=>b.length-a.length).forEach(p=>{
    out=out.replace(new RegExp(p.replace(/[.*+?^${}()|[\]\\]/g,"\\$&"),"gi"),"▢▢▢"); });
  return out;
}
function glHideList(hide){ $("#glossary").classList.toggle("studying",hide); ["#glList","#glSearch","#glStudyBtn","#glFilter","#glHomeBtn","#glProgress","#glIntro"].forEach(s=>{ const e=$(s); if(e) e.classList.toggle("hidden",hide); }); }
function startGlossaryStudy(){
  glStudy={phase:"setup"}; glHideList(true); $("#glStudy").classList.remove("hidden"); renderGlossaryStudy();
}
function glBeginRound(){
  const p=glPrefs(), set=glStudySet(p.r,p.size);
  if(!set.length){ alert(T("Kein Begriff in den gewählten Stufen.","No term in the selected levels.")); return; }
  glStudy={phase:"card", dir:p.dir, queue:set.map(t=>({t,rep:false,ans:null})), pos:0, revealed:false, first:{}, reps:{}};
  renderGlossaryStudy();
}
function endGlossaryStudy(){
  glStudy=null;
  const s=$("#glStudy"); if(s){ s.classList.add("hidden"); s.innerHTML=""; }
  glHideList(false);
  renderGlossary($("#glSearch")?$("#glSearch").value:"");
}
function glAnswer(ok){
  const g=glStudy, it=g.queue[g.pos], t=it.t;
  it.ans=ok;
  if(!(t.t in g.first)){ g.first[t.t]=ok; glGrade(t.t,ok); }          // nur die erste Antwort zählt für die Wiedervorlage
  if(!ok && (g.reps[t.t]||0)<2){ g.reps[t.t]=(g.reps[t.t]||0)+1; g.queue.push({t,rep:true,ans:null}); }  // in dieser Runde nochmal zeigen
  glNext();
}
function glNext(){ const g=glStudy; if(g.pos<g.queue.length-1){ g.pos++; g.revealed=g.queue[g.pos].ans!==null; } else g.phase="done"; renderGlossaryStudy(); }
function glSetupHtml(){
  const p=glPrefs(), due=glDueCount(p.r), total=glTermsIn(p.r).length;
  const seg=(id,opts,cur)=>"<div class='seg' id='"+id+"'>"+opts.map(o=>"<button data-v='"+o[0]+"'"+(String(cur)===String(o[0])?" class='active'":"")+">"+o[1]+"</button>").join("")+"</div>";
  let h="<div class='card'><h2>"+T("🃏 Begriffe lernen","🃏 Study terms")+"</h2>";
  h+="<div class='glsetlbl'>"+T("Wie viele Karten?","How many cards?")+"</div>"+seg("glSize",[[5,T("5 · kurz","5 · short")],[10,T("10 · normal","10 · normal")]],p.size);
  h+="<div class='glsetlbl'>"+T("Abfragerichtung","Direction")+"</div>"+seg("glDir",[["term",T("Begriff → Definition","Term → definition")],["def",T("Definition → Begriff","Definition → term")]],p.dir);
  h+="<div class='glsetlbl'>"+T("Stufen","Levels")+"</div><div class='chips' id='glSetR'>"+["R1","R2","R3"].map(r=>"<span class='chip r"+(p.r.includes(r)?" active":"")+"' data-r='"+r+"'>"+r+"</span>").join("")+"</div>";
  h+="<p class='hint' style='margin:10px 0 0'>"+(due
      ? T(due+" von "+total+" Begriffen sind fällig – fällige und neue kommen zuerst.", due+" of "+total+" terms are due – due and new ones come first.")
      : T("Gerade ist nichts fällig 🎉 – du kannst trotzdem eine Runde mit den als Nächstes fälligen Begriffen üben.","Nothing is due right now 🎉 – you can still practice a round with the terms due next."))+"</p>";
  h+="<p class='hint' style='margin:6px 0 0'>"+T("Für die Prüfung reichen R1 und R2 – R3 wird nicht geprüft.","For the exam, R1 and R2 are enough – R3 is not examined.")+"</p></div>";
  h+="<button class='btn' id='glGo'>"+(due?T("Runde starten","Start round"):T("Trotzdem üben","Practice anyway"))+"</button>";
  h+="<button class='btn ghost' id='glExit' style='margin-top:8px'>"+T("Zurück zum Glossar","Back to glossary")+"</button>";
  return h;
}
function glDoneHtml(){
  const g=glStudy, ids=Object.keys(g.first), ok=ids.filter(k=>g.first[k]).length, miss=g.queue.filter((it,i)=>g.first[it.t.t]===false && g.queue.findIndex(x=>x.t.t===it.t.t)===i).map(it=>it.t);
  const p=glPrefs(), due=glDueCount(p.r);
  let h="<div class='card glcard'><div class='gldoneicon'>"+(ok===ids.length?"🎉":"💪")+"</div>";
  h+="<div class='glcardterm'>"+T("Runde geschafft","Round complete")+"</div>";
  h+="<p class='hint' style='margin:0'>"+T("Auf Anhieb gewusst: ","Known first time: ")+"<b>"+ok+" / "+ids.length+"</b></p>";
  if(miss.length) h+="<div class='glmiss'><b>"+T("Nochmal anschauen:","Look at again:")+"</b> "+miss.map(t=>escapeHtml(GL(t,"t"))).join(" · ")+"<div class='hint' style='margin-top:4px'>"+T("Sie bleiben fällig und kommen in der nächsten Runde zuerst.","They stay due and come first in the next round.")+"</div></div>";
  h+="<p class='hint' style='margin:10px 0 0'>"+(due?T("Noch fällig: "+due,"Still due: "+due):T("Alles Fällige erledigt ✓","All due terms done ✓"))+"</p></div>";
  h+="<div class='glbtns2'><button class='btn ghost' id='glExit'>"+T("Fertig","Done")+"</button><button class='btn' id='glGo'>"+T("Noch eine Runde ("+p.size+")","Another round ("+p.size+")")+"</button></div>";
  return h;
}
function glCardHtml(){
  const g=glStudy, it=g.queue[g.pos], t=it.t, st=glStat(t.t), rev=g.revealed, back=it.ans!==null;
  const termHtml="<div class='glcardterm'><span class='refbadge "+glBadgeClass(t.r)+"'>"+escapeHtml(t.r||"–")+"</span> "+escapeHtml(GL(t,"t"))+"</div>";
  const extras=(GL(t,"ex")?"<div class='glex'><b>"+T("Beispiel","Example")+":</b> "+escapeHtml(GL(t,"ex"))+"</div>":"")+
    "<div class='glmerke'><b>"+T("Merke","Remember")+":</b> "+escapeHtml(GL(t,"m"))+"</div>"+(t.lz?"<div class='glhintline hint'>"+lzLink("LZ "+t.lz)+"</div>":"");
  let h="<div class='card glcard'>";
  h+="<div class='glprog'>"+T("Karte","Card")+" "+(g.pos+1)+" / "+g.queue.length+" · Box "+(st.box||0)+"/5"+(it.rep?" · <span class='glrep'>🔁 "+T("Wiederholung","Repeat")+"</span>":"")+"</div>";
  if(g.dir==="def"){
    h+="<div class='glask'>"+T("Welcher Begriff ist gemeint?","Which term is meant?")+"</div>";
    h+="<div class='gldef'>"+escapeHtml(rev?GL(t,"d"):glMask(GL(t,"d"),t))+"</div>";
    if(rev) h+="<div class='glanswer'>"+termHtml+"</div>"+extras;
  } else {
    h+=termHtml;
    if(rev) h+="<div class='gldef'>"+escapeHtml(GL(t,"d"))+"</div>"+extras;
    else h+="<div class='glhintline hint'>"+T("Definition im Kopf durchgehen, dann aufdecken.","Recall the definition, then reveal.")+"</div>";
  }
  if(back) h+="<div class='glverdict "+(it.ans?"ok":"no")+"'>"+(it.ans?T("✓ Gewusst","✓ Knew it"):T("✕ Nicht gewusst","✕ Didn't know"))+"</div>";
  h+="</div>";
  if(back) h+="<div class='glbtns'><button class='btn' id='glFwd'>"+T("Weiter →","Next →")+"</button></div>";
  else if(!rev) h+="<div class='glbtns'><button class='btn' id='glReveal'>"+T("Antwort zeigen","Show answer")+"</button></div>";
  else h+="<div class='glbtns2'><button class='btn secondary' id='glBad'>"+T("Nicht gewusst","Didn't know")+"</button><button class='btn' id='glGood'>"+T("Gewusst","Knew it")+"</button></div>";
  h+="<div class='glbtns2'><button class='btn ghost' id='glPrev'"+(g.pos===0?" disabled":"")+">"+T("← Zurück","← Back")+"</button><button class='btn ghost' id='glExit'>"+T("Beenden","Exit")+"</button></div>";
  h+="<p class='hint glkeys'>"+T("Tasten: Leertaste = aufdecken/weiter · 1 = nicht gewusst · 2 = gewusst","Keys: space = reveal/next · 1 = didn't know · 2 = knew it")+"</p>";
  return h;
}
function renderGlossaryStudy(){
  const el=$("#glStudy"); if(!el||!glStudy) return;
  const g=glStudy;
  el.innerHTML = g.phase==="setup" ? glSetupHtml() : g.phase==="done" ? glDoneHtml() : glCardHtml();
  const on=(id,fn)=>{ const b=$("#"+id); if(b) b.onclick=fn; };
  on("glExit", endGlossaryStudy);
  on("glGo", glBeginRound);
  if(g.phase==="setup"){
    $$("#glSize button").forEach(b=>b.onclick=()=>{ const p=glPrefs(); p.size=+b.dataset.v; glSavePrefs(p); renderGlossaryStudy(); });
    $$("#glDir button").forEach(b=>b.onclick=()=>{ const p=glPrefs(); p.dir=b.dataset.v; glSavePrefs(p); renderGlossaryStudy(); });
    $$("#glSetR .chip").forEach(c=>c.onclick=()=>{ const p=glPrefs(), r=c.dataset.r; if(p.r.includes(r)){ if(p.r.length>1) p.r=p.r.filter(x=>x!==r); } else p.r=p.r.concat(r).sort(); glSavePrefs(p); renderGlossaryStudy(); });
  }
  if(g.phase==="card"){
    on("glReveal", ()=>{ g.revealed=true; renderGlossaryStudy(); });
    on("glGood", ()=>glAnswer(true));
    on("glBad", ()=>glAnswer(false));
    on("glFwd", glNext);
    on("glPrev", ()=>{ if(g.pos>0){ g.pos--; g.revealed=true; renderGlossaryStudy(); } });
  }
}
document.addEventListener("keydown", e=>{
  if(!glStudy || glStudy.phase!=="card" || $("#glossary").classList.contains("hidden")) return;
  if(e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  const g=glStudy, it=g.queue[g.pos];
  if(e.key===" "||e.key==="Enter"){ e.preventDefault(); if(it.ans!==null) glNext(); else if(!g.revealed){ g.revealed=true; renderGlossaryStudy(); } }
  else if(g.revealed && it.ans===null && (e.key==="1"||e.key==="2")){ e.preventDefault(); glAnswer(e.key==="2"); }
});

/* --- Concept Map --- */
function cmTier(tag){ return tag.includes("R1")?"r1":(tag.includes("R2")?"r2":"r3"); }
function cmPureR3(tag){ return tag.trim()==="R3"; }
function cmPairKey(a,b){ return [a,b].sort().join("_"); }
function renderConceptMap(){
  const grid=$("#cmGrid"); if(!grid||typeof CMAP==="undefined") return;
  grid.innerHTML="";
  CMAP.chapters.forEach(ch=>{
    const card=document.createElement("div");
    card.className="cm-card"+(ch.num===6?" cm-ch6":"");
    card.innerHTML="<h3>"+ch.num+". "+escapeHtml(LE(ch,"title"))+"</h3><div class='cm-sub'>"+escapeHtml(LE(ch,"sub"))+" · "+ch.lzs.length+" "+T("Lernziele","learning goals")+"</div><div class='cm-chips'></div>";
    const chipsEl=card.querySelector(".cm-chips");
    ch.lzs.forEach(id=>{ const d=CMAP.lz[id]; if(!d) return; const t=cmTier(d.tag);
      const btn=document.createElement("button"); btn.className="cm-chip tier-"+t; btn.dataset.id=id;
      btn.dataset.pure3=cmPureR3(d.tag)?"true":"false"; btn.title=id+" – "+LE(d,"name")+" ("+d.tag+")";
      const sh=CMAP.short&&CMAP.short[id]; btn.innerHTML="<span class='cm-num'>"+id+"</span>"+(sh?"<span class='cm-short'>"+escapeHtml(LANG==="en"?sh[1]:sh[0])+"</span>":""); btn.onclick=()=>cmSelect(id); chipsEl.appendChild(btn); });
    grid.appendChild(card);
  });
  const tog=$("#cmR3toggle"); if(tog&&tog.checked) cmToggleR3(true);
  cmReset();
}
function cmSelect(id){
  const d=CMAP.lz[id]; if(!d) return;
  const related=new Set(d.related||[]);
  Object.entries(CMAP.lz).forEach(([oid,od])=>{ if((od.related||[]).includes(id)) related.add(oid); });
  document.querySelectorAll("#cmGrid .cm-chip").forEach(c=>{ c.classList.remove("selected","related","dimmed");
    const cid=c.dataset.id; if(cid===id)c.classList.add("selected"); else if(related.has(cid))c.classList.add("related"); else c.classList.add("dimmed"); });
  const reasonOf=r=>{ const k=cmPairKey(id,r); return (LANG==="en"&&CMAP.reasons_en&&CMAP.reasons_en[k])?CMAP.reasons_en[k]:(CMAP.reasons[k]||""); };
  const relHtml = related.size
    ? "<div class='cm-drel-label'>"+T("Verwandt mit","Related to")+"</div><div class='cm-drel-list'>"+[...related].map(r=>"<div class='cm-drel-row'><button onclick=\"cmSelect('"+r+"')\">"+r+"</button><span>"+escapeHtml(reasonOf(r))+"</span></div>").join("")+"</div>"
    : "<div class='cm-drel-label'>"+T("Keine direkten Verknüpfungen hinterlegt.","No direct links recorded.")+"</div>";
  $("#cmDetail").innerHTML =
    "<div class='cm-dtitle'><span class='cm-dcode'>"+id+"</span><span class='cm-dname'>"+escapeHtml(LE(d,"name"))+"</span>"+
    "<span class='cm-dtag refbadge "+cmTier(d.tag)+"'>"+escapeHtml(d.tag)+"</span>"+
    "<button class='cm-reset' onclick='cmReset()'>"+T("✕ Zurücksetzen","✕ Reset")+"</button></div>"+
    "<div class='cm-ddesc'>"+escapeHtml(LE(d,"desc"))+"</div>"+
    "<button class='btn secondary' style='margin:2px 0 10px' onclick=\"openReference('"+id+"','cm')\">"+T("📖 Im Lernstoff öffnen","📖 Open in study material")+"</button>"+
    relHtml;
}
function cmReset(){
  document.querySelectorAll("#cmGrid .cm-chip").forEach(c=>c.classList.remove("selected","related","dimmed"));
  const dt=$("#cmDetail"); if(dt) dt.innerHTML="<div class='cm-placeholder'>"+t("cm.placeholder")+"</div>";
}
function cmToggleR3(only){ document.querySelectorAll('#cmGrid .cm-chip[data-pure3="true"]').forEach(c=>{ c.style.display=only?"none":""; }); }
