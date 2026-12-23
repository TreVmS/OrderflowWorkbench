"use client";
import { useEffect, useRef, useState } from "react";
import { useLocale } from "@/i18n/LocaleProvider";

/** The same sanitized document is previewed and downloaded. */
export default function ModelReportButton({report,filename,className}:{report:string;filename:string;className?:string}) {
  const ru=useLocale().locale==="ru";
  const [open,setOpen]=useState(false),[url,setUrl]=useState("");
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    if(!open)return;
    const blobUrl=URL.createObjectURL(new Blob([report],{type:"text/markdown;charset=utf-8"}));
    setUrl(blobUrl);dialog.current?.showModal();
    return ()=>{URL.revokeObjectURL(blobUrl);dialog.current?.close();setUrl("");};
  },[open,report]);
  return <>
    <button type="button" onClick={()=>setOpen(true)} className={className}>{ru?"Отчёт":"Report"} ↗</button>
    <dialog ref={dialog} aria-labelledby="labs-report-title" onClose={()=>setOpen(false)} className="m-auto w-[min(760px,calc(100%-24px))] max-w-none overflow-hidden rounded-lg border border-white/15 bg-[#0b1019] p-0 text-[#d8e0ee] shadow-2xl backdrop:bg-black/75">
      <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
        <h2 className="text-sm" id="labs-report-title">{ru?"Workbench Labs · отчёт о модели":"Workbench Labs · model report"}</h2>
        <button type="button" aria-label={ru?"Закрыть отчёт":"Close report"} onClick={()=>setOpen(false)} className="rounded px-2 py-1 text-white/50 hover:bg-white/10">×</button>
      </div>
      <pre className="max-h-[65vh] overflow-auto whitespace-pre-wrap break-words px-4 py-3 font-mono text-[11px] leading-relaxed text-white/70">{report}</pre>
      <div className="flex items-center justify-between gap-3 border-t border-white/10 px-4 py-3 text-xs">
        <span className="text-white/40">{ru?"Агрегированная статистика":"Aggregate statistics"}</span>
        <a href={url||undefined} download={filename} className="rounded border border-accent/30 px-3 py-1.5 text-accent hover:bg-accent/10">{ru?"Скачать .md ↓":"Download .md ↓"}</a>
      </div>
    </dialog>
  </>;
}
