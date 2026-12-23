import type {NativeTool} from "./nativeMath";
import type {Bi} from "./indicatorGuide";

/**
 * Cards for the drawing panel: what each tool is for, how to place it, and where the animated demo
 * puts its anchors. A demo anchor is [time 0..1 across the demo chart, price]: the price is 0..1 of
 * the visible range, or "h"/"l" to land on the high or low of the candle at that time, the way the
 * magnet does.
 */
export type DemoAnchor=[number,number|"h"|"l"];
export type ToolGuide={what:Bi;how:Bi;demo:DemoAnchor[];text?:string};

const g=(whatRu:string,whatEn:string,howRu:string,howEn:string,demo:DemoAnchor[],text?:string):ToolGuide=>({what:{ru:whatRu,en:whatEn},how:{ru:howRu,en:howEn},demo,text});
const TWO_RU="Два клика: начало и конец.",TWO_EN="Two clicks: start and end.";
const ONE_RU="Один клик в нужном месте.",ONE_EN="One click where you need it.";

export const TOOL_GUIDES:Record<NativeTool,ToolGuide>={
 crosshair:g("Курсор с перекрестием: показывает время и цену под мышью.","Crosshair cursor: shows time and price under the mouse.","Выберите и ведите мышью по графику.","Pick it and move over the chart.",[[.25,.4],[.7,.65]]),
 dot:g("Точечный курсор без линий, не закрывает свечи.","Dot cursor without lines, keeps candles clear.","Выберите и ведите мышью.","Pick it and move over the chart.",[[.3,.5],[.75,.6]]),
 move:g("Обычная стрелка: двигать график и рисунки.","Plain arrow: pan the chart and move drawings.","Тяните график или рисунок.","Drag the chart or a drawing.",[[.3,.5],[.7,.5]]),
 remover:g("Ластик: удаляет рисунок одним кликом.","Eraser: removes a drawing with one click.","Кликните по рисунку.","Click a drawing.",[[.5,.5]]),
 trendline:g("Линия между двумя точками: тренд, поддержка, сопротивление.","A line between two points: trend, support, resistance.","Кликните по двум минимумам или максимумам. Магнит (Ctrl) притягивает к OHLC.","Click two lows or two highs. The magnet (Ctrl) snaps to OHLC.",[[.12,"l"],[.62,"l"]]),
 ray:g("Луч: линия от первой точки, продолженная вправо.","Ray: a line from the first point, extended to the right.",TWO_RU,TWO_EN,[[.12,"l"],[.45,"l"]]),
 infoline:g("Линия с подписью: изменение цены в % и время между точками.","Line with a label: price change in % and time between points.",TWO_RU,TWO_EN,[[.2,"l"],[.58,"h"]]),
 extendedline:g("Линия, продолженная в обе стороны.","A line extended both ways.",TWO_RU,TWO_EN,[[.3,"l"],[.6,"l"]]),
 trendangle:g("Линия с углом наклона: насколько круто идёт тренд.","Line with its slope angle: how steep the trend is.",TWO_RU,TWO_EN,[[.2,"l"],[.58,"h"]]),
 horizontal:g("Горизонтальный уровень через весь график.","A horizontal level across the whole chart.",ONE_RU,ONE_EN,[[.5,"h"]]),
 horizontalray:g("Горизонтальный уровень от точки вправо.","A horizontal level from a point to the right.",ONE_RU,ONE_EN,[[.4,"h"]]),
 vertical:g("Вертикальная линия: отметить время события.","Vertical line: mark the time of an event.",ONE_RU,ONE_EN,[[.55,.5]]),
 crossline:g("Перекрестие из горизонтали и вертикали в одной точке.","A horizontal and a vertical line through one point.",ONE_RU,ONE_EN,[[.55,"h"]]),
 arrow:g("Линия со стрелкой: показать направление идеи.","Line with an arrowhead: show the direction of an idea.",TWO_RU,TWO_EN,[[.25,.3],[.7,.8]]),
 parallelchannel:g("Канал из двух параллельных линий: границы движения.","Channel of two parallel lines: the bounds of a move.","Две точки задают линию, третья задаёт ширину канала.","Two points set the line, a third sets the width.",[[.12,"l"],[.62,"l"],[.4,"h"]]),
 regression:g("Канал линейной регрессии по свечам между точками, ±2σ.","Linear regression channel over the candles between the points, ±2σ.","Кликните начало и конец участка.","Click the start and end of the stretch.",[[.1,.5],[.8,.5]]),
 fibonacci:g("Уровни коррекции 23,6–78,6% между двумя ценами.","Retracement levels 23.6–78.6% between two prices.","Кликните минимум, затем максимум движения.","Click the low, then the high of the move.",[[.12,"l"],[.55,"h"]]),
 fibextension:g("Уровни расширения: куда может дойти следующая волна.","Extension levels: where the next leg may reach.","Три клика: начало, вершина, конец отката.","Three clicks: start, top, end of the pullback.",[[.12,"l"],[.4,"h"],[.62,"l"]]),
 fibchannel:g("Канал с уровнями Фибоначчи параллельно тренду.","Channel with Fibonacci levels parallel to the trend.","Две точки линии и третья для ширины.","Two points of the line and a third for width.",[[.12,"l"],[.62,"l"],[.4,"h"]]),
 fibfan:g("Веер линий по уровням Фибоначчи из одной точки.","Fan of lines at Fibonacci levels from one point.",TWO_RU,TWO_EN,[[.12,"l"],[.55,"h"]]),
 fibtime:g("Временные зоны Фибоначчи: вероятные точки разворота во времени.","Fibonacci time zones: likely turning points in time.","Два клика задают единицу времени.","Two clicks set the time unit.",[[.1,.5],[.2,.5]]),
 abcd:g("Гармоническая модель ABCD: два равных движения с откатом.","Harmonic ABCD: two equal legs with a pullback.","Четыре клика по точкам A, B, C, D.","Four clicks on A, B, C, D.",[[.12,"l"],[.35,"h"],[.5,"l"],[.75,"h"]]),
 xabcd:g("Гармоническая модель XABCD с отношениями плеч.","Harmonic XABCD with leg ratios.","Пять кликов по X, A, B, C, D.","Five clicks on X, A, B, C, D.",[[.08,"l"],[.3,"h"],[.45,"l"],[.62,"h"],[.85,"l"]]),
 trianglepattern:g("Паттерн треугольник: сужение диапазона.","Triangle pattern: a narrowing range.","Четыре клика по вершинам.","Four clicks on the swings.",[[.15,"h"],[.35,"l"],[.55,"h"],[.75,"l"]]),
 elliott:g("Импульс Эллиотта из пяти волн.","Elliott impulse of five waves.","Шесть кликов: начало и вершины волн 1–5.","Six clicks: start and the tops of waves 1–5.",[[.05,"l"],[.22,"h"],[.33,"l"],[.55,"h"],[.68,"l"],[.9,"h"]]),
 longposition:g("Планировщик лонга: вход, цель и стоп с соотношением риск/прибыль.","Long position planner: entry, target and stop with reward/risk.","Клик по входу, второй по цели. Стоп тяните за нижнюю границу.","Click the entry, then the target. Drag the lower edge for the stop.",[[.35,.4],[.75,.8]]),
 shortposition:g("Планировщик шорта: вход, цель и стоп.","Short position planner: entry, target and stop.","Клик по входу, второй по цели.","Click the entry, then the target.",[[.35,.7],[.75,.3]]),
 daterange:g("Диапазон дат: сколько баров и времени прошло.","Date range: how many bars and how much time passed.",TWO_RU,TWO_EN,[[.25,.5],[.7,.5]]),
 pricerange:g("Ценовой диапазон: разница цен в $ и %.","Price range: price difference in $ and %.",TWO_RU,TWO_EN,[[.5,"l"],[.5,"h"]]),
 datepricerange:g("Диапазон цены и дат: изменение, время и объём за участок.","Date and price range: change, time and volume over the stretch.",TWO_RU,TWO_EN,[[.2,"l"],[.6,"h"]]),
 anchoredvwap:g("VWAP от выбранного бара: средняя цена сделок с этого момента.","VWAP from a chosen bar: the average trade price since then.","Кликните по бару, от которого считать.","Click the bar to start from.",[[.2,"l"]]),
 fixedrangevp:g("Профиль объёма за выбранный участок: где торговали больше всего, POC.","Volume profile over a chosen stretch: where most trading happened, POC.","Кликните начало и конец участка.","Click the start and end of the stretch.",[[.15,.5],[.7,.5]]),
 pen:g("Кисть: свободная линия от руки.","Brush: a freehand line.","Зажмите кнопку и рисуйте.","Hold the button and draw.",[[.15,.3],[.25,.45],[.35,.35],[.45,.55],[.55,.5],[.65,.7]]),
 highlighter:g("Маркер: широкая полупрозрачная линия для выделения.","Highlighter: a wide translucent line to mark an area.","Зажмите кнопку и ведите.","Hold the button and drag.",[[.2,.6],[.35,.62],[.5,.6],[.65,.63]]),
 rectangle:g("Прямоугольник: зона спроса или предложения.","Rectangle: a supply or demand zone.","Два клика по углам.","Two clicks on the corners.",[[.25,.35],[.6,.55]]),
 circle:g("Круг: выделить область.","Circle: highlight an area.","Центр и радиус.","Centre and radius.",[[.5,.5],[.6,.6]]),
 ellipse:g("Эллипс: выделить область свечей.","Ellipse: highlight a group of candles.","Два клика по углам.","Two clicks on the corners.",[[.3,.35],[.65,.65]]),
 triangle:g("Треугольник-фигура для пометок.","Triangle shape for notes.","Два клика задают размер.","Two clicks set the size.",[[.35,.35],[.65,.7]]),
 polyline:g("Ломаная из любого числа точек.","Polyline of any number of points.","Кликайте точки, двойной клик или Enter завершает.","Click the points, double click or Enter to finish.",[[.1,.3],[.3,.6],[.5,.4],[.7,.75]]),
 text:g("Текст на графике.","Text on the chart.","Клик, затем введите текст.","Click, then type.",[[.4,.75]],"Retest"),
 pricenote:g("Ценовая метка с текстом.","Price label with text.","Клик по цене.","Click the price.",[[.45,"h"]],"Target"),
 callout:g("Выноска с текстом.","Callout with text.","Клик по месту.","Click the spot.",[[.5,"h"]],"Breakout"),
 flag:g("Флажок: отметить событие.","Flag: mark an event.",ONE_RU,ONE_EN,[[.55,"h"]]),
 arrowup:g("Метка-стрелка вверх под свечой.","Up arrow mark under a candle.",ONE_RU,ONE_EN,[[.5,"l"]]),
 arrowdown:g("Метка-стрелка вниз над свечой.","Down arrow mark above a candle.",ONE_RU,ONE_EN,[[.5,"h"]]),
 measure:g("Линейка: быстрый замер без сохранения рисунка.","Measure: a quick measurement that is not saved.","Shift + клик, затем второй клик.","Shift + click, then a second click.",[[.25,"l"],[.6,"h"]]),
 zoom:g("Лупа: увеличить выделенную область.","Zoom: enlarge the selected area.","Выделите область двумя кликами.","Select an area with two clicks.",[[.3,.3],[.65,.7]]),
};
