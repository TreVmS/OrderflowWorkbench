import type {NativeTool} from "./nativeMath";

/**
 * Drawing tool catalog for the chart side panel. The grouping and click logic follow the panel
 * traders know from CoinGlass/TradingView (cursor, lines, Fibonacci, patterns, forecasting and
 * volume, shapes, annotations, then measure/zoom and the drawing switches). The icons are Workbench's
 * own 22×22 stroke paths.
 *
 * `points`: anchors a finished drawing has. 0 = not a drawing; -1 = freehand (drag); -2 = a
 * polyline closed by a double click, Enter or Escape.
 */
export type ToolSpec={id:NativeTool;ru:string;en:string;icon:string;points:number;hotkey?:string;volume?:boolean};

const T=(id:NativeTool,ru:string,en:string,icon:string,points:number,extra:Partial<ToolSpec>={}):ToolSpec=>({id,ru,en,icon,points,...extra});

export const TOOLS:Record<NativeTool,ToolSpec>={
 crosshair:T("crosshair","Перекрестие","Cross","M11 2V7M11 15V20M2 11H7M15 11H20M13 11a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z",0),
 dot:T("dot","Точка","Dot","M11 9.5A1.5 1.5 0 1 1 11 12.5A1.5 1.5 0 1 1 11 9.5ZM11 3V6M11 16V19M3 11H6M16 11H19",0),
 move:T("move","Стрелка","Arrow","M4 3 19 11 12 12 15.4 18 12.3 19.5 9.1 13.6 5 18Z",0),
 remover:T("remover","Ластик","Eraser","M3 14 13.5 3.5a1.5 1.5 0 0 1 2.1 0L19 7a1.5 1.5 0 0 1 0 2L9 19H7ZM8 9l6 6M9 19h11",0),
 trendline:T("trendline","Линия тренда","Trend line","M5.6 15.6 16.4 6.4M6 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0ZM20 5a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z",2,{hotkey:"Alt+T"}),
 ray:T("ray","Луч","Ray","M20 4 6 15M6.5 16.3a2.2 2.2 0 1 1-4.4 0 2.2 2.2 0 1 1 4.4 0ZM15 4h5v5",2),
 infoline:T("infoline","Информационная линия","Info line","M4 17 15 6M15 6h.01M4 17h.01M13 15H20M13 18H18",2),
 extendedline:T("extendedline","Продолженная линия","Extended line","M2 19 20 3M7 14.5h.01M15 7.5h.01",2),
 trendangle:T("trendangle","Угол тренда","Trend angle","M4 17 17 5M4 17H18M11 17C11 14.5 10 12.5 9 11.5",2),
 horizontal:T("horizontal","Горизонтальная линия","Horizontal line","M2 11H8.5M13.5 11H20M13.5 11a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0Z",1,{hotkey:"Alt+H"}),
 horizontalray:T("horizontalray","Горизонтальный луч","Horizontal ray","M7 11H20M7 11a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0ZM17 8l3 3-3 3",1,{hotkey:"Alt+J"}),
 vertical:T("vertical","Вертикальная линия","Vertical line","M11 2V8.5M11 13.5V20M13.5 11a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0Z",1,{hotkey:"Alt+V"}),
 crossline:T("crossline","Перекрёстная линия","Cross line","M11 2V20M2 11H20",1,{hotkey:"Alt+C"}),
 arrow:T("arrow","Стрелка-линия","Arrow line","M3 18 18 4M9.5 4H18v8.5",2),
 parallelchannel:T("parallelchannel","Параллельный канал","Parallel channel","M2 14 16 3M6 19 20 8M6 14l1.8-1.4M10 11l2-1.5M14.2 7.8 16 6.4",3),
 regression:T("regression","Канал регрессии","Regression trend","M3 16 19 6M3 20 19 10M3 12 19 2",2),
 fibonacci:T("fibonacci","Коррекция Фибоначчи","Fib retracement","M3 4H19M3 8H16M3 11H13M3 15H10M3 19H7M5 16l2-2M10 11l2-2M15 6l2-2",2,{hotkey:"Alt+F"}),
 fibextension:T("fibextension","Расширение Фибоначчи","Trend-based fib extension","M3 4H19M3 9H19M3 16H19M4 16 9 6 14 12",3),
 fibchannel:T("fibchannel","Канал Фибоначчи","Fib channel","M3 12 13 3M5 16 15 7M7 20 17 11",3),
 fibfan:T("fibfan","Веер Фибоначчи","Fib speed fan","M3 19 19 3M3 19 19 9M3 19 19 14M3 19H19",2),
 fibtime:T("fibtime","Временные зоны Фибоначчи","Fib time zone","M3 3V19M5.5 3V19M9 3V19M14 3V19M20 3V19",2),
 abcd:T("abcd","Модель ABCD","ABCD pattern","M3 17 8 6 13 13 19 4",4),
 xabcd:T("xabcd","Модель XABCD","XABCD pattern","M2 15 6 6 10 12 14 4 20 16M6 6 14 4M2 15 10 12",5),
 trianglepattern:T("trianglepattern","Треугольник","Triangle pattern","M3 6 8 16 13 8 19 13M3 6 13 8M8 16 19 13",4),
 elliott:T("elliott","Импульсная волна Эллиотта","Elliott impulse wave","M2 18 5 11 8 14 13 4 16 10 20 3",6),
 longposition:T("longposition","Длинная позиция","Long position","M3 3h16v16H3ZM3 14h16M11 12V6M8 9l3-3 3 3",2),
 shortposition:T("shortposition","Короткая позиция","Short position","M3 3h16v16H3ZM3 8h16M11 10v6M8 13l3 3 3-3",2),
 daterange:T("daterange","Диапазон дат","Date range","M3 4V18M19 4V18M5 11H17M8 8l-3 3 3 3M14 8l3 3-3 3",2),
 pricerange:T("pricerange","Ценовой диапазон","Price range","M4 3H18M4 19H18M11 5V17M8 8l3-3 3 3M8 14l3 3 3-3",2),
 datepricerange:T("datepricerange","Диапазон цены и дат","Date and price range","M4 13V4H13M9 18h9V9M5 17 17 5M12 5h5v5M5 12v5h5",2),
 anchoredvwap:T("anchoredvwap","Привязанный VWAP","Anchored VWAP","M3 17C7 17 8 9 12 9S17 5 19 4M3 17h.01M3 14V20",1,{volume:true}),
 fixedrangevp:T("fixedrangevp","Профиль объёма фиксированного диапазона","Fixed range volume profile","M3 2v18M6 4h5M6 7h9M6 10h14M6 13h7M6 16h10M6 19h4",2,{volume:true}),
 pen:T("pen","Кисть","Brush","M3 18l1-4L15 3l4 4L8 18l-5 1ZM12.5 5.5l4 4M4 14l4 4M12 19h7",-1),
 highlighter:T("highlighter","Маркер","Highlighter","M5 15 14 6 17 9 8 18ZM4 19H11",-1),
 rectangle:T("rectangle","Прямоугольник","Rectangle","M3 7v11h12M7 4h12v10M2 2h4v4H2zM16 16h4v4h-4z",2,{hotkey:"Alt+Shift+R"}),
 circle:T("circle","Круг","Circle","M18.5 11a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM11 11l5.3-5.3M11 11h.01",2),
 ellipse:T("ellipse","Эллипс","Ellipse","M11 6C17.5 6 20 8.5 20 11S17.5 16 11 16 2 13.5 2 11 4.5 6 11 6Z",2),
 triangle:T("triangle","Треугольник-фигура","Triangle","M11 3 20 18H2ZM11 3v3",2),
 polyline:T("polyline","Ломаная","Polyline","M3 17 8 7l6 6 5-9M2 16h2v2H2ZM7 6h2v2H7ZM13 12h2v2h-2ZM18 3h2v2h-2Z",-2),
 text:T("text","Текст","Text","M4 7V4h14v3M11 4v14M7 18h8",1),
 pricenote:T("pricenote","Ценовая метка","Price label","M3 8H14L19 11 14 14H3Z",1),
 callout:T("callout","Выноска","Callout","M3 4H19V13H10L6 18V13H3Z",1),
 flag:T("flag","Флажок","Flag mark","M6 19V3M6 4H17L14 8 17 12H6",1),
 arrowup:T("arrowup","Метка вверх","Arrow mark up","M11 4 17 11H13.5V18H8.5V11H5Z",1),
 arrowdown:T("arrowdown","Метка вниз","Arrow mark down","M11 18 17 11H13.5V4H8.5V11H5Z",1),
 measure:T("measure","Линейка","Measure","M2 15 15 2l5 5L7 20ZM5 12l2 2M8 9l3 3M11 6l2 2M14 3l3 3",2),
 zoom:T("zoom","Увеличить область","Zoom in","M15.5 9.5a6 6 0 1 1-12 0 6 6 0 1 1 12 0ZM14 14l5.5 5.5M6.5 9.5h6M9.5 6.5v6",2),
};

