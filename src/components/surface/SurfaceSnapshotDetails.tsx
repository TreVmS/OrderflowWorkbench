"use client";

import { useEffect, useId, useRef, useState } from "react";

/** An explicit local text selection. No clipboard access, background capture,
 * network request or storage is involved. */
export default function SurfaceSnapshotDetails({ snapshotKey, selectionKey, unavailable, read, ru }: {
  snapshotKey:string|null;selectionKey:string;unavailable:boolean;read:()=>string|null;ru:boolean;
}) {
  const title=useId(),how=useId();
  const panel=useRef<HTMLDialogElement>(null),text=useRef<HTMLTextAreaElement>(null),trigger=useRef<HTMLButtonElement>(null);
  const [captured,setCaptured]=useState<{key:string;selection:string;receipt:string}|null>(null);
  const current=!unavailable&&captured?.selection===selectionKey?captured:null;
  useEffect(()=>{
    if(captured&&!current)setCaptured(null);
  },[captured,current]);
  useEffect(()=>{
    const dialog=panel.current;
    if(current&&dialog&&!dialog.open)dialog.showModal();
    return ()=>{if(dialog?.open)dialog.close();};
  },[current]);
  const l=(en:string,rus:string)=>ru?rus:en;
  const status=current?.key===snapshotKey ? l("Captured when you opened these details. This is a reference, not a saved market snapshot.","Зафиксировано при открытии деталей. Это сведения о снимке, а не сохранённые рыночные данные.")
    : snapshotKey ? l("The surface has updated. These details still refer to the view you opened.","Поверхность обновилась. Эти детали относятся к виду, который был показан при открытии.")
    : l("No fresh surface is showing now. These are the earlier displayed details.","Сейчас свежая поверхность не показана. Это детали предыдущего вида.");
  return <>
    <button type="button" ref={trigger} className="sf-snapshot-details-button" aria-label={l("Snapshot details","Детали снимка")}
      aria-haspopup="dialog" disabled={snapshotKey===null||unavailable} onClick={()=>{
        if(snapshotKey===null||unavailable)return;
        const receipt=read();
        if(receipt)setCaptured({key:snapshotKey,selection:selectionKey,receipt});
      }}>{l("Details","Детали")}</button>
    {current&&<dialog ref={panel} className="sf-receipt" aria-labelledby={title} aria-describedby={how} onClose={()=>{
      setCaptured(null);trigger.current?.focus({preventScroll:true});
    }}>
      <header className="sf-receipt__bar">
        <h2 id={title}>{l("Displayed surface details","Детали показанной поверхности")}</h2>
        <button type="button" className="sf-receipt__button" onClick={()=>panel.current?.close()}>{l("Close","Закрыть")}</button>
      </header>
      <p className="sf-receipt__status" role="status">{status}</p>
      <textarea ref={text} readOnly rows={Math.min(18,current.receipt.split("\n").length+2)} value={current.receipt} aria-label={l("Surface reference text","Текст сведений о поверхности")} />
      <div className="sf-receipt__footer">
        <button type="button" className="sf-receipt__button" onClick={()=>{text.current?.focus();text.current?.select();}}>{l("Select text","Выделить текст")}</button>
        <p id={how}>{l("Copy with ⌘/Ctrl+C, or use your device’s Copy command.","Скопируйте через ⌘/Ctrl+C или меню устройства.")}</p>
      </div>
    </dialog>}
  </>;
}
