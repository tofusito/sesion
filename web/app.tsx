import {useEffect,useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {Film,RefreshCw,ChevronsRight,ShieldCheck} from 'lucide-react'
import {motion,useReducedMotion} from 'motion/react'
import './style.css'

type Item={key:string,title:string,series:boolean,year:number|string,art:string|null,quality:string[],size:number,files:number,missing:number,linked:number,shared:number,jelly:number,requests:number,torrents:number}
type Catalog={items:Item[],at:number,free:number,total:number}
const size=(n:number)=>new Intl.NumberFormat('es-ES',{maximumFractionDigits:1}).format(n/1e9)+' GB'
const info=(x:Item)=>[x.series?'Serie':'Película',x.year,...x.quality].filter(Boolean).join(' · ')
const art=(x:Item)=>x.art?<img alt="" src={'data:image/jpeg;base64,'+x.art}/>:<div className="placeholder"><Film/></div>

function Detail({x,close}:{x:Item,close:()=>void}){
 const ref=useRef<HTMLDialogElement>(null)
 const [review,set]=useState(false)
 useEffect(()=>{ref.current?.showModal()},[])
 const rows=[
 [x.series?'Sonarr · serie completa':'Radarr · película',size(x.size)],
 ['Archivos en disco',String(x.files)],['En Jellyfin',String(x.jelly)],
 ['Enlaces en Descargas',String(x.linked)],['Torrents por historial',String(x.torrents)],['Peticiones en Seerr',String(x.requests)]]
 return <dialog ref={ref} onClose={close} aria-labelledby="name">
 <div className="line">{art(x)}<div><h2 id="name">{x.title}</h2><small>{info(x)}</small></div></div>
 <article>{rows.map(([k,v])=><div key={k}>{k}<b>{v}</b></div>)}</article>
 {x.missing>0&&<p className="text-orange-300">Faltan {x.missing} archivos registrados. Revisa la biblioteca.</p>}
 {review?<section aria-live="polite">
 <b className="flex items-center gap-2"><ShieldCheck size={19}/>Simulación · sin cambios</b>
 <p className="mt-2">Se revisaría {x.series?'la serie con todas sus temporadas':'la película'}, sus archivos, descargas y peticiones. {x.shared===1?'Un archivo tiene otros enlaces en disco. ':x.shared>0?x.shared+' archivos tienen otros enlaces en disco. ':''}Falta verificar si las descargas son exclusivas. Espacio recuperable sin confirmar.</p>
 </section>:<p>Los torrents se relacionan por historial. Puede haber descargas sin identificar. El borrado está desactivado.</p>}
 <footer><button onClick={()=>ref.current?.close()}>Cerrar</button><button className="yes" onClick={()=>set(!review)}>{review?'Volver a la ficha':'Simular borrado'}</button></footer>
 </dialog>
}

function App(){
 const [catalog,update]=useState<Catalog>(),[error,fail]=useState(false),[selected,select]=useState<Item>(),[tab,filter]=useState(0),[search,find]=useState(''),[sort,order]=useState(0)
 const reduced=useReducedMotion()
 useEffect(()=>{
 let pending=false
 async function load(){
 if(pending)return
 pending=true
 try{
 const r=await fetch('/catalog.json',{cache:'no-store',redirect:'error'})
 if(!r.ok)throw Error()
 const data:Catalog=await r.json()
 if(!Array.isArray(data.items)||Date.now()-data.at*1000>600000)throw Error()
 update(data);fail(false)
 }catch{fail(true);update(undefined);select(undefined)}
 finally{pending=false}
 }
 load();const timer=setInterval(load,90000);return()=>clearInterval(timer)
 },[])
 const items=(catalog?.items||[]).filter(x=>(!tab||Number(x.series)===tab-1)&&x.title.toLowerCase().includes(search.trim().toLowerCase()))
 items.sort((a,b)=>sort===0?b.size-a.size:sort===1?a.title.localeCompare(b.title,'es'):Number(b.year)-Number(a.year))
 return <>
 <header><b><ChevronsRight size={30}/>sesión</b><small>Solo lectura {catalog&&' · '+new Date(catalog.at*1000).toLocaleTimeString('es-ES',{hour:'2-digit',minute:'2-digit'})}</small></header>
 <section className="summary"><div><h1>En casa</h1>{catalog&&<small>{items.length} títulos · {size(items.reduce((s,x)=>s+x.size,0))} en biblioteca</small>}</div>
 {catalog&&<div className="space"><small>{size(catalog.free)} libres en el disco</small><meter aria-label="Espacio ocupado" max={catalog.total} value={catalog.total-catalog.free}/></div>}</section>
 {catalog?<><nav><div className="line">{['Todo','Películas','Series'].map((name,i)=><button key={i} aria-pressed={tab===i} onClick={()=>filter(i)}>{name}</button>)}</div>
 <div className="line"><input type="search" aria-label="Buscar título" placeholder="Buscar título" value={search} onChange={e=>find(e.target.value)}/><select aria-label="Orden" onChange={e=>order(e.target.selectedIndex)}><option>Más espacio</option><option>Título A–Z</option><option>Año de estreno</option></select></div></nav>
 {!items.length&&<p role="status">No hay títulos que coincidan.</p>}
 <main>{items.map(x=><motion.button key={x.key} initial={reduced?false:{opacity:0,y:6}} animate={{opacity:1,y:0}} onClick={()=>select(x)}>
 <figure>{art(x)}<span>{size(x.size)}</span></figure><b>{x.title}</b><small>{info(x)}{x.missing?' · Revisar':''}</small></motion.button>)}</main></>:error?<div role="alert">No se pudo actualizar la biblioteca. <button onClick={()=>location.reload()}><RefreshCw className="inline" size={16}/> Reintentar</button></div>:<p>Cargando la biblioteca…</p>}
 {selected&&<Detail x={selected} close={()=>select(undefined)}/>}
 </>
}
createRoot(document.getElementById('root')!).render(<App/>)
