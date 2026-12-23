"use client";
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import type {NativeTool} from '@/lib/chart/nativeMath';
import {TOOLS,TOOL_GROUPS,isVolumeTool} from '@/lib/chart/drawingTools';
import {DRAWING_COLORS} from '@/lib/chart/nativeDrawing';
import type {ChartDrawings} from '@/hooks/useChartDrawings';
import {useLocale} from '@/i18n/LocaleProvider';
import {GuideButton,GuideModal,ToolGuideBody} from './guide/GuideLazy';

export const TOOLBAR_W=40;
const UI={
 magnet:'M5 3V11A6 6 0 0 0 17 11V3M5 7H9M13 7H17M9 3V11A2 2 0 0 0 13 11V3',
 stay:'M5 17 15 7 18 10 8 20H5ZM13 5 16 2 20 6 17 9M3 3 7 7',
 lock:'M6 10H16V19H6ZM8 10V7A3 3 0 0 1 14 7V10M11 13V16',
 unlock:'M6 10H16V19H6ZM8 10V7A3 3 0 0 1 13.6 5.6M11 13V16',
 eye:'M2 11C6 4 16 4 20 11C16 18 6 18 2 11ZM11 8.5A2.5 2.5 0 1 1 11 13.5A2.5 2.5 0 1 1 11 8.5Z',
 eyeOff:'M2 11C6 4 16 4 20 11C16 18 6 18 2 11ZM4 4 18 18',
 trash:'M4 6H18M7 6V19H15V6M9 3H13M10 9V16M12 9V16',
 undo:'M8 5 4 9 8 13M4 9H13A5 5 0 0 1 13 19H9',
 redo:'M14 5 18 9 14 13M18 9H9A5 5 0 0 0 9 19H13',
 tree:'M4 4H9V8H4ZM4 14H9V18H4ZM13 9H18V13H13ZM6.5 8V14M9 11H13',
 star:'M11 3 13.4 8 19 8.6 14.8 12.3 16 18 11 15.2 6 18 7.2 12.3 3 8.6 8.6 8Z',
 hide:'M14 5 8 11 14 17',
 show:'M8 5 14 11 8 17',
 clone:'M7 7H17V17H7ZM4 14V4H14',
};
function Icon({path,size=19}:{path:string;size?:number}){return <svg width={size} height={size} viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={path}/></svg>;}
const btn='relative flex h-8 w-8 shrink-0 items-center justify-center rounded-[5px] text-white/55 transition-colors hover:bg-white/[.07] hover:text-white disabled:pointer-events-none disabled:opacity-25 max-md:h-9 max-md:w-9';
const on='bg-[#254578] text-sky-200 ring-1 ring-inset ring-sky-400/40 hover:bg-[#2d548c] hover:text-sky-100';

