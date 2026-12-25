/** "Hacer hueco": review several titles, confirm once, remove them one by one. */
import {useEffect,useRef,useState} from 'react'
import {Check,CircleAlert,LoaderCircle,Minus,Trash2} from 'lucide-react'
import {plural,send,size,sum,type Item} from './api'
import {Poster} from './poster'
import {inspect,run,type Outcome,type Reviewed,type Skipped,type Step} from './queue'
import {Sheet} from './sheet'

type Phase={name:'checking',i:number}|{name:'ready',ok:Reviewed[],out:Skipped[]}|{name:'running',ok:Reviewed[],i:number,step:Step}|
 {name:'finished',result:Outcome,out:Skipped[]}|{name:'failed',message:string}

const stepText:Record<Step,string>={prepare:'Comprobando de nuevo',wait:'Espera de seguridad',confirm:'Borrando'}

function Row({item,children,mark}:{item:Item,children:React.ReactNode,mark?:React.ReactNode}){
 return <li><Poster x={item}/><div><b>{item.title}</b>{children}</div>{mark}</li>
}

export function Room({items,demo,removed,closed}:{items:Item[],demo?:boolean,removed:(x:Item)=>void,closed:(started:boolean)=>void}){
 const [phase,set]=useState<Phase>({name:'checking',i:0}),[left,tick]=useState(5),[stopping,setStopping]=useState(false),[armed,arm]=useState(false)
 const lock=useRef(false),stop=useRef(false),gone=useRef(false),started=useRef(false)
 const running=phase.name==='running'
 // The focused button disappears between steps: keep keyboard and screen reader users on the sheet title.
 const heading=useRef<HTMLHeadingElement>(null)
 useEffect(()=>{if(phase.name==='running'||phase.name==='finished'||phase.name==='failed')heading.current?.focus()},[phase.name])
 useEffect(()=>{
  gone.current=false
  // Deferred a tick so a discarded development render never sends a second round of prepares.
  const id=setTimeout(()=>inspect(items,send,i=>{if(!gone.current)set({name:'checking',i})},()=>gone.current)
   .then(r=>{if(!gone.current){tick(5);set({name:'ready',...r})}})
   .catch(()=>{if(!gone.current)set({name:'failed',message:'No se pudo comprobar el contenido. No se ha borrado nada.'})}))
  return()=>{gone.current=true;clearTimeout(id)}
 },[])
 useEffect(()=>{
  if(phase.name!=='ready')return
  const start=performance.now()
  const id=setInterval(()=>{
   const elapsed=performance.now()-start
   tick(Math.max(0,Math.ceil((5000-elapsed)/1000)))
   if(elapsed>80000&&!lock.current)set({name:'failed',message:'Revisión caducada. No se ha borrado nada. Cierra y vuelve a revisar.'})
  },100)
  return()=>clearInterval(id)
 },[phase.name])
 useEffect(()=>{
  if(!running)return
  // "Parar" takes the place of the confirm button: a double tap must not land on it.
  const id=setTimeout(()=>arm(true),700)
  return()=>clearTimeout(id)
 },[running])
 useEffect(()=>{
  if(!running)return
  const warn=(e:BeforeUnloadEvent)=>e.preventDefault()
  addEventListener('beforeunload',warn)
  return()=>removeEventListener('beforeunload',warn)
 },[running])

 async function start(){
  if(lock.current||phase.name!=='ready'||left>0||!phase.ok.length)return
  lock.current=true;started.current=true
  const {ok,out}=phase
  set({name:'running',ok,i:0,step:'prepare'})
  const result=await run(ok,{post:send,removed,stopped:()=>stop.current,step:(i,step)=>set({name:'running',ok,i,step}),
   pause:()=>new Promise<void>(resolve=>{
    const end=performance.now()+5150
    const id=setInterval(()=>{if(stop.current||performance.now()>=end){clearInterval(id);resolve()}},100)
   })})
  set({name:'finished',result,out})
 }

 const title={checking:'Comprobando',ready:demo?'Revisa la simulación':'Revisa antes de borrar',running:demo?'Simulando':'Borrando',finished:'Resultado',failed:'Sin cambios'}[phase.name]
 return <Sheet labelledBy="room-title" locked={running} onClosed={()=>{gone.current=true;closed(started.current)}}>{({close})=><>
  <div className="top">
   <h2 id="room-title" ref={heading} tabIndex={-1}>{title}</h2>
   {demo&&<p>Simulación · datos ficticios</p>}
  </div>
  <div className="body">
   {phase.name==='checking'&&<p role="status" className="message">Comprobando {phase.i+1} de {items.length}: {items[phase.i]?.title}. Todavía no se borra nada.</p>}
   {phase.name==='failed'&&<p role="status" className="message">{phase.message}</p>}
   {phase.name==='ready'&&<>
    {phase.ok.length>0?<>
     <p className="weight"><span>{plural(phase.ok.length,'título ocupa','títulos ocupan')}</span> <strong>{size(sum(phase.ok.map(r=>r.item)))}</strong></p>
     <dl className="totals">
      <div><dt>Descargas a borrar</dt><dd>{phase.ok.reduce((s,r)=>s+r.plan.torrents,0)}</dd></div>
      <div><dt>Peticiones en Seerr</dt><dd>{phase.ok.reduce((s,r)=>s+r.plan.requests,0)}</dd></div>
      <div><dt>Archivos adicionales</dt><dd>{phase.ok.reduce((s,r)=>s+r.plan.extras,0)}</dd></div>
     </dl>
     <ol className="queue">{phase.ok.map(({item,plan})=><Row key={item.key} item={item}>
      <span>{size(item.size)} · {item.series?'serie completa':'película'}</span>
      <span>{plural(plan.torrents,'descarga','descargas')} · {plural(plan.requests,'petición','peticiones')} · {plural(plan.extras,'archivo adicional','archivos adicionales')}</span>
      {item.missing>0&&<span className="flag">Faltan archivos registrados: {item.missing}</span>}
     </Row>)}</ol>
    </>:<p role="status" className="message">Ningún título se puede borrar ahora.</p>}
    {phase.out.length>0&&<><h3>Quedan fuera</h3><ul className="queue">{phase.out.map(s=><Row key={s.item.key} item={s.item}><span>{size(s.item.size)}</span><span className="flag">{s.reason}</span></Row>)}</ul></>}
    {phase.ok.length>0&&<p className="quiet">Se borran de la biblioteca y del disco, con sus descargas y peticiones. Las series, con todas sus temporadas. De uno en uno, en este orden. No se puede deshacer.</p>}
   </>}
   {phase.name==='running'&&<>
    <p role="status" className="message">{stopping?(phase.step==='confirm'?'Se parará al terminar este título.':'Parando…'):`${stepText[phase.step]}: ${phase.ok[phase.i].item.title} (${phase.i+1} de ${phase.ok.length})`}</p>
    <ol className="queue">{phase.ok.map(({item},i)=><Row key={item.key} item={item}
     mark={i<phase.i?<Check aria-label="Borrado"/>:i===phase.i?<LoaderCircle className="spin" aria-label="En curso"/>:<Minus aria-label="Pendiente"/>}>
     <span>{size(item.size)}{i<phase.i?' · borrado':i===phase.i?' · en curso':' · pendiente'}</span></Row>)}</ol>
   </>}
   {phase.name==='finished'&&<Results result={phase.result} out={phase.out} demo={demo}/>}
  </div>
  <footer>
   {phase.name==='running'?<button className="wide" disabled={stopping||!armed} onClick={()=>{stop.current=true;setStopping(true)}}>{stopping?'Parando…':'Parar'}</button>:<>
    <button onClick={close}>{phase.name==='finished'||phase.name==='failed'?'Cerrar':'Cancelar'}</button>
    {phase.name==='ready'&&phase.ok.length>0&&<button className="danger" disabled={left>0} onClick={start}><Trash2 aria-hidden/>{left?`Confirmar en ${left} s`:`${demo?'Simular':'Borrar'} ${plural(phase.ok.length,'título','títulos')}`}</button>}
   </>}
  </footer>
 </>}</Sheet>
}

