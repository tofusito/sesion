/** Files by variant and by state of their best subtitle track. Files without one are not counted. */
export type Subs=Partial<Record<'castilian'|'latin'|'other'|'checked'|'embedded'|'unchecked'|'off',number>>
export type Item={added:number,es:Subs,zh:Subs,key:string,title:string,series:boolean,year:number|string,art:string|null,quality:string[],size:number,files:number,missing:number,linked:number,shared:number,jelly:number,requests:number,torrents:number}
export type Catalog={cleanup?:boolean,demo?:boolean,items:Item[],at:number,free:number,total:number}
export type Plan={token:string,torrents:number,requests:number,extras:number}
export type Reply=Partial<Plan>&{done?:boolean,error?:string}

export async function send(body:object):Promise<Reply>{
 const r=await fetch('/action',{method:'POST',headers:{'Content-Type':'application/json','X-Sesion':'1'},body:JSON.stringify(body),redirect:'error'})
 if(!r.ok)throw Error()
 return r.json()
}
export const prepare=(x:Item)=>({action:'prepare',key:x.key,title:x.title,count:x.files,size:x.size})
export const confirm=(token:string,x:Item)=>({action:'confirm',token,key:x.key})
export const isPlan=(r:Reply):r is Plan=>!r.error&&!!r.token&&[r.torrents,r.requests,r.extras].every(n=>typeof n==='number')

const number=new Intl.NumberFormat('es-ES',{maximumFractionDigits:1})
/** GB up to 999,9 and TB from 1.000 GB. Decimal units, as disks are sold. */
export const size=(n:number)=>n>=999.95e9?number.format(n/1e12)+' TB':number.format(n/1e9)+' GB'
export const sum=(items:{size:number}[])=>items.reduce((s,x)=>s+x.size,0)
export const plural=(n:number,one:string,many:string)=>n+' '+(n===1?one:many)
export const facts=(x:Item)=>[x.year,...x.quality].filter(Boolean).join(' · ')
export const source=(x:Item)=>x.art?'data:image/jpeg;base64,'+x.art:null

const relative=new Intl.RelativeTimeFormat('es',{numeric:'auto'})
export function ago(at:number){
 const days=Math.floor((Date.now()/1000-at)/86400)
 return days<7?relative.format(-Math.max(0,days),'day'):days<30?relative.format(-Math.floor(days/7),'week'):days<365?relative.format(-Math.floor(days/30),'month'):relative.format(-Math.floor(days/365),'year')
}

export type Level='ok'|'doubt'|'off'|'none'
const languages={
 es:[['castilian','Castellano','Cast.'],['latin','Latino','Latino'],['other','Español','Español']],
 zh:[['other','Chino','Chino']],
} as const
const states=[['checked','alineado'],['embedded','incluido en el vídeo'],['unchecked','sin comprobar'],['off','desalineado']] as const

/** What a viewer needs to know about one language: `short` for the card, `kind` and `state` for the sheet. */
export function subtitles(x:Item,language:'es'|'zh'){
 const s=x[language],name=language==='es'?'Español':'Chino'
 const kinds=languages[language].filter(([k])=>s[k]),found=kinds.reduce((n,[k])=>n+s[k]!,0),missing=x.files-found
 if(!found)return{level:'none' as Level,short:name,kind:'Sin '+name.toLowerCase(),state:''}
 const several=(list:readonly (readonly [keyof Subs,string,...string[]])[])=>list.filter(([k])=>s[k]).map(([k,label])=>s[k]===x.files?label:`${label} en ${s[k]}`).join(', ')
 const level:Level=s.off?'off':s.unchecked||missing>0?'doubt':'ok'
 return{level,short:kinds.length===1?kinds[0][2]:name,kind:several(kinds)+(missing>0?`, falta en ${missing}`:''),state:several(states)}
}