type MenuItem={id:string;icon:string;label:string;hint?:string;active?:boolean;star?:boolean;onStar?:()=>void;onInfo?:()=>void;onSelect:()=>void};
function Flyout({anchor,title,items,onClose,menuRef}:{anchor:DOMRect;title:string;items:MenuItem[];onClose:()=>void;menuRef:React.RefObject<HTMLDivElement|null>}){
 const top=Math.max(8,Math.min(anchor.top,window.innerHeight-(items.length*32+44))),left=Math.max(8,Math.min(anchor.right+6,window.innerWidth-262));
 return createPortal(<div ref={menuRef} role="menu" aria-label={title} style={{top,left}} className="fixed z-[80] max-h-[calc(100vh-16px)] min-w-[236px] overflow-auto rounded-md border border-white/[.12] bg-[#0d1420]/[.98] p-1 shadow-[0_12px_40px_rgba(0,0,0,.55)] backdrop-blur" onKeyDown={e=>{if(e.key==='Escape')onClose();}}>
  <p className="px-2 pb-1 pt-1.5 text-ui-xs text-white/30">{title}</p>
  {items.map(item=><div key={item.id} className={`group flex items-center rounded ${item.active?'bg-accent/[.12] text-accent':'text-white/75 hover:bg-white/[.06]'}`}>
   <button type="button" role="menuitem" className="flex min-w-0 flex-1 items-center gap-2.5 px-2 py-1.5 text-left text-[12px]" onClick={()=>{item.onSelect();onClose();}}><Icon path={item.icon}/><span className="truncate">{item.label}</span>{item.hint&&<span className="ml-auto pl-3 font-mono text-ui-xs text-white/30">{item.hint}</span>}</button>
   {item.onInfo&&<button type="button" aria-label={`${item.label}: ?`} title="?" className="mr-0.5 inline-flex h-5 w-5 items-center justify-center rounded-full font-mono text-ui-xs text-white/25 opacity-0 transition-opacity hover:text-accent focus:opacity-100 group-hover:opacity-100 max-md:opacity-100" onClick={()=>{item.onInfo!();onClose();}}>?</button>}
   {item.onStar&&<button type="button" aria-label={item.star?'Remove from favourites':'Add to favourites'} aria-pressed={item.star} className={`mr-1 rounded p-1 ${item.star?'text-[#e5b66b]':'text-white/20 opacity-0 group-hover:opacity-100 focus:opacity-100'}`} onClick={item.onStar}><svg width="13" height="13" viewBox="0 0 22 22" fill={item.star?'currentColor':'none'} stroke="currentColor" strokeWidth="1.4" aria-hidden="true"><path d={UI.star}/></svg></button>}
  </div>)}
 </div>,document.body);
}

/** One panel slot: the main button runs the slot's current choice, the corner arrow (or a long press) opens the list. */
function Slot({id,open,setOpen,main,mainLabel,mainIcon,active,items,title,menuRef,menuOnly=false}:{id:string;open:string|null;setOpen:(v:string|null)=>void;main:()=>void;mainLabel:string;mainIcon:string;active:boolean;items:MenuItem[];title:string;menuRef:React.RefObject<HTMLDivElement|null>;menuOnly?:boolean}){
 const ref=useRef<HTMLDivElement>(null),press=useRef<number|null>(null),long=useRef(false);
 const [rect,setRect]=useState<DOMRect|null>(null);
 const toggle=()=>{if(!ref.current)return;setRect(ref.current.getBoundingClientRect());setOpen(open===id?null:id);};
 const many=items.length>1&&!menuOnly;
 return <div ref={ref} className="group/slot relative flex w-10 shrink-0 justify-center">
  <button type="button" title={mainLabel} aria-label={mainLabel} aria-pressed={active} className={`${btn} ${active?on:''}`}
   onPointerDown={()=>{long.current=false;if(many)press.current=window.setTimeout(()=>{long.current=true;toggle();},420);}}
   onPointerUp={()=>{if(press.current)window.clearTimeout(press.current);press.current=null;}} onPointerLeave={()=>{if(press.current)window.clearTimeout(press.current);press.current=null;}}
   onClick={()=>{if(long.current){long.current=false;return;}if(menuOnly){toggle();return;}if(many&&window.matchMedia('(hover: none)').matches){toggle();return;}main();setOpen(null);}}><Icon path={mainIcon}/></button>
  {many&&<button type="button" aria-label={title} aria-haspopup="menu" aria-expanded={open===id} className={`absolute right-0 top-0 flex h-8 w-2.5 items-end justify-center pb-0.5 text-white/25 transition-opacity hover:text-accent max-md:hidden ${open===id?'opacity-100 text-accent':'opacity-0 group-hover/slot:opacity-100'}`} onClick={toggle}><svg width="6" height="6" viewBox="0 0 6 6" aria-hidden="true"><path d="M6 0V6H0Z" fill="currentColor"/></svg></button>}
  {open===id&&rect&&typeof document!=='undefined'&&<Flyout anchor={rect} title={title} items={items} onClose={()=>setOpen(null)} menuRef={menuRef}/>}
 </div>;
}

function Divider(){return <div className="my-1 w-6 shrink-0 border-t border-white/[.09]"/>;}

