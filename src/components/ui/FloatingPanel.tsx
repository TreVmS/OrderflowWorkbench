"use client";
import {useEffect,useLayoutEffect,useRef,useState,type RefObject,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
export default function FloatingPanel({anchor,onClose,children,label,width=288}:{anchor:RefObject<HTMLElement|null>;onClose:()=>void;children:ReactNode;label:string;width?:number}){
 const panel=useRef<HTMLDivElement>(null);
 useLayoutEffect(()=>{
   const target=anchor.current;
   const nodes=()=>Array.from(panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select, a[href], [tabindex="0"]')??[]);
   (nodes()[0]??panel.current)?.focus({preventScroll:true});
   const cycle=(e:KeyboardEvent)=>{
     if(e.key!=="Tab")return;
     const all=nodes();
     if(!all.length)return;
     if(document.activeElement===all[e.shiftKey?0:all.length-1]){
       e.preventDefault();
       all[e.shiftKey?all.length-1:0]?.focus();
     }
   };
   window.addEventListener("keydown",cycle);
   return ()=>{
     window.removeEventListener("keydown",cycle);
     target?.focus({preventScroll:true});
   };
 },[anchor]);
 const [position,setPosition]=useState({left:8,top:48,width:288,maxHeight:400});
 useLayoutEffect(()=>{const place=()=>{const r=anchor.current?.getBoundingClientRect();if(!r)return;const w=Math.min(width,window.innerWidth-16),available=window.innerHeight-r.bottom-16;setPosition({left:Math.max(8,Math.min(r.right-w,window.innerWidth-w-8)),top:available>=160?r.bottom+6:8,width:w,maxHeight:available>=160?available:window.innerHeight-16});};place();window.addEventListener('resize',place);window.addEventListener('scroll',place,true);return()=>{window.removeEventListener('resize',place);window.removeEventListener('scroll',place,true);};},[anchor,width]);
 useEffect(()=>{const close=(e:KeyboardEvent)=>{if(e.key==='Escape')onClose();};window.addEventListener('keydown',close);return()=>window.removeEventListener('keydown',close);},[onClose]);
 if(typeof document==='undefined')return null;
 return createPortal(<><button tabIndex={-1} type="button" className="fixed inset-0 z-[200] cursor-default" aria-label="Close menu" onClick={onClose}/><div ref={panel} tabIndex={-1} aria-modal="true" role="dialog" aria-label={label} className="terminal-floating-panel fixed z-[210] overflow-auto rounded-lg border border-white/10 bg-[#10151e] py-2 shadow-2xl" style={position}>{children}</div></>,document.body);
}
