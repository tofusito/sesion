import {useEffect,useRef,useState} from 'react'
import {ChevronDown,TriangleAlert,Trash2,X} from 'lucide-react'
import {ago,confirm,facts,isPlan,plural,prepare,send,size,source,subtitles,type Item,type Plan} from './api'
import {Poster,useTint} from './poster'
import {Sheet} from './sheet'

type Props={x:Item,cleanup?:boolean,demo?:boolean,removed:()=>void,closed:()=>void,busyChange:(busy:boolean)=>void}

export function Detail({x,cleanup,demo,removed,closed,busyChange}:Props){
 const [review,set]=useState<Plan>(),[busy,wait]=useState(false),[left,tick]=useState(5),[message,notify]=useState('')
 const lock=useRef(false),tint=useTint(x)
 const scope=useRef<HTMLElement>(null),dismiss=useRef<HTMLButtonElement>(null)
 // The action button is disabled or removed after each step, so move focus to what appeared.
 useEffect(()=>{if(message)dismiss.current?.focus();else if(review)scope.current?.focus()},[review,message])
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
  lock.current=true;wait(true);busyChange(true)
  try{
   const result=await send(review?confirm(review.token,x):prepare(x))
   if(result.error==='partial')notify('Borrado incompleto. Revisa los servicios antes de continuar.')
   else if(result.error==='conflict')notify('Ha cambiado el contenido o hay archivos compartidos sin identificar. No se inició el borrado.')
   else if(review&&result.done){removed();notify(demo?'Simulación completada. Solo cambia la demo.':'Borrado verificado. Jellyfin puede tardar en actualizarse.')}
   else if(!review&&isPlan(result)){tick(5);set(result)}
   else throw Error()
  }catch{notify(review?'No se pudo verificar el resultado. Comprueba la biblioteca antes de repetir.':'No se pudo comprobar el contenido. No se ha borrado nada.')}
  finally{lock.current=false;wait(false);busyChange(false)}
 }
 const reviewing=!!review&&!message
 return <Sheet labelledBy="detail-title" tint={tint} locked={busy} poster={{key:x.key,src:source(x)}} onClosed={closed}>{({close,slot,landed})=><>
  <div className="hero">
   <span className="slot" ref={slot} style={{visibility:landed?'visible':'hidden'}}><Poster x={x}/></span>
   <div>
    <h2 id="detail-title">{x.title}</h2>
    <p>{[x.series?'Serie completa':'Película',facts(x)].filter(Boolean).join(' · ')}</p>
    <p className="weight"><span>Ocupa</span> <strong>{size(x.size)}</strong></p>
   </div>
   <button className="icon" aria-label="Cerrar ficha" disabled={busy} onClick={close}><X aria-hidden/></button>
  </div>
  <div className="body">
   {x.missing>0&&<p className="warning"><TriangleAlert aria-hidden/>{x.missing===1?'Falta 1 archivo registrado':`Faltan ${x.missing} archivos registrados`}. Revisa la biblioteca.</p>}
   {reviewing&&<section ref={scope} tabIndex={-1} className="scope" aria-label="Qué se va a borrar">
    <h3><Trash2 aria-hidden/>{demo?'Simulación · datos ficticios':'Borrado definitivo'}</h3>
    <dl>
     <div><dt>Alcance</dt><dd>{x.series?'Serie completa, todas sus temporadas':'La película'}, en {x.series?'Sonarr':'Radarr'} y en el disco</dd></div>
     <div><dt>Descargas a borrar</dt><dd>{review.torrents}</dd></div>
     <div><dt>Peticiones en Seerr</dt><dd>{review.requests}</dd></div>
     <div><dt>Archivos adicionales</dt><dd>{review.extras}</dd></div>
    </dl>
    <p>Se borran también las descargas indicadas, con sus datos, y las peticiones. No se puede deshacer.</p>
   </section>}
   {!reviewing&&<dl className="viewing" aria-label="Para verlo">
    <div><dt>Jellyfin</dt><dd data-level={x.jelly>=x.files?'ok':'off'}>{x.jelly>=x.files?'Disponible':x.jelly?`Disponible en parte, ${x.jelly} de ${x.files}`:'Aún no aparece'}</dd></div>
    {x.added>0&&<div><dt>{x.series?'Último añadido':'Añadida'}</dt><dd>{ago(x.added)}</dd></div>}
    {(['es','zh'] as const).map(language=>{
     const s=subtitles(x,language)
     return <div key={language}><dt>Subtítulos en {language==='es'?'español':'chino'}</dt><dd data-level={s.level}>{s.kind}{s.state&&<small>{s.state}</small>}</dd></div>
    })}
   </dl>}
   {!reviewing&&<dl>
    <div><dt>{plural(x.files,'archivo en disco','archivos en disco')}</dt><dd>{size(x.size)}</dd></div>
    <div><dt>Descargas según el historial</dt><dd>{x.torrents}</dd></div>
    <div><dt>Peticiones en Seerr</dt><dd>{x.requests}</dd></div>
   </dl>}
   <details>
    <summary>Detalles técnicos<ChevronDown aria-hidden/></summary>
    <dl>
     <div><dt>Gestionado por</dt><dd>{x.series?'Sonarr':'Radarr'}</dd></div>
     <div><dt>Archivos en disco</dt><dd>{x.files}</dd></div>
     <div><dt>En Jellyfin</dt><dd>{x.jelly}</dd></div>
     <div><dt>Enlaces en Descargas</dt><dd>{x.linked}</dd></div>
     <div><dt>Torrents por historial</dt><dd>{x.torrents}</dd></div>
    </dl>
    <p>Un archivo puede tener otro nombre en el disco (enlace duro). Por eso borrarlo no siempre libera lo que ocupa.</p>
   </details>
   <p role="status" className={message?'message':'quiet'}>{message||(!cleanup?'Biblioteca de solo lectura.':review?'':demo?'Demo local con títulos ficticios.':'Podrás revisar el alcance antes de confirmar.')}</p>
  </div>
  <footer>
   <button ref={dismiss} disabled={busy} onClick={close}>{message||!review?'Cerrar':'Cancelar'}</button>
   {cleanup&&!message&&<button className="danger" disabled={busy||!!review&&left>0} onClick={act}>{busy?(review?'Borrando…':'Comprobando…'):review?(left?'Confirmar en '+left+' s':'Confirmar'):demo?'Simular borrado':'Borrar'}</button>}
  </footer>
 </>}</Sheet>
}