/** Left drawing panel with the CoinGlass/TradingView structure and click logic, in Workbench style. */
/** Card of one drawing tool with a button that picks it. */
export function ToolCardModal({tool,onClose,onPick}:{tool:NativeTool|null;onClose:()=>void;onPick?:(t:NativeTool)=>void}){
 const ru=useLocale().locale==='ru';
 return <GuideModal open={!!tool} onClose={onClose} label={tool?TOOLS[tool][ru?'ru':'en']:''} footer={tool?<>{onPick&&<GuideButton primary onClick={()=>{onPick(tool);onClose();}}>{ru?'Выбрать инструмент':'Use this tool'}</GuideButton>}<GuideButton onClick={onClose}>{ru?'Закрыть':'Close'}</GuideButton></>:null}>{tool&&<ToolGuideBody tool={tool} ru={ru} showHeader/>}</GuideModal>;
}

export default function ChartDrawingToolbar({ctl}:{ctl:ChartDrawings}){
 const ru=useLocale().locale==='ru',host=useRef<HTMLDivElement>(null),menuRef=useRef<HTMLDivElement>(null),[open,setOpen]=useState<string|null>(null),[card,setCard]=useState<NativeTool|null>(null);
 useEffect(()=>{const close=(e:PointerEvent)=>{if(!host.current?.contains(e.target as Node)&&!menuRef.current?.contains(e.target as Node))setOpen(null);};document.addEventListener('pointerdown',close);return()=>document.removeEventListener('pointerdown',close);},[]);
 const name=(t:NativeTool)=>TOOLS[t][ru?'ru':'en'];
 const toolItem=(t:NativeTool):MenuItem=>({id:t,icon:TOOLS[t].icon,label:name(t),hint:TOOLS[t].hotkey,active:ctl.tool===t,star:ctl.prefs.favorites.includes(t),onStar:t==='crosshair'||t==='dot'||t==='move'?undefined:()=>ctl.toggleFavorite(t),onInfo:()=>setCard(t),onSelect:()=>ctl.setTool(t)});
 if(ctl.prefs.collapsed)return <button type="button" title={ru?'Показать панель рисования':'Show drawing toolbar'} aria-label={ru?'Показать панель рисования':'Show drawing toolbar'} className="absolute bottom-9 left-1 z-30 flex h-7 w-5 items-center justify-center rounded border border-white/10 bg-[#0b111a]/90 text-white/50 hover:text-accent" onClick={()=>ctl.updatePrefs({collapsed:false})}><Icon path={UI.show} size={14}/></button>;
 const slot=(id:string,title:string,main:()=>void,mainLabel:string,mainIcon:string,active:boolean,items:MenuItem[],menuOnly=false)=><Slot key={id} id={id} open={open} setOpen={setOpen} main={main} mainLabel={mainLabel} mainIcon={mainIcon} active={active} items={items} title={title} menuRef={menuRef} menuOnly={menuOnly}/>;
 const single=(label:string,icon:string,active:boolean,action:()=>void,disabled=false,key?:string)=><button key={key??label} type="button" title={label} aria-label={label} aria-pressed={active} disabled={disabled} className={`${btn} ${active?on:''}`} onClick={action}><Icon path={icon}/></button>;
 const hideLabel=ru?'Скрыть':'Hide',removeLabel=ru?'Удалить':'Remove';
 const anyHidden=ctl.hide.drawings||ctl.hide.volume;
 const objects:MenuItem[]=ctl.drawings.length?[...ctl.drawings].reverse().map(d=>({id:d.id!,icon:TOOLS[d.tool].icon,label:`${name(d.tool)}${d.hidden?ru?' · скрыт':' · hidden':''}${d.locked?' · 🔒':''}`,active:ctl.selected===d.id,onSelect:()=>ctl.setSelected(d.id!)})):[{id:'none',icon:UI.tree,label:ru?'На графике нет объектов':'No objects on the chart',onSelect:()=>{}}];
 const quick:NativeTool[]=["horizontal","trendline"];
 const toolGroup=(group:typeof TOOL_GROUPS[number])=>{
   const preferred=ctl.prefs.choice[group.id];
   const choices=group.tools.filter(t=>!quick.includes(t));
   const current=choices.includes(ctl.tool)?ctl.tool:group.id==="cursors"?ctl.cursor:choices.includes(preferred)?preferred:choices[0];
   return slot(group.id,ru?group.ru:group.en,()=>ctl.pickTool(current),name(current),TOOLS[current].icon,choices.includes(ctl.tool),group.tools.map(toolItem));
 };
 return <div ref={host} role="toolbar" aria-orientation="vertical" aria-label={ru?'Инструменты рисования':'Drawing tools'} className="absolute bottom-0 left-0 top-0 z-30 flex w-10 flex-col items-center gap-px overflow-y-auto overflow-x-hidden border-r border-white/[.08] bg-[#080c13]/[.97] py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" onPointerDown={e=>e.stopPropagation()} onKeyDown={e=>{if(e.key==='Escape')setOpen(null);}}>
  {toolGroup(TOOL_GROUPS[0])}
  {quick.map(t=>single(name(t),TOOLS[t].icon,ctl.tool===t,()=>ctl.pickTool(t),false,t))}
  {single(`${name('measure')} (Shift + ${ru?'клик':'click'})`,TOOLS.measure.icon,ctl.tool==='measure',()=>ctl.pickTool('measure'))}
  {single(ru?'Отменить (Ctrl+Z)':'Undo (Ctrl+Z)',UI.undo,false,ctl.undo,!ctl.canUndo)}
  {single(ru?'Повторить (Ctrl+Shift+Z)':'Redo (Ctrl+Shift+Z)',UI.redo,false,ctl.redo,!ctl.canRedo)}
  <Divider/>
  {TOOL_GROUPS.slice(1).map(toolGroup)}
  <Divider/>
  {single(name('zoom'),TOOLS.zoom.icon,ctl.tool==='zoom',()=>ctl.pickTool('zoom'))}
  <Divider/>
  {slot('magnet',ru?'Магнит':'Magnet',()=>ctl.setMagnetOn(!ctl.magnetOn),`${ru?'Магнит':'Magnet'} · ${ctl.prefs.magnet==='weak'?ru?'слабый':'weak':ru?'сильный':'strong'} (Ctrl)`,UI.magnet,ctl.magnetOn,[
   {id:'weak',icon:UI.magnet,label:ru?'Слабый магнит':'Weak magnet',hint:ru?'рядом с OHLC':'near OHLC',active:ctl.magnetOn&&ctl.prefs.magnet==='weak',onSelect:()=>{ctl.updatePrefs({magnet:'weak'});ctl.setMagnetOn(true);}},
   {id:'strong',icon:UI.magnet,label:ru?'Сильный магнит':'Strong magnet',hint:ru?'всегда к OHLC':'always OHLC',active:ctl.magnetOn&&ctl.prefs.magnet==='strong',onSelect:()=>{ctl.updatePrefs({magnet:'strong'});ctl.setMagnetOn(true);}},
  ])}
  {single(ru?'Оставаться в режиме рисования':'Stay in drawing mode',UI.stay,ctl.stay,()=>ctl.setStay(!ctl.stay))}
  {single(ctl.locked?ru?'Разблокировать рисунки':'Unlock all drawings':ru?'Заблокировать все рисунки':'Lock all drawings',ctl.locked?UI.lock:UI.unlock,ctl.locked,()=>ctl.setLocked(!ctl.locked))}
  {slot('hide',hideLabel,()=>ctl.setHide(anyHidden?{drawings:false,volume:false}:{drawings:true,volume:false}),anyHidden?ru?'Показать всё':'Show all':ru?'Скрыть рисунки':'Hide drawings',anyHidden?UI.eyeOff:UI.eye,anyHidden,[
   {id:'drawings',icon:UI.eyeOff,label:ru?'Скрыть рисунки':'Hide drawings',active:ctl.hide.drawings&&!ctl.hide.volume,onSelect:()=>ctl.setHide({drawings:!ctl.hide.drawings,volume:ctl.hide.volume})},
   {id:'volume',icon:TOOLS.fixedrangevp.icon,label:ru?'Скрыть профили объёма и VWAP':'Hide volume profiles and VWAP',active:ctl.hide.volume&&!ctl.hide.drawings,onSelect:()=>ctl.setHide({drawings:ctl.hide.drawings,volume:!ctl.hide.volume})},
   {id:'all',icon:UI.eyeOff,label:ru?'Скрыть всё':'Hide all',active:ctl.hide.drawings&&ctl.hide.volume,onSelect:()=>ctl.setHide(ctl.hide.drawings&&ctl.hide.volume?{drawings:false,volume:false}:{drawings:true,volume:true})},
  ])}
  <Divider/>
  {slot('remove',removeLabel,()=>ctl.removeWhere('drawings'),ru?'Удалить рисунки':'Remove drawings',UI.trash,false,[
   {id:'drawings',icon:UI.trash,label:ru?'Удалить рисунки':'Remove drawings',onSelect:()=>ctl.removeWhere('drawings')},
   {id:'volume',icon:TOOLS.fixedrangevp.icon,label:ru?'Удалить профили объёма и VWAP':'Remove volume profiles and VWAP',onSelect:()=>ctl.removeWhere('volume')},
   {id:'all',icon:UI.trash,label:ru?'Удалить всё (кроме закреплённых)':'Remove all (except locked)',onSelect:()=>ctl.removeWhere('all')},
  ])}
  <div className="mt-auto flex flex-col items-center gap-px pt-1">
   {slot('objects',ru?'Дерево объектов':'Object tree',()=>{},`${ru?'Дерево объектов':'Object tree'} · ${ctl.drawings.length}`,UI.tree,false,objects,true)}
   {single(ru?'Скрыть панель':'Hide toolbar',UI.hide,false,()=>ctl.updatePrefs({collapsed:true}))}
  </div>
  <ToolCardModal tool={card} onClose={()=>setCard(null)} onPick={t=>ctl.pickTool(t)}/>
 </div>;
}

