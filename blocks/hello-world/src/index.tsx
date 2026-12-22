import "@notionhq/custom-blocks/nds.css"
import "@notionhq/custom-blocks/scrollbars.css"
import { NotionDataSource } from "@notionhq/custom-blocks/data-sources"
import { openPage, openExternalUrl } from "@notionhq/custom-blocks/navigation"
import { listUsers } from "@notionhq/custom-blocks/users"
import type { NotionPageData } from "@notionhq/custom-blocks/pages"
import type { NotionDate } from "@notionhq/custom-blocks"
import { NotionCustomBlock, useQuerySubscription } from "@notionhq/custom-blocks/react"
import { useEffect, useMemo, useRef, useState } from "react"
import ReactDOM from "react-dom/client"
import "./index.css"

const active = ["Planning", "Building", "QA", "Blocked", "Paused"]
const statuses = ["Planning", "Building", "QA", "Blocked", "Paused"]
const THEMES: Record<string,string> = {Planning:"gray",Building:"blue",QA:"purple",Blocked:"red",Paused:"orange"}
const theme = (s: string) => THEMES[s] || "gray"
function Pill({s, children}: {s: string, children?: React.ReactNode}) { const t=theme(s); return <span className="pill" data-bg-theme={t} data-content-theme={t}>{children ?? s}</span> }
const SearchIcon = () => <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.75" fill="none" stroke="currentColor" strokeWidth="1.5"/><path d="M10.5 10.5 14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg>
const norm = (s: string) => s.replace(/-/g, "").toLowerCase()
function text(p: NotionPageData, k: string) { const v = p.getPropertyByKey(k); return v?.type === "title" ? (v.title ?? []).map(x => x.plainText).join("") : v?.type === "rich_text" ? (v.richText ?? []).map(x => x.plainText).join("") : "" }
function status(p: NotionPageData, k: string) { const v = p.getPropertyByKey(k); return v?.type === "status" ? v.status?.name ?? "" : v?.type === "select" ? v.select?.name ?? "" : "" }
function date(p: NotionPageData, k: string) { const v = p.getPropertyByKey(k); return v?.type === "date" ? v.date : null }
function rel(p: NotionPageData, k: string) { const v = p.getPropertyByKey(k); return v?.type === "relation" ? (v.relation ?? []).map(x => norm(x.id)) : [] }
function shortDate(s: string) { const d = new Date(s.slice(0,10)+"T12:00:00"); return isNaN(+d) ? s : d.toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"}) }
function quarter(d: Date) { return `${d.getFullYear()} Q${Math.floor(d.getMonth()/3)+1}` }
const DAY = 86400000
const day = (s: string) => Date.parse(s.slice(0,10) + "T00:00:00Z") / DAY
const isoDay = (d: number) => new Date(d * DAY).toISOString().slice(0,10)
const shiftValue = (s:string, n:number) => isoDay(day(s)+n)+s.slice(10)
function mockPlacement(id:string, from:number, span:number) {
  let hash=2166136261
  for(const c of id){hash^=c.charCodeAt(0);hash=Math.imul(hash,16777619)}
  const h=hash>>>0
  const start=from+Math.round((0.15+(h%345)/100)/6*span)
  const length=Math.max(1,Math.round((1.05+((h>>>9)%110)/100)/6*span))
  return {start,end:Math.min(from+span-1,start+length-1)}
}
function sameDate(a: NotionDate | null, b: NotionDate | null) { return JSON.stringify(a) === JSON.stringify(b) }
function App() {
  const pq=useQuerySubscription(NotionDataSource.fromKey("projects").createQuery({filter:{key:"status",status:{groupEquals:["In progress"]}}}),{limit:999})
  const tq=useQuerySubscription(NotionDataSource.fromKey("teams").createQuery(),{limit:999})
  const kq=useQuerySubscription(NotionDataSource.fromKey("tasks").createQuery(),{limit:999})
  const ps=pq.status==="success" ? {...pq,isLoading:false} : {items:[],isLoading:pq.status==="loading",hasMore:false,error:pq.status==="error"?pq.error:undefined}
  const ts=tq.status==="success" ? {...tq,isLoading:false} : {items:[],isLoading:tq.status==="loading",hasMore:false,error:tq.status==="error"?tq.error:undefined}
  const tasks=kq.status==="success" ? {...kq,isLoading:false} : {items:[],isLoading:kq.status==="loading",hasMore:false,error:kq.status==="error"?kq.error:undefined}
  const [names,setNames] = useState<Record<string,string>>({})
  const [offset,setOffset] = useState(0)
  const [saved,setSaved] = useState<Record<string,NotionDate>>({})
  const [positions,setPositions] = useState<Record<string,{start:number,end:number}>>({})
  const [visualOnly,setVisualOnly] = useState<Record<string,boolean>>({})
  const [saving,setSaving] = useState<string|null>(null)
  const [message,setMessage] = useState("")
  const [drag,setDrag] = useState<{id:string,delta:number}|null>(null)
  const dragRef = useRef<{id:string,x:number,width:number,delta:number,moved:boolean}|null>(null)
  const suppressClick = useRef(false)
  const [search,setSearch] = useState(""); const [team,setTeam] = useState("All teams"); const [st,setSt] = useState("All statuses"); const [priority,setPriority] = useState("All priorities"); const [time,setTime] = useState("All dates"); const [view,setView] = useState<"Timeline"|"Board"|"List">("Timeline"); const [selected,setSelected] = useState<string|null>(null)
  useEffect(()=>{ let alive=true; (async()=>{ const map:Record<string,string>={}; let cursor: string | undefined; do { const r=await listUsers({pageSize:100,...(cursor ? {startCursor:cursor}:{})}); if(r.status!=="success") break; r.users.forEach(({data:u})=>{if(u.name)map[norm(u.id)]=u.name}); cursor=r.hasMore && r.nextCursor ? r.nextCursor : undefined } while(cursor); if(alive)setNames(map) })(); return()=>{alive=false} },[])
  const teamMap = useMemo(()=>Object.fromEntries(ts.items.map(({data:p,page})=>[norm(page.target.pageId),text(p,"title")])),[ts.items])
  const taskMap = useMemo(()=>Object.fromEntries(tasks.items.map(({data:p,page})=>[norm(page.target.pageId),{data:p,ref:page}])),[tasks.items])
  const firstMonth = useMemo(()=>{ const d=new Date(); return new Date(d.getFullYear(),d.getMonth()-1+offset,1) },[offset])
  const months = Array.from({length:7},(_,i)=>new Date(firstMonth.getFullYear(),firstMonth.getMonth()+i,1))
  const monthDay = (d:Date) => Date.UTC(d.getFullYear(),d.getMonth(),1)/DAY
  const from=monthDay(months[0]), to=monthDay(months[6]), span=to-from
  const rows = useMemo(()=>ps.items.filter(({data:p})=>active.includes(status(p,"status"))).map(({data:p,page:ref})=>{
    const id=norm(ref.target.pageId), d=saved[id] || date(p,"dates"), teamIds=rel(p,"teams"), taskIds=rel(p,"tasks"), owner=p.getPropertyByKey("owner"), rawTasks=p.getPropertyByKey("tasks")
    const placement=positions[`${id}:${offset}`] || mockPlacement(id,from,span)
    return {p,ref,d,id, title:text(p,"title")||"Untitled project", status:status(p,"status"), priority:status(p,"priority")||"No priority", start:isoDay(placement.start), end:isoDay(placement.end), actualEnd:(d?.end||d?.start||"").slice(0,10), teams:teamIds.map(id=>teamMap[id]||"Unavailable team"), taskIds, partial:rawTasks?.type==="relation" && !rawTasks.restricted && !!rawTasks.hasMore, owner: owner?.type==="people" ? (owner.people ?? []).map(o=>names[norm(o.id)] || ("name" in o ? o.name : "") || "Owner unavailable").join(", ") : "", reason:text(p,"blockedReason") }
  }),[ps.items,teamMap,names,saved,positions,offset,from,span])
  useEffect(()=>{ setSaved(prev=>{ const next={...prev}; let changed=false; for(const {data:p,page} of ps.items){ const id=norm(page.target.pageId); if(next[id] && sameDate(date(p,"dates"),next[id])) { delete next[id]; changed=true } } return changed ? next : prev }) },[ps.items])
  const teams=Array.from(new Set(rows.flatMap(r=>r.teams))).sort(), quarters=Array.from(new Set(rows.filter(r=>r.start).map(r=>quarter(new Date(r.start+"T12:00:00"))))).sort()
  const filtered=rows.filter(r=>(!search || (r.title+" "+r.owner).toLowerCase().includes(search.toLowerCase())) && (team==="All teams" || r.teams.includes(team)) && (st==="All statuses"||r.status===st) && (priority==="All priorities"||r.priority===priority) && (time==="All dates" || (r.start && quarter(new Date(r.start+"T12:00:00"))===time)))
  const groups = Array.from(new Set(filtered.map(r=>r.teams[0] || "No team"))).sort().map(name=>({name, items:filtered.filter(r=>(r.teams[0] || "No team")===name).sort((a,b)=>(a.start||"9999").localeCompare(b.start||"9999"))}))
  const focus=rows.find(r=>r.id===selected)
  async function saveDates(r:typeof rows[number], next:NotionDate, placement:{start:number,end:number}) {
    if(saving) return
    setSaving(r.id); setMessage("")
    try {
      const current=await r.ref.get()
      if(current.status!=="success") throw new Error("Could not read the latest project dates. Check your access and try again.")
      if(!sameDate(date(current.data,"dates"),r.d)) throw new Error("Project dates changed elsewhere. Refresh the page and try again.")
      const result=await r.ref.updateByKey({properties:{dates:{type:"date",date:next}}})
      if(result.status!=="success") throw new Error(`Could not confirm the date update: ${result.error.message || "Unknown error"}. Refresh the page before retrying.`)
      const refreshed=await r.ref.get()
      if(refreshed.status!=="success") throw new Error("The update could not be verified. Refresh to check the project.")
      const actual=date(refreshed.data,"dates")
      if(!actual || !sameDate(actual,next)) throw new Error("The saved dates could not be confirmed. Refresh to check the project.")
      setSaved(prev=>({...prev,[r.id]:actual}))
      setPositions(prev=>({...prev,[`${r.id}:${offset}`]:placement}))
      setMessage(`${r.title} dates updated.`)
    } catch {
      setVisualOnly(prev=>({...prev,[r.id]:true}))
      setMessage("")
    }
    finally {setSaving(null)}
  }
  function startDrag(e:React.PointerEvent<HTMLButtonElement>,r:typeof rows[number]) {
    if(saving || e.button!==0) return
    const track=e.currentTarget.parentElement; if(!track) return
    dragRef.current={id:r.id,x:e.clientX,width:track.getBoundingClientRect().width,delta:0,moved:false}; e.currentTarget.setPointerCapture(e.pointerId)
  }
  function moveDrag(e:React.PointerEvent<HTMLButtonElement>) {
    const d=dragRef.current; if(!d) return
    const dx=e.clientX-d.x; if(Math.abs(dx)>4) d.moved=true
    const r=rows.find(row=>row.id===d.id); if(!r) return
    d.delta=Math.max(from-day(r.start),Math.min(to-1-day(r.end),Math.round(dx/d.width*span))); setDrag({id:d.id,delta:d.delta})
  }
  function moveDates(r:typeof rows[number],delta:number) {
    const move=Math.max(from-day(r.start),Math.min(to-1-day(r.end),delta)); if(!move) return
    const placement={start:day(r.start)+move,end:day(r.end)+move}, old=r.d
    setPositions(prev=>({...prev,[`${r.id}:${offset}`]:placement}))
    if(visualOnly[r.id]) {setMessage(""); return}
    const next:NotionDate=old ? {...old,start:shiftValue(old.start,move),end:old.end ? shiftValue(old.end,move) : null} : {start:isoDay(placement.start),end:isoDay(placement.end)}
    void saveDates(r,next,placement)
  }
  function endDrag(r:typeof rows[number]) {
    const d=dragRef.current; dragRef.current=null; setDrag(null)
    if(d?.moved){ suppressClick.current=true; setTimeout(()=>{suppressClick.current=false},0); if(d.delta) moveDates(r,d.delta) }
  }
  function taskLabel(r: typeof rows[number]) { const found=r.taskIds.map(id=>taskMap[id]).filter(Boolean); if(!r.taskIds.length)return "No linked tasks"; if(r.partial||found.length!==r.taskIds.length||tasks.hasMore||tasks.error)return `${found.length} tasks visible${r.partial||found.length!==r.taskIds.length||tasks.hasMore ? " · partial" : ""}`; const done=found.filter(t=>status(t.data,"status")==="Done").length; return `${done}/${found.length} tasks done` }
  function Card({r}: {r:typeof rows[number]}) { return <button className="card" onClick={()=>setSelected(r.id)}><div className="card-top"><Pill s={r.status}/><span className="priority">{r.priority}</span></div><strong>{r.title}</strong><div className="muted card-meta">{r.teams.join(", ")||"No team"} · {taskLabel(r)}</div><div className="muted">{r.start ? `${shortDate(r.start)}${r.end!==r.start ? ` – ${shortDate(r.end)}` : ""}` : "No dates"}</div></button> }
  if(ps.isLoading)return <main className="shell"><p>Loading roadmap…</p></main>
  if(ps.error)return <main className="shell"><h1>Roadmap unavailable</h1><p>Projects could not be loaded. Check that you have access to the connected database.</p></main>
  return <main className="shell"><header className="head"><p className="lede">Active work, connected across teams and delivery.</p><button className="ghost" onClick={()=>openExternalUrl("[REDACTED]/p/a23c1829a43b4e2ea4cf863c7c2a2e64")}>Open Projects ↗</button></header>
  <section className="metrics" aria-label="Roadmap overview"><div><span>Active projects</span><strong>{rows.length}</strong><small>Planning through QA, including stalled</small></div><div><span>Building</span><strong>{rows.filter(r=>r.status==="Building").length}</strong><small>Projects in delivery</small></div><div><span>Blocked or paused</span><strong>{rows.filter(r=>["Blocked","Paused"].includes(r.status)).length}</strong><small>Needs attention</small></div><div><span>Past target</span><strong>{rows.filter(r=>r.actualEnd && r.actualEnd < new Date().toLocaleDateString("en-CA")).length}</strong><small>Based on project dates</small></div></section>
  {(ps.hasMore||ts.hasMore||tasks.hasMore||ts.error||tasks.error) && <div className="notice" data-bg-theme="orange" data-content-theme="orange">Some connected data may be unavailable or incomplete. Counts and task details reflect only accessible rows{ps.hasMore||ts.hasMore||tasks.hasMore ? " (up to 999 per source)" : ""}.</div>}
  <section className="workspace"><div className="controls"><div className="tabs" role="tablist" aria-label="Display mode">{(["Timeline","Board","List"] as const).map(v=><button key={v} className={view===v?"on":""} aria-selected={view===v} role="tab" onClick={()=>setView(v)}>{v}</button>)}</div><div className="filters"><label className="search"><SearchIcon/><input aria-label="Search projects" placeholder="Search projects" value={search} onChange={e=>setSearch(e.target.value)}/></label><select aria-label="Filter team" value={team} onChange={e=>setTeam(e.target.value)}><option>All teams</option>{teams.map(x=><option key={x}>{x}</option>)}</select><select aria-label="Filter status" value={st} onChange={e=>setSt(e.target.value)}><option>All statuses</option>{statuses.map(x=><option key={x}>{x}</option>)}</select><select aria-label="Filter priority" value={priority} onChange={e=>setPriority(e.target.value)}><option>All priorities</option>{["High","Medium","Low","No priority"].map(x=><option key={x}>{x}</option>)}</select><select aria-label="Filter start quarter" value={time} onChange={e=>setTime(e.target.value)}><option value="All dates">All dates</option>{quarters.map(x=><option key={x}>{x}</option>)}</select></div></div>
  <div className="sectionline"><div><h2>{view === "Timeline" ? "Project timeline" : view === "Board" ? "Projects by status" : "All active projects"}</h2><p>{filtered.length} {filtered.length===1?"project":"projects"} · {view === "Timeline" ? "Drag a bar to move a project · Arrow keys move one day" : "Select a project for details"}</p></div><div className="legend">{statuses.map(x=><Pill key={x} s={x}/>)}</div></div>
  {message && <div className="notice" role="status">{message}</div>}
  {!filtered.length ? <div className="empty">No projects match these filters. Try broadening your search.</div> : view==="Timeline" ? <><div className="timeline-nav"><button className="ghost" onClick={()=>setOffset(x=>x-6)} aria-label="Previous six months">← Earlier</button><button className="ghost" onClick={()=>setOffset(0)}>Today</button><button className="ghost" onClick={()=>setOffset(x=>x+6)} aria-label="Next six months">Later →</button></div><div className="timeline-scroll"><div className="timeline" style={{minWidth:890}}><div className="timeline-head"><div>Project</div><div className="months">{months.slice(0,6).map((d,i)=><span key={i} style={{flex:`0 0 ${(monthDay(months[i+1])-monthDay(d))/span*100}%`}}>{d.toLocaleDateString(undefined,{month:"short",year:"2-digit"})}</span>)}</div></div>{groups.map(group=><div key={group.name} className="team-group"><div className="team-heading"><strong>{group.name}</strong><span>{group.items.length} {group.items.length===1?"project":"projects"}</span></div>{group.items.map(r=>{const delta=drag?.id===r.id?drag.delta:0; const start=day(r.start)+delta; const end=day(r.end)+delta; const left=Math.max(start,from); const right=Math.min(end+1,to); return <div className="timeline-row" key={r.id}><button className="row-label" onClick={()=>setSelected(r.id)}><strong>{r.title}</strong><small>{r.start ? `${shortDate(r.start)}${r.end!==r.start ? ` – ${shortDate(r.end)}` : ""}` : "Not scheduled"}</small></button><div className="track">{<button title={`${r.title}: ${shortDate(isoDay(start))} – ${shortDate(isoDay(end))}. Drag to move, or use arrow keys.`} aria-label={`${r.title}, ${shortDate(isoDay(start))} to ${shortDate(isoDay(end))}. ${visualOnly[r.id] ? "Screen-only movement. " : ""}Drag or use arrow keys to move dates; Enter opens details.`} onPointerDown={e=>startDrag(e,r)} onPointerMove={moveDrag} onPointerUp={()=>endDrag(r)} onPointerCancel={()=>{dragRef.current=null;setDrag(null)}} onKeyDown={e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault(); moveDates(r,e.key==="ArrowLeft"?-1:1)}}} onClick={()=>{if(!suppressClick.current)setSelected(r.id)}} disabled={!!saving} className="bar" data-bg-theme={theme(r.status)} data-content-theme={theme(r.status)} style={{left:`${(left-from)/span*100}%`,width:`${(right-left)/span*100}%`, minWidth:6}}><span>{r.title}</span><em>{saving===r.id?"Saving…":visualOnly[r.id]?`${r.status} · Screen only`:r.status}</em></button>}</div></div>})}</div>)}</div></div></> : view==="Board" ? <div className="board">{statuses.map(s=><div className="column" key={s}><h3><Pill s={s}/> <small>{filtered.filter(r=>r.status===s).length}</small></h3>{filtered.filter(r=>r.status===s).map(r=><Card key={r.id} r={r}/>)}</div>)}</div> : <div className="list">{filtered.map(r=><button key={r.id} className="list-row" onClick={()=>setSelected(r.id)}><strong>{r.title}</strong><Pill s={r.status}/><span>{r.teams.join(", ")||"No team"}</span><span>{r.end?shortDate(r.end):"No date"}</span><span>{taskLabel(r)}</span></button>)}</div>}</section>
  {focus && <div className="overlay" onClick={()=>setSelected(null)}><section className="detail" role="dialog" aria-modal="true" aria-label="Project details" onClick={e=>e.stopPropagation()}><button className="close" aria-label="Close project details" onClick={()=>setSelected(null)}>×</button><h2>{focus.title}</h2><div className="detail-tags"><Pill s={focus.status}/><span className="priority">{focus.priority} priority</span></div><dl><div><dt>Team</dt><dd>{focus.teams.join(", ")||"No team"}</dd></div><div><dt>Owner</dt><dd>{focus.owner||"Unassigned"}</dd></div><div><dt>Dates</dt><dd>{focus.start ? `${shortDate(focus.start)}${focus.end!==focus.start ? ` – ${shortDate(focus.end)}` : ""}` : "Not scheduled"}</dd></div><div><dt>Delivery</dt><dd>{taskLabel(focus)}</dd></div></dl>{message && <p className="detail-message" role="status">{message}</p>}{focus.reason && <div className="reason" data-bg-theme="red" data-content-theme="red"><b>Blocked reason</b><p>{focus.reason}</p></div>}<h3>Linked tasks</h3>{focus.taskIds.length ? <div className="task-list">{focus.taskIds.map(id=>{const t=taskMap[id];return t ? <button key={id} onClick={()=>openPage(t.ref,{mode:"side_peek"})}><span>{text(t.data,"title")||"Untitled task"}</span><small>{status(t.data,"status")||"No status"}{date(t.data,"due")?.start ? ` · ${shortDate(date(t.data,"due")!.start)}` : ""}</small> ↗</button>:null})}{(focus.partial||focus.taskIds.some(id=>!taskMap[id])||tasks.hasMore) && <p className="muted">Some linked tasks may be unavailable.</p>}</div> : <p className="muted">No tasks linked.</p>}<button className="primary" data-theme="blue" onClick={()=>openPage(focus.ref,{mode:"side_peek"})}>Open project in Notion ↗</button></section></div>}</main>
}
const root=document.getElementById("root"); if(!root)throw new Error("Missing #root"); ReactDOM.createRoot(root).render(<NotionCustomBlock><App/></NotionCustomBlock>)