function Results({result,out,demo}:{result:Outcome,out:Skipped[],demo?:boolean}){
 const untouched=[...result.untouched,...out]
 return <div role="status">
  <p className="message">{result.halted?'La cola se ha parado.':demo?'Simulación completada. Solo cambia la demo.':'Borrado verificado. Jellyfin puede tardar en actualizarse.'}</p>
  {result.done.length>0&&<section aria-label="Borrados"><h3><Check aria-hidden/>Borrados: {result.done.length} · ocupaban {size(sum(result.done))}</h3><ul className="queue">{result.done.map(x=><Row key={x.key} item={x}><span>{size(x.size)}</span></Row>)}</ul></section>}
  {result.unverified.length>0&&<section aria-label="Sin verificar"><h3 className="flag"><CircleAlert aria-hidden/>Sin verificar: {result.unverified.length}</h3><ul className="queue">{result.unverified.map(s=><Row key={s.item.key} item={s.item}><span className="flag">{s.reason}</span><span>Comprueba la biblioteca antes de repetir.</span></Row>)}</ul></section>}
  {untouched.length>0&&<section aria-label="Sin tocar"><h3><Minus aria-hidden/>Sin tocar: {untouched.length}</h3><ul className="queue">{untouched.map(s=><Row key={s.item.key} item={s.item}><span>{s.reason}</span></Row>)}</ul></section>}
 </div>
}
