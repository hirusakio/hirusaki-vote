let rooms=[];
let selected=null,selectedCell=null,season=30,loadedSeason=null,loadVersion=0;
const dataCache=new Map(),seasonState=new Map(),roomIndex=new Map(),answerIndex=new Map(),cellIndex=new Map(),rowLabels=new Map();
const activeDiv=new Set([1,2]),activeWeeks=new Set(),activePoints=new Set([2,3,4]),activeTypes=new Set(["text","image","fill"]);
const byId=id=>roomIndex.get(id);
const weekOf=id=>{const r=byId(id);return r.seasonWeek??(season===30?(r.week??9)-8:Math.floor((id-52)/6)+1)};
const promptType=r=>r.imageUrl?"image":r.prompt.includes("○○○")?"fill":"text";
const pointClass=p=>p===4?"p4":p===3?"p3":p===2?"p2":"empty",fmt=x=>Math.round(x*100)+"%";
function saveSeason(){if(loadedSeason!==null)seasonState.set(loadedSeason,{selected,selectedCell,weeks:[...activeWeeks]})}
async function loadSeason(next){
 saveSeason();season=next;const version=++loadVersion;
 document.querySelectorAll("[data-season]").forEach(b=>{const on=+b.dataset.season===season;b.setAttribute("aria-selected",on);b.tabIndex=on?0:-1});
 document.getElementById("tmd-results").setAttribute("aria-labelledby","season-"+season);
 document.getElementById("tmd-results").setAttribute("aria-busy","true");
 document.getElementById("dTitle").textContent="読み込み中…";
 document.getElementById("prev").disabled=true;document.getElementById("next").disabled=true;
 document.getElementById("heat").replaceChildren();document.querySelector(".scroll").scrollLeft=0;document.getElementById("dVotes").replaceChildren();
 document.getElementById("week-filters").replaceChildren();
 document.getElementById("dPrompt").textContent="";document.getElementById("dImg").style.display="none";
 for(const id of ["sCount","s25","s50","dDiv","dCount","dSub"])document.getElementById(id).textContent="";
 try{
  if(!dataCache.has(next))dataCache.set(next,fetch(`tmd-s${next}.json`).then(r=>{if(!r.ok)throw Error(r.status);return r.json()}).catch(e=>{dataCache.delete(next);throw e}));
  const data=await dataCache.get(next);if(version!==loadVersion)return;
  rooms=data;roomIndex.clear();answerIndex.clear();
  rooms.forEach(r=>{roomIndex.set(r.id,r);answerIndex.set(r.id,new Map((r.answers||[]).map(a=>[a.displayRank,a])))});
  const state=seasonState.get(next),weeks=[...new Set(rooms.map(r=>weekOf(r.id)))];
  activeWeeks.clear();(state?.weeks||weeks).forEach(w=>activeWeeks.add(w));
  selected=state?.selected??rooms[0].id;selectedCell=state?.selectedCell??null;loadedSeason=next;
  const controls=document.getElementById("week-filters");
  weeks.forEach(w=>{const b=document.createElement("button");b.className="toggle"+(activeWeeks.has(w)?" active":"");b.dataset.week=w;b.textContent=`第${w}週`;controls.appendChild(b)});
  bindFilter("[data-week]",activeWeeks,weeks,"week");render();
 }catch(e){if(version!==loadVersion)return;loadedSeason=null;rooms=[];document.getElementById("dTitle").textContent="読み込めませんでした";const b=document.createElement("button");b.className="toggle";b.textContent="再読み込み";b.onclick=()=>loadSeason(next);document.getElementById("dVotes").appendChild(b);console.error(e)}
 finally{if(version===loadVersion)document.getElementById("tmd-results").setAttribute("aria-busy","false")}
}
window.activateTenmondai=()=>{if(loadedSeason===null)loadSeason(season)};
[...document.querySelectorAll("[data-season]")].forEach((b,_,buttons)=>{b.onclick=()=>{if(season!==+b.dataset.season||loadedSeason===null)loadSeason(+b.dataset.season)};b.onkeydown=e=>{if(!["ArrowLeft","ArrowRight","Home","End"].includes(e.key))return;e.preventDefault();const target=e.key==="Home"?buttons[0]:e.key==="End"?buttons[buttons.length-1]:buttons.find(x=>x!==b);target.click();target.focus()}});
function filteredVotes(){return rooms.filter(r=>activeDiv.has(r.division)&&activeWeeks.has(weekOf(r.id))&&activeTypes.has(promptType(r))).flatMap(r=>r.votes.filter(v=>activePoints.has(v.points)).map(v=>({...v,room:r})));}
function renderStats(){const v=filteredVotes(),n=v.length;document.getElementById("sCount").textContent=n;if(!n){["s25","s50"].forEach(id=>document.getElementById(id).textContent="-");return;}document.getElementById("s25").textContent=fmt(v.filter(x=>x.rawRank/x.room.submissions<=.25).length/n);document.getElementById("s50").textContent=fmt(v.filter(x=>x.rawRank/x.room.submissions<=.5).length/n);}
function renderHeat(){
 const columns=Math.max(40,...rooms.map(r=>r.submissions)),h=document.getElementById("heat"),fragment=document.createDocumentFragment();
 h.style.setProperty("--columns",columns);cellIndex.clear();rowLabels.clear();
 ["回","部",...Array.from({length:columns},(_,i)=>(i===0||(i+1)%5===0)?i+1:"")].forEach(text=>{const c=document.createElement("div");c.className="cell head";c.textContent=text;fragment.appendChild(c)});
 for(const r of rooms){
  const rowOn=activeDiv.has(r.division)&&activeWeeks.has(weekOf(r.id))&&activeTypes.has(promptType(r)),votes=new Map(r.votes.map(v=>[v.displayRank,v])),labels=[];
  for(const text of [r.label?r.label.replace(/（.*）/,""):r.id,r.division+"部"]){const c=document.createElement("div");c.className="cell lab "+(r.division===1?"div1 ":"")+(!rowOn?"muted-row":"");c.textContent=text;c.dataset.room=r.id;labels.push(c);fragment.appendChild(c)}
  rowLabels.set(r.id,labels);
  for(let rank=1;rank<=columns;rank++){
   const c=document.createElement("div"),v=votes.get(rank),a=answerIndex.get(r.id).get(rank),exists=rank<=r.submissions;
   c.className="cell "+(exists?"answer-cell ":"")+(exists?(rank===r.self?.displayRank?"self":v?pointClass(v.points):"empty"):"void")+((!rowOn||(v&&!activePoints.has(v.points)))?" muted-cell":"");
   c.dataset.room=r.id;if(exists){c.dataset.rank=rank;c.title=a?`${a.isSelf?"自分の回答：":""}${a.author}（${a.rawRank}位）`:""}
   cellIndex.set(r.id+":"+rank,c);fragment.appendChild(c);
  }
 }
 h.replaceChildren(fragment);updateSelection();
}
let selectedNodes=[];
function updateSelection(){
 selectedNodes.forEach(n=>n.classList.remove("selected"));
 selectedNodes=selectedCell?[cellIndex.get(selectedCell.roomId+":"+selectedCell.displayRank)]:rowLabels.get(selected)||[];
 selectedNodes.filter(Boolean).forEach(n=>n.classList.add("selected"));
 const at=rooms.findIndex(r=>r.id===selected);document.getElementById("prev").disabled=at<=0;document.getElementById("next").disabled=at<0||at===rooms.length-1;
}
document.getElementById("heat").onclick=e=>{const c=e.target.closest("[data-room]");if(!c||loadedSeason!==season)return;c.dataset.rank?selectCell(+c.dataset.room,+c.dataset.rank):select(+c.dataset.room)};
function renderDetail(){const r=byId(selected),pts=r.votes.reduce((s,v)=>s+v.points,0),listTitle=document.getElementById("dListTitle");let d=document.getElementById("dDiv");d.textContent=r.division+"部";d.className="pill "+(r.division===1?"div1":"");document.getElementById("dPrompt").textContent=r.prompt;let img=document.getElementById("dImg");if(r.imageUrl){img.src=r.imageUrl;img.style.display="block"}else{img.style.display="none";img.removeAttribute("src")}document.getElementById("dSrc").href=r.source;let box=document.getElementById("dVotes");box.innerHTML="";
if(selectedCell&&selectedCell.roomId===r.id){const a=answerIndex.get(r.id).get(selectedCell.displayRank);if(a){document.getElementById("dTitle").textContent=`${r.label||`第${r.id}回`} ${a.displayRank}位`;const dc=document.getElementById("dCount");dc.textContent=a.rawRank===a.displayRank?"":`実順位 ${a.rawRank}位（同率）`;dc.style.display=a.rawRank===a.displayRank?"none":"inline-flex";document.getElementById("dSub").textContent=`${r.submissions}回答`;listTitle.textContent="選択した回答";let x=document.createElement("div");x.className="vote";const vote=a.votePoints?`<span class="badge ${pointClass(a.votePoints)}">${a.votePoints}点</span>`:"";const self=a.isSelf?`<span class="pill" style="background:var(--self)">自分の回答</span>`:"";const metrics=(a.score!=null&&a.voteRate!=null)?`<span class="rank">${a.score}点｜${a.voteRate.toFixed(2)}</span>`:"";x.innerHTML=`<div class="vote-top">${vote}<span class="rank">${a.displayRank}位</span>${metrics}<span class="author">${esc(a.author)}</span>${self}</div><div class="answer">${formatAnswer(r.prompt,a.answer)}</div>`;box.appendChild(x);return}}
document.getElementById("dTitle").textContent=`${r.label||`第${r.id}回`}`;const dc=document.getElementById("dCount");dc.style.display="inline-flex";dc.textContent=`投票 ${r.votes.length}件 / ${pts}点`;document.getElementById("dSub").textContent=`${r.submissions}回答`;listTitle.textContent="投票先";if(!r.votes.length){let e=document.createElement("div");e.className="box";e.textContent="投票先なし";box.appendChild(e)}for(const v of [...r.votes].sort((a,b)=>a.displayRank-b.displayRank||a.rawRank-b.rawRank||b.points-a.points)){let x=document.createElement("div");x.className="vote";x.innerHTML=`<div class="vote-top"><span class="badge ${pointClass(v.points)}">${v.points}点</span><span class="rank">${v.displayRank}位</span><span class="author">${esc(v.author)}</span><span class="pct">上位${fmt(v.rawRank/r.submissions)}</span></div><div class="answer">${formatAnswer(r.prompt,v.answer)}</div>`;box.appendChild(x)}}
function esc(s){return String(s).replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[m]));}
function cleanAnswer(s){return String(s).replace(/ /g,"")}
function formatAnswer(prompt,answer){const a=cleanAnswer(answer),p=cleanAnswer(prompt);if(!p.includes("○○○"))return esc(a);const parts=p.split("○○○"),pre=parts[0],suf=parts.slice(1).join("○○○");if(a.startsWith(pre)&&(!suf||a.endsWith(suf))){const end=suf?a.length-suf.length:a.length;return esc(pre)+"<strong>"+esc(a.slice(pre.length,end))+"</strong>"+esc(suf)}if(a.startsWith(pre))return esc(pre)+"<strong>"+esc(a.slice(pre.length))+"</strong>";if(suf&&a.endsWith(suf))return "<strong>"+esc(a.slice(0,a.length-suf.length))+"</strong>"+esc(suf);return "<strong>"+esc(a)+"</strong>"}
function select(id){selected=id;selectedCell=null;updateSelection();renderDetail()}function selectCell(id,displayRank){selected=id;selectedCell={roomId:id,displayRank};updateSelection();renderDetail()}function render(){if(loadedSeason!==season)return;renderStats();renderHeat();renderDetail()}
function bindFilter(selector,set,allValues,dataKey){const buttons=[...document.querySelectorAll(selector)],isNumber=allValues.every(v=>typeof v==="number");const read=b=>isNumber?+b.dataset[dataKey]:b.dataset[dataKey];buttons.forEach(b=>b.onclick=()=>{const v=read(b);if(set.size===allValues.length){set.clear();set.add(v)}else if(set.has(v)&&set.size===1){set.clear();allValues.forEach(x=>set.add(x))}else if(set.has(v)){set.delete(v)}else{set.add(v)}buttons.forEach(x=>x.classList.toggle("active",set.has(read(x))));render()})}
bindFilter("[data-div]",activeDiv,[1,2],"div");

bindFilter("[data-point]",activePoints,[2,3,4],"point");
bindFilter("[data-type]",activeTypes,["text","image","fill"],"type");
document.getElementById("prev").onclick=()=>{const at=rooms.findIndex(r=>r.id===selected);if(at>0)select(rooms[at-1].id)};document.getElementById("next").onclick=()=>{const at=rooms.findIndex(r=>r.id===selected);if(at>=0&&at<rooms.length-1)select(rooms[at+1].id)};
