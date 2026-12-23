"use client";
import {useEffect,useState} from "react";

/** True when the viewer asked the system for less motion; demos then start paused on the last frame. */
export function useReducedMotion():boolean{
 const [reduced,setReduced]=useState(false);
 useEffect(()=>{const q=window.matchMedia?.("(prefers-reduced-motion: reduce)");if(!q)return;setReduced(q.matches);const on=()=>setReduced(q.matches);q.addEventListener?.("change",on);return()=>q.removeEventListener?.("change",on);},[]);
 return reduced;
}
