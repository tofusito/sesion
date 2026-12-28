import {useEffect,useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {ArrowRight,Check,ChevronsRight,CircleHelp,Minus,RefreshCw,Search,TriangleAlert} from 'lucide-react'
import {AnimatePresence,motion,MotionConfig} from 'motion/react'
import {ago,plural,size,subtitles,sum,type Catalog,type Item} from './api'
import {Detail} from './detail'
import {Disk} from './disk'
import {Poster} from './poster'
import {Room} from './room'
import './style.css'

const kinds=['Películas','Series']
const marks={ok:Check,doubt:CircleHelp,off:TriangleAlert,none:Minus}
const same=(a:Item,b:Item)=>a.title===b.title&&a.files===b.files&&a.size===b.size

function Card({x,recent,selecting,chosen,away,open}:{x:Item,recent:boolean,selecting:boolean,chosen:boolean,away:boolean,open:()=>void}){
 return <motion.li layout="position" initial={false} exit={{opacity:0,scale:.82}} transition={{layout:{type:'spring',duration:.5,bounce:.1},duration:.22}}>
  <button className="card" data-key={x.key} aria-pressed={selecting?chosen:undefined} onClick={open}>
   <span className="art" data-art={x.key} style={{visibility:away?'hidden':'visible'}}>
    <Poster x={x}/>
    {selecting&&<span className="tick" aria-hidden>{chosen&&<Check/>}</span>}
   </span>
   <b>{x.title}</b>
   <span className="meta"><strong>{size(x.size)}</strong> {recent&&x.added?ago(x.added):x.year}</span>
   <span className="subs">{(['es','zh'] as const).map(language=>{
    const s=subtitles(x,language),Mark=marks[s.level]
    return <span key={language} data-level={s.level}><Mark aria-hidden/><span aria-hidden>{s.short}</span><span className="sr-only">{[s.kind,s.state].filter(Boolean).join(', ')}. </span></span>
   })}</span>
   {x.jelly<x.files&&<span className="flag"><TriangleAlert aria-hidden/>{x.jelly?'Incompleto en Jellyfin':'Aún no en Jellyfin'}</span>}
   {x.missing>0&&<span className="flag"><TriangleAlert aria-hidden/>Faltan archivos</span>}
  </button>
 </motion.li>
}

function App(){
 const [catalog,update]=useState<Catalog>(),[error,fail]=useState(false),[tab,filter]=useState(0),[search,find]=useState(''),[sort,order]=useState(0)
 const [opened,open]=useState<Item>(),[picked,pick]=useState<Item[]|null>(null),[reviewing,setReviewing]=useState<Item[]>()
 // Server-verified removals: `held` stays on screen until its sheet closes, `hidden` leaves before the next catalog.
 const [held,hold]=useState<Item[]>([]),[hidden,hide]=useState<string[]>([])
 const busy=useRef(false),sheet=useRef(false),heading=useRef<HTMLHeadingElement>(null)
 sheet.current=!!opened||!!reviewing

 useEffect(()=>{
  let pending=false,active=true
  async function load(){
   if(pending)return
   pending=true
   try{
    const r=await fetch('/catalog.json',{cache:'no-store',redirect:'error'})
    if(!r.ok)throw Error()
    const data:Catalog=await r.json()
    if(!Array.isArray(data.items)||Date.now()-data.at*1000>600000)throw Error()
    if(!active)return
    update(data);fail(false)
    hide(old=>{
     const remaining=old.filter(key=>data.items.some(x=>x.key===key))
     return remaining.length===old.length?old:remaining
    })
   }catch{if(!active)return;fail(true);update(undefined);hold([]);if(!busy.current)open(undefined)}
   finally{pending=false}
  }
  load()
  const timer=setInterval(load,90000)
  const fast=hidden.length?setInterval(load,1000):undefined
  const stop=setTimeout(()=>clearInterval(fast),15000)
  return()=>{active=false;clearInterval(timer);clearInterval(fast);clearTimeout(stop)}
 },[hidden])
 useEffect(()=>{if(catalog&&!catalog.cleanup)pick(null)},[catalog])

 const all=catalog?[...catalog.items,...held.filter(h=>!catalog.items.some(x=>x.key===h.key))]:[]
 const items=all.filter(x=>!hidden.includes(x.key)&&(!tab||Number(x.series)===tab-1)&&x.title.toLocaleLowerCase('es').includes(search.trim().toLocaleLowerCase('es')))
 items.sort((a,b)=>sort===0?b.size-a.size:sort===1?a.title.localeCompare(b.title,'es'):sort===3?b.added-a.added:Number(b.year)-Number(a.year))

 // A refresh never edits the selection by itself: differences are shown and the user applies them.
 const stale=picked&&catalog&&!reviewing?picked.filter(p=>{const now=catalog.items.find(x=>x.key===p.key);return!now||!same(now,p)}):[]
 const refresh=()=>pick(old=>old&&old.flatMap(p=>catalog!.items.filter(x=>x.key===p.key)))
 const toggle=(x:Item)=>pick(old=>old&&(old.some(p=>p.key===x.key)?old.filter(p=>p.key!==x.key):[...old,x]))
 function show(tab:number){filter(tab);requestAnimationFrame(()=>{if(heading.current&&heading.current.getBoundingClientRect().top<0)heading.current.scrollIntoView()})}
 function leave(keys:string[]){
  if(!keys.length)return
  // Let the sheet finish and the poster land before the cards close the gap.
  setTimeout(()=>{
   hide(old=>[...old,...keys]);hold(old=>old.filter(x=>!keys.includes(x.key)))
   requestAnimationFrame(()=>{if(!sheet.current)heading.current?.focus({preventScroll:true})})
  },180)
 }
 const chosen=picked?[0,1].flatMap(kind=>[...picked].filter(x=>Number(x.series)===kind).sort((a,b)=>b.size-a.size)):[]

 const cards=(group:Item[])=><AnimatePresence mode="popLayout" initial={false}>{group.map(x=><Card key={x.key} x={x} recent={sort===3} away={opened?.key===x.key}
  selecting={!!picked} chosen={!!picked?.some(p=>p.key===x.key)} open={()=>picked?toggle(x):open(x)}/>)}</AnimatePresence>

 return <MotionConfig reducedMotion="user">
  <header>
   <b className="brand"><ChevronsRight aria-hidden/>sesión</b>
   <p>{catalog?.demo&&<em>Simulación</em>}{catalog&&!catalog.cleanup&&<em>Solo lectura</em>}<span>Biblioteca{catalog&&' · '+new Date(catalog.at*1000).toLocaleTimeString('es-ES',{hour:'2-digit',minute:'2-digit'})}</span></p>
  </header>
  <h1 className="sr-only">Biblioteca en casa</h1>
  {catalog?<main>
   <section className="disk" aria-label="Espacio en el disco">
    <Disk catalog={catalog} updating={[...hidden,...held.map(x=>x.key)].some(k=>catalog.items.some(x=>x.key===k))} tab={tab} filter={show}/>
   </section>
   <nav aria-label="Filtros">
    <div className="segmented" role="group" aria-label="Tipo">{['Todo',...kinds].map((name,i)=><button key={name} aria-pressed={tab===i} onClick={()=>filter(i)}>{name}</button>)}</div>
    {catalog.cleanup&&<button className="room" aria-pressed={!!picked} onClick={()=>pick(picked?null:[])}>Hacer hueco</button>}
    <label className="search"><Search aria-hidden/><input type="search" aria-label="Buscar título" placeholder="Buscar" value={search} onChange={e=>find(e.target.value)}/></label>
    <select aria-label="Orden" value={sort} onChange={e=>order(Number(e.target.value))}><option value={0}>Más espacio</option><option value={1}>Título A–Z</option><option value={3}>Más recientes</option><option value={2}>Año de estreno</option></select>
   </nav>
   <h2 className="sr-only" ref={heading} tabIndex={-1}>Títulos</h2>
   {!items.length&&<p role="status" className="empty">{all.length?'No hay títulos que coincidan.':'La biblioteca está vacía.'}</p>}
   {kinds.map((label,i)=>{
    const group=items.filter(x=>Number(x.series)===i)
    return group.length?<section key={label} className="kind" aria-label={label}>
     <div className="title"><h2>{label}</h2><p>{plural(group.length,'título','títulos')} · {size(sum(group))}</p>
      {!tab&&<button aria-label={'Ver todas las '+label.toLowerCase()} onClick={()=>show(i+1)}>Ver todas<ArrowRight aria-hidden/></button>}</div>
     <ul className={tab?'grid':'shelf'} key={tab}>{cards(group)}</ul>
    </section>:null
   })}
  </main>:error?<div role="alert" className="empty">No se pudo actualizar la biblioteca. <button onClick={()=>location.reload()}><RefreshCw aria-hidden/>Reintentar</button></div>:<p className="empty" role="status">Cargando la biblioteca…</p>}

  <AnimatePresence>{picked&&<motion.aside className="actionbar" aria-label="Selección" initial={{y:'110%'}} animate={{y:0}} exit={{y:'110%'}} transition={{duration:.26,ease:[.22,1,.36,1]}}>
   {stale.length>0&&<p className="flag" role="status">La biblioteca ha cambiado: {stale.map(x=>x.title).join(', ')}. <button onClick={refresh}>Actualizar selección</button></p>}
   <div>
    <p role="status">{picked.length?<><strong>{plural(picked.length,'título','títulos')}</strong><span>ocupan {size(sum(picked))}</span></>:<><strong>Elige títulos</strong><span>Toca las carátulas</span></>}</p>
    <button onClick={()=>pick(null)}>Cancelar</button>
    <button className="primary" disabled={!picked.length||!catalog||stale.length>0} onClick={()=>setReviewing(chosen)}>Revisar</button>
   </div>
  </motion.aside>}</AnimatePresence>

  {opened&&<Detail key={opened.key} x={opened} cleanup={catalog?.cleanup} demo={catalog?.demo}
   busyChange={value=>{busy.current=value}} removed={()=>hold(old=>[...old,opened])}
   closed={()=>{
    const key=opened.key,done=held.some(x=>x.key===key)
    open(undefined)
    requestAnimationFrame(()=>document.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`)?.focus({preventScroll:true}))
    if(done)leave([key])
   }}/>}
  {reviewing&&<Room items={reviewing} demo={catalog?.demo} removed={x=>hold(old=>[...old,x])}
   closed={started=>{
    setReviewing(undefined)
    if(!started)return
    pick(null);leave(held.map(x=>x.key))
   }}/>}
 </MotionConfig>
}
createRoot(document.getElementById('root')!).render(<App/>)