/** Favourite tools in a small bar the trader can drag around the chart, like the floating favourites bar. */
export function DrawingFavoritesBar({ctl}:{ctl:ChartDrawings}){
 const ru=useLocale().locale==='ru',drag=useRef<{x:number;y:number;ox:number;oy:number}|null>(null),[pos,setPos]=useState(ctl.prefs.favBar);
 useEffect(()=>setPos(ctl.prefs.favBar),[ctl.prefs.favBar]);
 const list=ctl.prefs.favorites.filter(t=>t in TOOLS);
 if(!list.length||ctl.prefs.collapsed)return null;
 return <div role="toolbar" aria-label={ru?'Избранные инструменты':'Favourite tools'} className="absolute z-30 flex items-center gap-px rounded-md border border-white/[.1] bg-[#0b111a]/[.94] p-0.5 shadow-lg backdrop-blur max-md:hidden" style={{left:pos.x,top:pos.y}} onPointerDown={e=>e.stopPropagation()}>
  <span aria-hidden="true" className="flex h-7 w-3 cursor-grab items-center justify-center text-white/20 hover:text-white/50" onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);drag.current={x:e.clientX,y:e.clientY,ox:pos.x,oy:pos.y};}} onPointerMove={e=>{const d=drag.current;if(d)setPos({x:Math.max(0,d.ox+e.clientX-d.x),y:Math.max(0,d.oy+e.clientY-d.y)});}} onPointerUp={()=>{drag.current=null;ctl.updatePrefs({favBar:pos});}}>⋮</span>
  {list.map(t=><button key={t} type="button" title={TOOLS[t][ru?'ru':'en']} aria-label={TOOLS[t][ru?'ru':'en']} aria-pressed={ctl.tool===t} className={`${btn} h-7 w-7 ${ctl.tool===t?on:''}`} onClick={()=>ctl.pickTool(t)}><Icon path={TOOLS[t].icon} size={16}/></button>)}
 </div>;
}

