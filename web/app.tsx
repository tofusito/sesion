import {useEffect,useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {Film,RefreshCw,ChevronsRight,Trash2} from 'lucide-react'
import {motion,useReducedMotion} from 'motion/react'
import './style.css'

type Item={key:string,title:string,series:boolean,year:number|string,art:string|null,quality:string[],size:number,files:number,missing:number,linked:number,shared:number,jelly:number,requests:number,torrents:number}
type Catalog={cleanup?:boolean,demo?:boolean,items:Item[],at:number,free:number,total:number}
const size=(n:number)=>new Intl.NumberFormat('es-ES',{maximumFractionDigits:1}).format(n/1e9)+' GB'
const info=(x:Item)=>[x.series?'Serie':'Película',x.year,...x.quality].filter(Boolean).join(' · ')
const art=(x:Item)=>x.art?<img alt="" src={'data:image/jpeg;base64,'+x.art}/>:<div className="placeholder"><Film/></div>

type Plan={token:string,torrents:number,requests:number,extras:number}
async function send(body:object){
 const r=await fetch('/action',{method:'POST',headers:{'Content-Type':'application/json','X-Sesion':'1'},body:JSON.stringify(body),redirect:'error'})
 if(!r.ok)throw Error()
 return r.json()
}
function Detail({x,close,removed,cleanup,demo}:{cleanup?:boolean,demo?:boolean,x:Item,close:()=>void,removed:()=>void}){
 const ref=useRef<HTMLDialogElement>(null)
 const [review,set]=useState<Plan>(),[busy,wait]=useState(false),[left,tick]=useState(5),[message,notify]=useState('')
 const lock=useRef(false)
 useEffect(()=>{
 if(!review)return
 const start=performance.now()
 const id=setInterval(()=>{
 const elapsed=performance.now()-start
 tick(Math.max(0,Math.ceil((5000-elapsed)/1000)))
 if(elapsed>80000&&!lock.current){set(undefined);notify('Confirmación caducada. Cierra y vuelve a abrir la ficha.')}
 },100)
 return()=>clearInterval(id)
 },[review])
 async function act(){
 if(lock.current||message||(review&&left>0))return
 lock.current=true;wait(true)
 try{
 const result=await send(review?{action:'confirm',token:review.token,key:x.key}:{action:'prepare',key:x.key,title:x.title,count:x.files,size:x.size})
 if(result.error==='partial')notify('Borrado incompleto. Revisa los servicios antes de continuar.')
 else if(result.error==='conflict')notify('Ha cambiado el contenido o hay archivos compartidos sin identificar. No se inició el borrado.')
 else if(review&&result.done){removed();notify(demo?'Simulación completada. Solo cambia la demo.':'Borrado verificado. Jellyfin puede tardar en actualizarse.')}
 else if(!review&&result.token){tick(5);set(result)}
 else throw Error()
 }catch{notify(review?'No se pudo verificar el resultado. Comprueba la biblioteca antes de repetir.':'No se pudo comprobar el contenido. No se ha borrado nada.')}
 finally{lock.current=false;wait(false)}
 }
 useEffect(()=>{ref.current?.showModal()},[])
 const rows=[
 [x.series?'Sonarr · serie completa':'Radarr · película',size(x.size)],
 ['Archivos en disco',String(x.files)],['En Jellyfin',String(x.jelly)],
 ['Enlaces en Descargas',String(x.linked)],[review?'Descargas a borrar':'Torrents por historial',String(review?.torrents??x.torrents)],['Peticiones en Seerr',String(review?.requests??x.requests)]]
 return <dialog ref={ref} onCancel={e=>{if(lock.current)e.preventDefault()}} onClose={close} aria-labelledby="name">
 <div className="line">{art(x)}<div><h2 id="name">{x.title}</h2><small>{info(x)}</small></div></div>
 <article>{rows.map(([k,v])=><div key={k}>{k}<b>{v}</b></div>)}</article>
 {x.missing>0&&<p className="text-orange-300">Faltan {x.missing} archivos registrados. Revisa la biblioteca.</p>}
 {!cleanup?<p>Biblioteca de solo lectura.</p>:message?<p role="status">{message}</p>:review?<section>
 <b className="flex items-center gap-2"><Trash2 size={18}/>{demo?"Simulación · datos ficticios":"Borrado definitivo"}</b>
 <p className="mt-2">Se eliminará {x.series?'la serie completa, con todas sus temporadas':'la película'} de {x.series?'Sonarr':'Radarr'} y del disco. Archivos adicionales en la ficha: {review.extras}. También se eliminarán las descargas indicadas y sus datos, y las peticiones de Seerr. No se puede deshacer.</p>
 </section>:<p>{demo?'Demo local con títulos ficticios.':'Podrás revisar el alcance antes de confirmar.'}</p>}
 <footer><button disabled={busy} onClick={()=>ref.current?.close()}>{message||!review?'Cerrar':'Cancelar'}</button>
 {cleanup&&!message&&<button className="danger" disabled={busy||!!review&&left>0} onClick={act}>{busy?(review?'Borrando…':'Comprobando…'):review?(left?'Confirmar en '+left+' s':'Confirmar'):demo?'Simular borrado':'Borrar'}</button>}</footer>
 </dialog>
}

function App(){
 const [catalog,update]=useState<Catalog>(),[error,fail]=useState(false),[selected,select]=useState<Item>(),[tab,filter]=useState(0),[search,find]=useState(''),[sort,order]=useState(0)
 const [hidden,hide]=useState<string[]>([])
 const reduced=useReducedMotion()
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
 if(hidden.length)hide(old=>{
 const remaining=old.filter(key=>data.items.some(x=>x.key===key))
 return remaining.length===old.length?old:remaining
 })
 }catch{if(!active)return;fail(true);update(undefined);select(undefined)}
 finally{pending=false}
 }
 load()
 const timer=setInterval(load,90000)
 const fast=hidden.length?setInterval(load,1000):undefined
 const stop=setTimeout(()=>clearInterval(fast),15000)
 return()=>{active=false;clearInterval(timer);clearInterval(fast);clearTimeout(stop)}
 },[hidden])
 const items=(catalog?.items||[]).filter(x=>!hidden.includes(x.key)&&(!tab||Number(x.series)===tab-1)&&x.title.toLowerCase().includes(search.trim().toLowerCase()))
 items.sort((a,b)=>sort===0?b.size-a.size:sort===1?a.title.localeCompare(b.title,'es'):Number(b.year)-Number(a.year))
 return <>
 <header><b><ChevronsRight size={30}/>sesión</b><small>Biblioteca {catalog&&' · '+new Date(catalog.at*1000).toLocaleTimeString('es-ES',{hour:'2-digit',minute:'2-digit'})}</small></header>
 <section className="summary"><div><h1>En casa</h1>{catalog&&<small>{items.length} {items.length===1?"título":"títulos"} · {size(items.reduce((s,x)=>s+x.size,0))} en biblioteca</small>}</div>
 {catalog&&<div className="space"><small role="status">{hidden.length?'Actualizando espacio…':size(catalog.free)+' libres en el disco'}</small><meter aria-label="Espacio ocupado" max={catalog.total} value={catalog.total-catalog.free}/></div>}</section>
 {catalog?<><nav><div className="line">{['Todo','Películas','Series'].map((name,i)=><button key={i} aria-pressed={tab===i} onClick={()=>filter(i)}>{name}</button>)}</div>
 <div className="line"><input type="search" aria-label="Buscar título" placeholder="Buscar título" value={search} onChange={e=>find(e.target.value)}/><select aria-label="Orden" onChange={e=>order(e.target.selectedIndex)}><option>Más espacio</option><option>Título A–Z</option><option>Año de estreno</option></select></div></nav>
 {!items.length&&<p role="status">No hay títulos que coincidan.</p>}
 <main>{['Películas','Series'].map((label,i)=>{
 const group=items.filter(x=>Number(x.series)===i)
 return group.length?<section key={label} aria-label={label}><h2>{label} <small>{group.length}</small></h2><div className="shelf">{group.map(x=><motion.button key={x.key} initial={reduced?false:{opacity:0,y:6}} animate={{opacity:1,y:0}} onClick={()=>select(x)}>
 <figure>{art(x)}<span>{size(x.size)}</span></figure><b>{x.title}</b><small>{info(x)}{x.missing?' · Revisar':''}</small></motion.button>)}</div></section>:null})}</main></>:error?<div role="alert">No se pudo actualizar la biblioteca. <button onClick={()=>location.reload()}><RefreshCw className="inline" size={16}/> Reintentar</button></div>:<p>Cargando la biblioteca…</p>}
 {selected&&<Detail cleanup={catalog?.cleanup} demo={catalog?.demo} key={selected.key} x={selected} removed={()=>hide(old=>[...old,selected.key])} close={()=>select(undefined)}/>}
 </>
}
createRoot(document.getElementById('root')!).render(<App/>)
