import {size,sum,type Catalog} from './api'

/** The bar always reflects the last catalog from the server, never an optimistic guess. */
export function Disk({catalog,updating,tab,filter}:{catalog:Catalog,updating:boolean,tab:number,filter:(tab:number)=>void}){
 const movies=sum(catalog.items.filter(x=>!x.series)),series=sum(catalog.items.filter(x=>x.series))
 const other=Math.max(0,catalog.total-catalog.free-movies-series)
 const parts=[
  {id:'movies',name:'Películas',bytes:movies,tab:1},
  {id:'series',name:'Series',bytes:series,tab:2},
  {id:'other',name:'Otros datos',bytes:other,tab:0},
  {id:'free',name:'Libre',bytes:catalog.free,tab:0},
 ]
 return <>
  <p className="free"><strong>{size(catalog.free)}</strong> <span>libres de {size(catalog.total)}</span></p>
  <div className="bar" aria-hidden="true">{parts.map(p=>p.bytes>0&&<span key={p.id} className={p.id+(tab&&p.tab!==tab?' off':'')} style={{flexGrow:p.bytes/catalog.total}} onClick={p.tab?()=>filter(tab===p.tab?0:p.tab):undefined}/>)}</div>
  <ul className="legend" aria-label="Reparto del disco">{parts.map(p=><li key={p.id}>
   {p.tab?<button aria-pressed={tab===p.tab} onClick={()=>filter(tab===p.tab?0:p.tab)}><i className={p.id}/><span>{p.name}</span> <b>{size(p.bytes)}</b></button>
   :<span><i className={p.id}/><span>{p.name}</span> <b>{size(p.bytes)}</b></span>}
  </li>)}</ul>
  <p className="quiet" role="status">{updating?'Actualizando espacio…':''}</p>
 </>
}