export type ToolGroup={id:string;ru:string;en:string;tools:NativeTool[]};

export const TOOL_GROUPS:ToolGroup[]=[
 {id:"cursors",ru:"Курсоры",en:"Cursors",tools:["crosshair","dot","move","remover"]},
 {id:"lines",ru:"Линии тренда",en:"Trend line tools",tools:["trendline","ray","infoline","extendedline","trendangle","horizontal","horizontalray","vertical","crossline","arrow","parallelchannel","regression"]},
 {id:"fib",ru:"Фибоначчи",en:"Fibonacci tools",tools:["fibonacci","fibextension","fibchannel","fibfan","fibtime"]},
 {id:"patterns",ru:"Паттерны",en:"Patterns",tools:["xabcd","abcd","trianglepattern","elliott"]},
 {id:"forecast",ru:"Прогноз, измерение и объём",en:"Forecasting, measurement and volume",tools:["longposition","shortposition","daterange","pricerange","datepricerange","fixedrangevp","anchoredvwap"]},
 {id:"shapes",ru:"Фигуры и кисти",en:"Shapes and brushes",tools:["pen","highlighter","rectangle","circle","ellipse","triangle","polyline"]},
 {id:"annotations",ru:"Аннотации",en:"Annotations",tools:["text","pricenote","callout","flag","arrowup","arrowdown"]},
];

/** Tools that draw something; the cursors and the eraser only point. */
export const isDrawingTool=(tool:NativeTool)=>TOOLS[tool].points!==0;
export const isCursorTool=(tool:NativeTool)=>tool==="crosshair"||tool==="dot"||tool==="move";
export const isVolumeTool=(tool:NativeTool)=>TOOLS[tool].volume===true;
/** Measure and zoom are gestures: they never land in the saved drawings. */
export const isTransientTool=(tool:NativeTool)=>tool==="measure"||tool==="zoom";

export function hotkeyTool(e:{key:string;code?:string;altKey:boolean;shiftKey:boolean;ctrlKey:boolean;metaKey:boolean}):NativeTool|null{
 if(!e.altKey||e.ctrlKey||e.metaKey)return null;
 const key=(e.code?.startsWith("Key")?e.code.slice(3):e.key).toUpperCase();
 const combo=`Alt+${e.shiftKey?"Shift+":""}${key}`;
 return (Object.values(TOOLS).find(t=>t.hotkey===combo)?.id)??null;
}
