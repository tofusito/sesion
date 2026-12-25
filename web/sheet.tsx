/** Bottom sheet on phones, dialog on desktop. Optionally flies a poster from its card and back. */
import {useEffect,useLayoutEffect,useRef,useState,type CSSProperties,type ReactNode} from 'react'
import {animate,motion,useMotionValue,useReducedMotion} from 'motion/react'

type Box={left:number,top:number,width:number,height:number}
type Props={labelledBy:string,locked?:boolean,tint?:string,poster?:{key:string,src:string|null},onClosed:()=>void,
 children:(api:{close:()=>void,slot:(el:HTMLElement|null)=>void,landed:boolean})=>ReactNode}

const card=(key:string)=>document.querySelector<HTMLElement>(`[data-art="${CSS.escape(key)}"]`)
/** Position once the panel is at rest: offsets ignore the entrance transform. */
function resting(el:HTMLElement):Box{
 let left=0,top=0
 for(let n:HTMLElement|null=el;n&&n.tagName!=='DIALOG';n=n.offsetParent as HTMLElement|null){left+=n.offsetLeft-n.scrollLeft;top+=n.offsetTop-n.scrollTop}
 return{left,top,width:el.offsetWidth,height:el.offsetHeight}
}

export function Sheet({labelledBy,locked,tint,poster,onClosed,children}:Props){
 const dialog=useRef<HTMLDialogElement>(null),slot=useRef<HTMLElement|null>(null),base=useRef<Box>(undefined),flying=useRef(false)
 const reduced=useReducedMotion()
 const [phone]=useState(()=>matchMedia('(max-width: 640px)').matches)
 const [closing,setClosing]=useState(false),[landed,setLanded]=useState(false),[box,setBox]=useState<Box>()
 const x=useMotionValue(0),y=useMotionValue(0),scale=useMotionValue(1)
 const flies=!!poster?.src&&!reduced
 const spring={type:'spring',duration:.42,bounce:.1} as const
 const offset=(from:Box,to:Box)=>({x:from.left-to.left,y:from.top-to.top,scale:from.width/to.width})

 useLayoutEffect(()=>{
  const d=dialog.current!
  if(!d.open)d.showModal()
  document.documentElement.style.overflow='hidden'
  const origin=poster&&card(poster.key)
  if(flies&&origin&&slot.current){
   const to=resting(slot.current),start=offset(origin.getBoundingClientRect(),to)
   base.current=to;setBox(to)
   x.jump(start.x);y.jump(start.y);scale.jump(start.scale)
   const runs=[animate(x,0,spring),animate(y,0,spring),animate(scale,1,spring)]
   let live=true
   Promise.all(runs).then(()=>{if(live)setLanded(true)})
   return()=>{live=false;runs.forEach(r=>r.stop());document.documentElement.style.overflow=''}
  }
  setLanded(true)
  return()=>{document.documentElement.style.overflow=''}
 },[])

 function close(){
  if(locked||closing)return
  setClosing(true)
  const origin=poster&&card(poster.key)
  if(!flies||!origin||!slot.current)return
  flying.current=true
  // Interrupting the entrance keeps the current values, so the poster turns around where it is.
  if(landed){const now=slot.current.getBoundingClientRect();base.current=now;setBox(now);x.jump(0);y.jump(0);scale.jump(1)}
  const end=offset(origin.getBoundingClientRect(),base.current!)
  setLanded(false)
  const home={...spring,duration:.34,bounce:0}
  // The dialog goes away only once the poster is back on its card.
  Promise.all([animate(x,end.x,home),animate(y,end.y,home),animate(scale,end.scale,home)]).then(()=>dialog.current?.close())
 }
 function finish(){
  if(closing&&!flying.current)dialog.current?.close()
 }
 // Safety net: never leave an invisible modal behind if an animation callback is lost.
 useEffect(()=>{
  if(!closing)return
  const id=setTimeout(()=>dialog.current?.close(),700)
  return()=>clearTimeout(id)
 },[closing])

 const hidden=reduced?{opacity:0}:phone?{y:'100%'}:{opacity:0,y:14,scale:.97}
 const shown=reduced?{opacity:1}:phone?{y:0}:{opacity:1,y:0,scale:1}
 return <dialog ref={dialog} className="sheet" aria-labelledby={labelledBy}
  onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();close()}}}
  onCancel={e=>{e.preventDefault();close()}}
  onClose={()=>{if(locked&&!closing)dialog.current?.showModal();else onClosed()}}>
  <motion.div className="backdrop" onClick={close} initial={{opacity:0}} animate={{opacity:closing?0:1}} transition={{duration:.2}}/>
  <div className="stage">
   <motion.div className="panel" style={{'--tint':tint??'transparent'} as CSSProperties} initial={hidden} animate={closing?hidden:shown}
    transition={closing?{duration:reduced?.12:.28,ease:[.32,.72,0,1]}:{duration:reduced?.15:.36,ease:[.22,1,.36,1]}}
    onAnimationComplete={finish}>
    {children({close,slot:el=>{slot.current=el},landed})}
   </motion.div>
  </div>
  {flies&&!landed&&box&&poster?.src&&<motion.img className="flyer" alt="" src={poster.src} style={{...box,x,y,scale}}/>}
 </dialog>
}
