/** Multi-title removal on top of the single-token server contract. No React here. */
import {confirm,isPlan,prepare,type Item,type Plan,type Reply} from './api'

export type Reviewed={item:Item,plan:Plan}
export type Skipped={item:Item,reason:string}
export type Outcome={done:Item[],unverified:Skipped[],untouched:Skipped[],halted:boolean}
export type Step='prepare'|'wait'|'confirm'
type Post=(body:object)=>Promise<Reply>

export const reasons:Record<string,string>={
 conflict:'Ha cambiado el contenido o hay archivos compartidos sin identificar.',
 unavailable:'El servicio de borrado no respondió.',
 partial:'Borrado incompleto. Revisa los servicios antes de continuar.',
 diff:'El alcance ya no coincide con el revisado.',
 network:'No llegó respuesta del servidor.',
 unknown:'El servidor dio una respuesta desconocida.',
 stop:'Parado a petición tuya.',
}
const why=(r:Reply)=>reasons[r.error??'']??reasons.unknown

/** One prepare at a time, only to read the scope. Tokens are never reused. */
export async function inspect(items:Item[],post:Post,step:(i:number)=>void,cancelled:()=>boolean){
 const ok:Reviewed[]=[],out:Skipped[]=[]
 for(const [i,item] of items.entries()){
  if(cancelled())break
  step(i)
  const r=await post(prepare(item))
  if(isPlan(r))ok.push({item,plan:r})
  else if(r.error==='conflict')out.push({item,reason:reasons.conflict})
  else throw Error()
 }
 return{ok,out}
}

/** Strictly sequential. Anything unexpected ends the queue and a confirm is never retried. */
export async function run(list:Reviewed[],io:{post:Post,pause:()=>Promise<void>,stopped:()=>boolean,step:(i:number,s:Step)=>void,removed:(x:Item)=>void}):Promise<Outcome>{
 const out:Outcome={done:[],unverified:[],untouched:[],halted:false}
 for(const [i,{item,plan}] of list.entries()){
  const rest=(from:number,reason:string)=>{
   out.halted=true
   for(const [j,x] of list.slice(from).entries())out.untouched.push({item:x.item,reason:j?'La cola se paró antes de llegar.':reason})
   return out
  }
  if(io.stopped())return rest(i,reasons.stop)
  io.step(i,'prepare')
  let fresh:Reply
  try{fresh=await io.post(prepare(item))}catch{return rest(i,reasons.network)}
  if(!isPlan(fresh))return rest(i,why(fresh))
  if(fresh.torrents!==plan.torrents||fresh.requests!==plan.requests||fresh.extras!==plan.extras)return rest(i,reasons.diff)
  io.step(i,'wait')
  await io.pause()
  if(io.stopped())return rest(i,reasons.stop)
  io.step(i,'confirm')
  let result:Reply
  try{result=await io.post(confirm(fresh.token,item))}
  catch{out.unverified.push({item,reason:reasons.network});return rest(i+1,'La cola se paró antes de llegar.')}
  if(result.done===true&&!result.error){out.done.push(item);io.removed(item);continue}
  // A conflict is raised before the server starts removing. Anything else may have touched files.
  if(result.error==='conflict')return rest(i,reasons.conflict)
  out.unverified.push({item,reason:why(result)})
  return rest(i+1,'La cola se paró antes de llegar.')
 }
 return out
}
