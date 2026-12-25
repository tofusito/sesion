import {Film} from 'lucide-react'
import {useEffect,useState} from 'react'
import {source,type Item} from './api'

export function Poster({x}:{x:Item}){
 const src=source(x)
 return src?<img className="poster" alt="" src={src} draggable={false}/>:<span className="poster placeholder"><Film aria-hidden/></span>
}

/** Ambient colour from the poster. Lightness is fixed and low, so light text keeps its contrast on any artwork. */
export function useTint(x:Item){
 const [tint,set]=useState<string>()
 useEffect(()=>{
  const src=source(x)
  if(!src)return
  let live=true
  const img=new Image()
  img.onload=()=>{
   const canvas=document.createElement('canvas')
   canvas.width=16;canvas.height=24
   const context=canvas.getContext('2d',{willReadFrequently:true})
   if(!context)return
   context.drawImage(img,0,0,16,24)
   const data=context.getImageData(0,0,16,24).data
   let a=0,b=0,weight=0
   for(let i=0;i<data.length;i+=4){
    const r=data[i]/255,g=data[i+1]/255,bl=data[i+2]/255
    const max=Math.max(r,g,bl),chroma=max-Math.min(r,g,bl)
    if(!chroma)continue
    const hue=(max===r?(g-bl)/chroma:max===g?2+(bl-r)/chroma:4+(r-g)/chroma)*Math.PI/3
    const w=chroma*chroma
    a+=Math.cos(hue)*w;b+=Math.sin(hue)*w;weight+=w
   }
   if(live&&weight>.5)set(`hsl(${Math.round((Math.atan2(b,a)*180/Math.PI+360)%360)} 46% 19%)`)
  }
  img.src=src
  return()=>{live=false}
 },[x])
 return tint
}