/** Properties of the selected drawing: colour, width, text, lock, hide, clone and delete. */
export function DrawingInspector({ctl}:{ctl:ChartDrawings}){
 const ru=useLocale().locale==='ru',d=ctl.selectedDrawing,[card,setCard]=useState<NativeTool|null>(null);
 if(!d)return null;
 const id=d.id!,text=['text','callout','pricenote'].includes(d.tool);
 const icon=(label:string,path:string,action:()=>void,active=false):ReactNode=><button type="button" title={label} aria-label={label} aria-pressed={active} className={`${btn} h-7 w-7 ${active?on:''}`} onClick={action}><Icon path={path} size={16}/></button>;
 return <div role="toolbar" aria-label={ru?'Свойства рисунка':'Drawing properties'} className="absolute left-1/2 top-2 z-40 flex -translate-x-1/2 items-center gap-1 rounded-md border border-white/[.12] bg-[#0b111a]/[.96] px-1.5 py-1 shadow-xl backdrop-blur" onPointerDown={e=>e.stopPropagation()} onKeyDown={e=>e.stopPropagation()}>
  <span className="max-w-[140px] truncate px-1 font-mono text-ui-xs text-white/45">{TOOLS[d.tool][ru?'ru':'en']}</span>
  {!isVolumeTool(d.tool)||d.tool==='anchoredvwap'?<span className="flex items-center gap-0.5">{DRAWING_COLORS.map(c=><button key={c} type="button" aria-label={`${ru?'Цвет':'Colour'} ${c}`} aria-pressed={(d.color??DRAWING_COLORS[0])===c} className={`h-4 w-4 rounded-sm border ${(d.color??DRAWING_COLORS[0])===c?'border-white':'border-white/10'}`} style={{background:c}} onClick={()=>ctl.update(id,{color:c})}/>)}</span>:null}
  {!text&&<select aria-label={ru?'Толщина линии':'Line width'} className="h-6 rounded border border-white/10 bg-[#101824] px-1 font-mono text-ui-xs text-white/70" value={d.width??1.2} onChange={e=>ctl.update(id,{width:Number(e.target.value)})}>{[1,1.2,2,3,4].map(w=><option key={w} value={w}>{w}px</option>)}</select>}
  {text&&<input aria-label={ru?'Текст':'Text'} autoFocus className="h-6 w-40 rounded border border-white/15 bg-[#101824] px-1.5 text-[11px] text-white outline-none focus:border-accent/60" value={d.text??''} maxLength={160} onChange={e=>ctl.update(id,{text:e.target.value})} onKeyDown={e=>{if(e.key==='Enter'||e.key==='Escape')ctl.setSelected(null);}}/>}
  {icon(d.locked?ru?'Разблокировать':'Unlock':ru?'Заблокировать':'Lock',d.locked?UI.lock:UI.unlock,()=>ctl.update(id,{locked:!d.locked}),Boolean(d.locked))}
  {icon(d.hidden?ru?'Показать':'Show':ru?'Скрыть':'Hide',d.hidden?UI.eyeOff:UI.eye,()=>ctl.update(id,{hidden:!d.hidden}),Boolean(d.hidden))}
  {icon(ru?'Клонировать':'Clone',UI.clone,()=>ctl.clone(id))}
  {icon(ru?'Удалить (Del)':'Remove (Del)',UI.trash,()=>ctl.remove(id))}
  <button type="button" title={ru?'Карточка инструмента':'Tool card'} aria-label={ru?'Карточка инструмента':'Tool card'} className={`${btn} h-7 w-7 font-mono text-[12px]`} onClick={()=>setCard(d.tool)}>?</button>
  <ToolCardModal tool={card} onClose={()=>setCard(null)}/>
 </div>;
}
