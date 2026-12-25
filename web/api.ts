export type Item={key:string,title:string,series:boolean,year:number|string,art:string|null,quality:string[],size:number,files:number,missing:number,linked:number,shared:number,jelly:number,requests:number,torrents:number}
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
