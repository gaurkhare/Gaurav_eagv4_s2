const C={grey:"#bdc1c6",blue:"#8ab4f8",red:"#f28b82",yellow:"#fdd663",green:"#81c995",pink:"#ff8bcb",purple:"#c58af9",cyan:"#78d9ec",orange:"#fcad70"};
const firstSeen=new Map(); let first=true;
async function draw(){
  const wins=await chrome.windows.getAll({populate:true,windowTypes:["normal"]});
  const groups=new Map((await chrome.tabGroups.query({})).map(g=>[g.id,g]));
  const out=document.getElementById("out"); out.replaceChildren();
  let n=0;
  for(const w of wins){
    const tabs=w.tabs.filter(t=>/^https?:/.test(t.pendingUrl||t.url));
    if(!tabs.length) continue;
    n++;
    const div=document.createElement("div"); if(!firstSeen.has(w.id)) firstSeen.set(w.id, first?0:Date.now()); div.className="win"+(Date.now()-firstSeen.get(w.id)<3500?" new":"");
    const gs=new Set(tabs.map(t=>t.groupId).filter(g=>g!==-1));
    div.innerHTML=`<div class="wh"><b>Window ${n}</b><span>${tabs.length} tabs · ${gs.size} groups · ${tabs.filter(t=>t.pinned).length} pinned</span></div>`;
    const strip=document.createElement("div"); strip.className="strip";
    let last=null;
    for(const t of tabs){
      if(t.groupId!==-1&&t.groupId!==last){const g=groups.get(t.groupId);const l=document.createElement("span");l.className="glabel";l.style.background=C[g?.color]||"#bdc1c6";l.textContent=g?.title||"group";strip.append(l);}
      last=t.groupId;
      const e=document.createElement("span"); e.className="tab"+(t.pinned?" pin":""); e.textContent=t.title||t.url;
      if(t.groupId!==-1){const g=groups.get(t.groupId); e.style.borderBottomColor=C[g?.color]||"#bdc1c6";}
      strip.append(e);
    }
    div.append(strip); out.append(div);
  }
  if(!n){const p=document.createElement("p");p.className="empty";p.textContent="No windows with web pages open.";out.append(p);}
  first=false;
}
draw(); setInterval(draw,300);
