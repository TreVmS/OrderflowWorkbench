"use client";
import {useLocale} from "@/i18n/LocaleProvider";
/** Shared retry action across disconnected data workspaces. */
export default function SourceUnavailable({area,title,detail,retry,retrying=false}:{area:string;title:string;detail:string;retry:()=>void;retrying?:boolean}){
 const ru=useLocale().locale==="ru";
 return <div className="flex min-h-56 flex-1 items-center justify-center overflow-auto p-4">
   <section data-source-unavailable={area} aria-label={title} className="w-full max-w-xl rounded-md border border-graphite-light bg-[#0b111a] px-5 py-4">
     <div className="mb-2 flex items-center gap-2 text-[11px] text-neon-ash"><span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#ce9c62]"/>{area}</div>
     <h2 className="text-base font-medium text-whiteout">{title}</h2><p className="mt-2 text-sm leading-relaxed text-neon-ash">{detail}</p>
     <div className="mt-4 flex flex-wrap items-center gap-4"><button type="button" disabled={retrying} onClick={retry} className="rounded border border-[#39506f] px-3 py-1.5 text-xs font-medium text-cloud hover:border-accent focus-visible:outline-accent disabled:opacity-50">{retrying?(ru?"Проверяем…":"Retrying…"):(ru?"Повторить":"Retry")}</button>
     </div>
   </section>
 </div>;
}
