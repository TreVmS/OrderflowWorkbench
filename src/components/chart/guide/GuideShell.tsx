import {useEffect,type ReactNode} from "react";
import {createPortal} from "react-dom";

// The modal, buttons and chip are small and sit in the Chart startup path; the card bodies (guide text,
// demos) live in GuideCard and are loaded only when a card opens (see GuideLazy).
/** Centered card on desktop, bottom sheet on a phone. */
export function GuideModal({open,onClose,label,children,footer}:{open:boolean;onClose:()=>void;label:string;children:ReactNode;footer?:ReactNode}){
 useEffect(()=>{if(!open)return;const k=(e:KeyboardEvent)=>{if(e.key==="Escape"){e.stopPropagation();onClose();}};window.addEventListener("keydown",k,true);return()=>window.removeEventListener("keydown",k,true);},[open,onClose]);
 if(!open||typeof document==="undefined")return null;
 return createPortal(<div className="fixed inset-0 z-[400] flex items-end justify-center sm:items-center" onPointerDown={e=>e.stopPropagation()}>
  <button type="button" aria-label={label} className="absolute inset-0 cursor-default bg-black/60 backdrop-blur-[2px]" onClick={onClose}/>
  <div role="dialog" aria-modal="true" aria-label={label} className="guide-card relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-lg border border-graphite-light bg-blackout shadow-2xl shadow-black/70 sm:max-w-[30rem] sm:rounded-lg">
   <button type="button" onClick={onClose} aria-label="✕" className="absolute right-2 top-2 z-10 rounded px-1.5 py-0.5 font-mono text-[11px] text-neon-ash transition-colors hover:bg-white/[0.06] hover:text-whiteout">✕</button>
   <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4 pt-3.5">{children}</div>
   {footer&&<footer className="flex shrink-0 gap-2 border-t border-graphite-light/80 px-4 py-2.5">{footer}</footer>}
  </div>
 </div>,document.body);
}

export function GuideButton({children,onClick,primary=false}:{children:ReactNode;onClick:()=>void;primary?:boolean}){
 return <button type="button" onClick={onClick} className={`inline-flex h-7 flex-1 items-center justify-center rounded border font-mono text-[11px] leading-none transition-colors ${primary?"border-neon-glow/50 bg-neon-glow/[0.16] text-whiteout hover:bg-neon-glow/[0.26]":"border-white/15 bg-white/[0.06] text-whiteout hover:border-white/30 hover:bg-white/[0.1]"}`}>{children}</button>;
}

/** Small "?" chip that opens a card; stops the click from toggling the row it sits in. */
export function InfoChip({onClick,label}:{onClick:()=>void;label:string}){
 return <span role="button" tabIndex={0} aria-label={label} title={label} onClick={e=>{e.stopPropagation();e.preventDefault();onClick();}} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.stopPropagation();e.preventDefault();onClick();}}} className="inline-flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/15 font-mono text-ui-xs leading-none text-gray-500 transition-colors hover:border-neon-glow/60 hover:text-[#8fbaff] focus:outline-none focus-visible:border-neon-glow">?</span>;
}
