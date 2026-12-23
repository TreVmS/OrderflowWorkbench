/**
 * Short cards for every chart indicator: what it shows, how to read it, its default levels and
 * the synthetic market the animated demo runs on. Custom indicators have their own card; catalog
 * metrics and model readings get a card by keyword, then by folder, so a new metric from the API
 * still opens a sensible card. Texts are Workbench's own.
 */

export type Bi = { ru: string; en: string };
/** Synthetic market for the demo: each one shows the indicator where it says something. */
export type DemoScenario = "swing" | "trend" | "range" | "burst";

export interface IndicatorGuide {
  /** One or two sentences: what the line measures. */
  what: Bi;
  /** How to read it, two or three short points. They are also the captions of the demo. */
  read: Bi[];
  /** Horizontal guide levels drawn by default in the pane. */
  levels?: number[];
  /** Fixed value range of the pane (RSI 0..100). */
  bounds?: [number, number];
  scenario: DemoScenario;
  /** Param the demo slider changes; the first number param when absent. */
  focus?: string;
  /** Drawn on the price chart instead of a pane (moving averages). */
  overlay?: boolean;
  /** Short tags under the title. */
  tags?: Bi[];
  /**
   * What the demo computes for ids the browser cannot compute itself: a custom indicator id or a
   * shape from demoPaint (volume, cvd, prob, liq, oi). Custom indicators demo themselves.
   */
  proxy?: string;
  /** Demo series type when it differs from the indicator's own. */
  demoKind?: "line" | "histogram";
}

const b = (ru: string, en: string): Bi => ({ ru, en });

const TAG = {
  momentum: b("импульс", "momentum"),
  trend: b("тренд", "trend"),
  vol: b("волатильность", "volatility"),
  stats: b("статистика", "statistics"),
  volume: b("объём", "volume"),
  liquidity: b("ликвидность", "liquidity"),
  overlay: b("на цене", "on price"),
  oscillator: b("осциллятор", "oscillator"),
  derivatives: b("деривативы", "derivatives"),
  model: b("модель", "model"),
};

export const CUSTOM_GUIDES: Record<string, IndicatorGuide> = {
  "custom.rsi": {
    what: b(
      "Индекс относительной силы: доля роста в среднем движении цены за период, от 0 до 100. Сглаживание по Уайлдеру.",
      "Relative strength: the share of up-moves in the average price move over the period, 0 to 100, Wilder smoothing.",
    ),
    read: [
      b("Выше 70: рост был сильным и долгим, рынок перегрет.", "Above 70: the rise was strong and long, the market is stretched."),
      b("Ниже 30: падение выдохлось или перепродано.", "Below 30: the fall is stretched or oversold."),
      b("Цена делает новый максимум, а RSI нет: импульс слабеет (дивергенция).", "Price makes a new high and RSI does not: momentum is fading (divergence)."),
    ],
    levels: [70, 50, 30],
    bounds: [0, 100],
    scenario: "swing",
    tags: [TAG.momentum, TAG.oscillator],
  },
  "custom.sma": {
    what: b("Простое среднее цены за N баров. Убирает шум и показывает направление.", "Plain average of the price over N bars. Removes noise and shows direction."),
    read: [
      b("Цена над средней и средняя растёт: восходящий тренд.", "Price above a rising average: uptrend."),
      b("Пересечение цены и средней: возможная смена направления.", "Price crossing the average: a possible change of direction."),
      b("Чем больше период, тем позже и надёжнее сигнал.", "A longer period gives later but steadier signals."),
    ],
    scenario: "trend",
    overlay: true,
    tags: [TAG.trend, TAG.overlay],
  },
  "custom.ema": {
    what: b("Экспоненциальное среднее: свежие бары весят больше, поэтому линия быстрее реагирует, чем SMA.", "Exponential average: recent bars weigh more, so it reacts faster than an SMA."),
    read: [
      b("Цена держится над EMA: покупатели контролируют движение.", "Price holding above the EMA: buyers are in control."),
      b("Откат к EMA в тренде часто служит опорой.", "A pullback to the EMA in a trend often acts as support."),
      b("Две EMA разных периодов: пересечение быстрой и медленной.", "Two EMAs of different length: watch the fast one cross the slow one."),
    ],
    scenario: "trend",
    overlay: true,
    tags: [TAG.trend, TAG.overlay],
  },
  "custom.macd": {
    what: b(
      "Разница быстрой и медленной EMA (линия MACD), её EMA (сигнальная) и разница между ними (гистограмма).",
      "Fast EMA minus slow EMA (MACD line), its EMA (signal) and the gap between them (histogram).",
    ),
    read: [
      b("Гистограмма выше нуля и растёт: импульс вверх набирает силу.", "Histogram above zero and growing: upward momentum is building."),
      b("Смена знака гистограммы: линия MACD пересекла сигнальную.", "Histogram changing sign: the MACD line crossed the signal."),
      b("Столбцы уменьшаются при росте цены: импульс выдыхается.", "Bars shrinking while price rises: momentum is fading."),
    ],
    levels: [0],
    scenario: "swing",
    focus: "fast",
    tags: [TAG.momentum, TAG.trend],
  },
  "custom.atr": {
    what: b("Средний истинный диапазон: сколько цена обычно проходит за бар, с учётом гэпов.", "Average true range: how far price usually travels in one bar, gaps included."),
    read: [
      b("ATR растёт: рынок ускоряется, стопы нужны шире.", "Rising ATR: the market speeds up, stops need more room."),
      b("ATR у минимумов: сжатие, часто перед сильным движением.", "ATR near its lows: compression, often before a large move."),
      b("Направление цены ATR не показывает, только размах.", "ATR shows range, not direction."),
    ],
    scenario: "burst",
    tags: [TAG.vol],
  },
  "custom.vol_sma": {
    what: b("Среднее объёма за N баров: обычный уровень активности.", "Average volume over N bars: the usual level of activity."),
    read: [
      b("Объём бара выше среднего: движение поддержано участниками.", "Bar volume above the average: the move has participation."),
      b("Рост цены на падающем объёме: интерес слабеет.", "Price rising on falling volume: interest is thinning."),
    ],
    scenario: "burst",
    tags: [TAG.volume],
  },
  "custom.log_return_x": {
    what: b("Логарифмическая доходность за X баров: ln(цена сейчас / цена X баров назад).", "Log return over X bars: ln(price now / price X bars ago)."),
    read: [
      b("Выше нуля: цена выше, чем X баров назад.", "Above zero: price is higher than X bars ago."),
      b("Экстремумы показывают самые резкие рывки за окно.", "Extremes mark the sharpest moves over the window."),
      b("Значения складываются: 0,01 ≈ +1%.", "Values add up: 0.01 ≈ +1%."),
    ],
    levels: [0],
    scenario: "swing",
    tags: [TAG.momentum, TAG.stats],
  },
  "custom.rv_cc": {
    what: b("Реализованная волатильность по закрытиям: годовое стандартное отклонение доходностей, %.", "Realized volatility from closes: annualized standard deviation of returns, %."),
    read: [
      b("Растёт: рынок стал нервнее, движения шире.", "Rising: the market got jumpier, moves are wider."),
      b("Сравнивайте с прошлыми уровнями этого же инструмента.", "Compare with past levels of the same instrument."),
    ],
    scenario: "burst",
    tags: [TAG.vol, TAG.stats],
  },
  "custom.rv_parkinson": {
    what: b("Волатильность Паркинсона по максимуму и минимуму бара. Точнее оценки по закрытиям при той же длине окна.", "Parkinson volatility from each bar's high and low. More precise than close-to-close for the same window."),
    read: [
      b("Выше close-to-close: внутри баров ходят сильнее, чем видно по закрытиям.", "Above close-to-close: bars swing more inside than closes show."),
      b("Растёт: размах баров увеличивается.", "Rising: bar ranges are expanding."),
    ],
    scenario: "burst",
    tags: [TAG.vol, TAG.stats],
  },
  "custom.rv_gk": {
    what: b("Волатильность Гармана–Класса: использует открытие, максимум, минимум и закрытие бара.", "Garman–Klass volatility: uses each bar's open, high, low and close."),
    read: [
      b("Эффективная оценка для рынков без гэпов.", "An efficient estimate for markets without gaps."),
      b("Резкий рост: начался всплеск волатильности.", "A sharp rise: a volatility burst has started."),
    ],
    scenario: "burst",
    tags: [TAG.vol, TAG.stats],
  },
  "custom.rv_yz": {
    what: b("Волатильность Янга–Чжана: учитывает гэпы открытия и движение внутри бара, не зависит от тренда.", "Yang–Zhang volatility: accounts for opening gaps and intrabar moves, unaffected by drift."),
    read: [
      b("Самая полная оценка из четырёх, подходит для любых таймфреймов.", "The most complete of the four estimators, fits any timeframe."),
      b("Растёт: риск на бар выше, позицию стоит уменьшить.", "Rising: risk per bar is higher, size down."),
    ],
    scenario: "burst",
    tags: [TAG.vol, TAG.stats],
  },
  "custom.zscore": {
    what: b("Z-оценка: на сколько стандартных отклонений цена ушла от своего скользящего среднего.", "Z-score: how many standard deviations price is from its rolling mean."),
    read: [
      b("Выше +2 или ниже −2: цена далеко от нормы окна.", "Above +2 or below −2: price is far from the window's norm."),
      b("Во флэте крайние значения часто возвращаются к нулю.", "In a range, extremes tend to return to zero."),
      b("В сильном тренде z может долго держаться у края.", "In a strong trend z can stay near the edge for long."),
    ],
    levels: [2, 0, -2],
    scenario: "range",
    tags: [TAG.stats, TAG.oscillator],
  },
  "custom.pct_b": {
    what: b("Bollinger %B: где закрытие внутри полос среднее ± k·σ. 0 = нижняя полоса, 1 = верхняя.", "Bollinger %B: where the close sits inside mean ± k·σ bands. 0 = lower band, 1 = upper band."),
    read: [
      b("Выше 1: закрытие за верхней полосой, сильный выход вверх.", "Above 1: close beyond the upper band, a strong push up."),
      b("Ниже 0: закрытие под нижней полосой.", "Below 0: close under the lower band."),
      b("Около 0,5: цена у среднего.", "Near 0.5: price at the mean."),
    ],
    levels: [1, 0.5, 0],
    scenario: "range",
    tags: [TAG.stats, TAG.oscillator],
  },
  "custom.hurst": {
    what: b("Показатель Херста через variance ratio: склонность рынка продолжать движение или возвращаться.", "Hurst exponent from the variance ratio: whether the market tends to continue or revert."),
    read: [
      b("H > 0,5: движения продолжаются, работают трендовые идеи.", "H > 0.5: moves persist, trend ideas fit."),
      b("H < 0,5: движения откатываются, работает возврат к среднему.", "H < 0.5: moves revert, mean reversion fits."),
      b("Около 0,5: для этого окна нет явного преобладания продолжения или возврата.", "Near 0.5: neither persistence nor reversion dominates in this window."),
      b("Период q должен быть меньше окна: для оценки разброса нужны хотя бы две q-барные доходности в пределах того же окна.", "The lag q must be shorter than the window so it contains at least two q-bar returns for the sample variance."),
    ],
    levels: [0.5],
    scenario: "trend",
    focus: "window",
    tags: [TAG.stats, TAG.trend],
  },
  "custom.efficiency": {
    what: b("Коэффициент эффективности Кауфмана: чистое смещение цены, делённое на весь пройденный путь.", "Kaufman efficiency ratio: net price change divided by the whole path travelled."),
    read: [
      b("Ближе к 1: цена идёт почти по прямой, тренд чистый.", "Close to 1: price moves almost in a straight line, a clean trend."),
      b("Ближе к 0: много шума и разворотов.", "Close to 0: lots of noise and reversals."),
    ],
    levels: [0.6, 0.3],
    scenario: "trend",
    tags: [TAG.trend, TAG.stats],
  },
  "custom.autocorr": {
    what: b("Автокорреляция доходностей: связаны ли соседние бары по направлению.", "Return autocorrelation: whether neighbouring bars move the same way."),
    read: [
      b("Выше нуля: за ростом чаще следует рост (импульс).", "Above zero: up bars tend to follow up bars (momentum)."),
      b("Ниже нуля: за ростом чаще следует откат (разворот).", "Below zero: up bars tend to be followed by pullbacks (reversal)."),
    ],
    levels: [0],
    scenario: "range",
    focus: "window",
    tags: [TAG.stats],
  },
  "custom.half_life": {
    what: b("Полупериод возврата к среднему: за сколько баров отклонение цены сокращается вдвое.", "Mean-reversion half-life: how many bars it takes for a deviation to halve."),
    read: [
      b("Короткий полупериод: отклонения быстро гаснут.", "Short half-life: deviations fade quickly."),
      b("Пусто: в окне нет возврата к среднему, рынок трендовый.", "Empty: no mean reversion in the window, the market trends."),
    ],
    scenario: "range",
    focus: "window",
    tags: [TAG.stats],
  },
  "custom.ret_skew": {
    what: b("Асимметрия доходностей: какие хвосты длиннее, вверх или вниз.", "Return skewness: which tail is longer, up or down."),
    read: [
      b("Ниже нуля: редкие, но резкие падения.", "Below zero: rare but sharp drops."),
      b("Выше нуля: редкие резкие рывки вверх.", "Above zero: rare sharp spikes up."),
    ],
    levels: [0],
    scenario: "burst",
    focus: "window",
    tags: [TAG.stats],
  },
  "custom.ret_kurt": {
    what: b("Эксцесс доходностей: насколько часто бывают экстремальные бары по сравнению с нормальным распределением.", "Excess kurtosis: how often extreme bars happen compared with a normal distribution."),
    read: [
      b("0: хвосты как у нормального распределения.", "0: tails like a normal distribution."),
      b("Большие значения: толстые хвосты, нужны запасы по риску.", "High values: fat tails, leave room in risk."),
    ],
    levels: [0],
    scenario: "burst",
    focus: "window",
    tags: [TAG.stats, TAG.vol],
  },
  "custom.liquidations": {
    what: b(
      "Зарегистрированные ликвидации по свечам: сколько долларов позиций закрыто принудительно в каждом баре. Лонги ниже нуля, шорты выше. Только то, что Feed увидел в публичных потоках бирж.",
      "Registered liquidations per candle: dollars of positions force-closed in each bar. Longs below zero, shorts above. Only what Feed saw on the public venue feeds.",
    ),
    read: [
      b("Высокий столбец вниз: выбивали лонги, продавцы давили цену.", "A tall bar down: longs were flushed, sellers pushed price."),
      b("Высокий столбец вверх: выбивали шорты, покупатели гнали цену.", "A tall bar up: shorts were flushed, buyers pushed price."),
      b("Пусто слева: данных за это время нет, это не ноль. Часть бирж отдаёт ликвидации выборочно, суммы могут быть занижены.", "Empty on the left: no data for that time, which is not zero. Some venues publish liquidations sampled, so sums can be understated."),
    ],
    levels: [0],
    scenario: "burst",
    proxy: "liq",
    demoKind: "histogram",
    tags: [TAG.derivatives, TAG.liquidity],
  },
  "custom.onchain": {
    what: b(
      "Ончейн по монете графика (BTC, ETH, SOL, ARB, BNB, TRX): чистый поток на биржи за сутки, резервы бирж во всех сетях (ETH вместе с Arbitrum, Base и BNB Chain), крупные переводы на биржи и с бирж за час (BTC и ETH) или общее предложение стейблкоинов. Считается по опубликованным адресам бирж, поэтому видна только часть движения.",
      "On-chain for the chart's coin (BTC, ETH, SOL, ARB, BNB, TRX): daily exchange net flow, exchange reserves across chains (ETH includes Arbitrum, Base and BNB Chain), hourly large transfers to and from exchanges (BTC and ETH), or total stablecoin supply. Built from the exchanges' published wallets, so it shows only part of the movement.",
    ),
    read: [
      b("Столбец вверх: монеты пришли на биржи, их можно продать.", "A bar up: coins arrived at exchanges, where they can be sold."),
      b("Столбец вниз: монеты ушли с бирж, обычно в хранение.", "A bar down: coins left exchanges, usually into storage."),
      b("Суточные значения держатся на всех свечах дня. Пусто: данных нет, это не ноль. Дни, когда биржа добавила кошельки, исключены.", "A daily value stays on every candle of the day. Empty means no data, not zero. Days when an exchange added wallets are left out."),
    ],
    levels: [0],
    scenario: "burst",
    demoKind: "histogram",
    tags: [TAG.liquidity, TAG.volume],
  },
  "custom.amihud": {
    what: b("Неликвидность Амихуда: среднее движение цены на каждый $1 млн оборота.", "Amihud illiquidity: average price move per $1M traded."),
    read: [
      b("Растёт: рынок тоньше, крупная заявка двигает цену сильнее.", "Rising: the market is thinner, a large order moves price more."),
      b("Падает: ликвидность возвращается.", "Falling: liquidity is coming back."),
    ],
    scenario: "burst",
    tags: [TAG.liquidity, TAG.volume],
  },
  "custom.vwap": {
    what: b("VWAP сессии: цена свечи HLC3 = (максимум + минимум + закрытие) / 3, взвешенная по объёму с начала дня, понедельника или месяца по UTC. Полосы ±1σ используют те же веса. Это расчёт по свечам, не по отдельным сделкам.", "Session VWAP: candle HLC3 = (high + low + close) / 3 weighted by volume since the start of the UTC day, Monday or month. The ±1σ bands use the same weights. This uses candles, not individual trades."),
    read: [
      b("Цена выше линии: она выше взвешенной цены свечей за наблюдаемую часть периода.", "Price above the line is above the weighted candle price for the observed part of the period."),
      b("Полосы показывают взвешенный разброс наблюдаемых цен, а не вероятность возврата к VWAP.", "The bands show the weighted spread of the observed prices, not the chance of returning to VWAP."),
      b("При пропуске свечи или неизвестном вкладе линия и полосы исчезают до начала нового периода или пока не догрузится недостающая история. При подтверждённом нулевом объёме значение не меняется.", "A missing candle or unknown contribution blanks the line and bands until the next UTC period starts or the missing history is restored. A reported zero volume leaves the value unchanged."),
    ],
    scenario: "range",
    overlay: true,
    tags: [TAG.volume, TAG.overlay],
  },
  "custom.vwap_dev": {
    what: b("Отклонение закрытия от скользящего VWAP, в процентах.", "Distance of the close from the rolling VWAP, in percent."),
    read: [
      b("Выше нуля: цена дороже средней цены сделок окна.", "Above zero: price is above the window's average trade price."),
      b("Большие отклонения часто сокращаются к нулю.", "Large deviations often shrink back toward zero."),
    ],
    levels: [0],
    scenario: "range",
    tags: [TAG.volume, TAG.stats],
  },
};

/** Catalog metrics and model outputs: matched by id, first hit wins. */
const KEYWORD_GUIDES: { test: RegExp; guide: IndicatorGuide }[] = [
  {
    test: /funding/,
    guide: {
      what: b("Ставка финансирования перпетуала: кто платит за удержание позиции, лонги или шорты.", "Perpetual funding rate: who pays to hold the position, longs or shorts."),
      read: [
        b("Выше нуля: лонги платят шортам, перевес покупателей.", "Above zero: longs pay shorts, buyers dominate."),
        b("Резкий рост вместе с ценой: толпа в лонгах, риск выноса.", "A spike with price: the crowd is long, squeeze risk."),
        b("Ниже нуля: перевес шортов.", "Below zero: shorts dominate."),
      ],
      levels: [0],
      scenario: "swing",
      proxy: "custom.log_return_x",
      tags: [TAG.derivatives],
    },
  },
  {
    test: /liquidat/,
    guide: {
      what: b("Принудительные закрытия позиций на биржах за бар, в долларах.", "Forced position closes across venues per bar, in dollars."),
      read: [
        b("Пик ликвидаций лонгов: каскад продаж, часто рядом локальное дно.", "A long-liquidation spike: a selling cascade, often near a local low."),
        b("Пик ликвидаций шортов: вынос вверх.", "A short-liquidation spike: a squeeze up."),
      ],
      scenario: "burst",
      proxy: "liq",
      demoKind: "histogram",
      tags: [TAG.derivatives, TAG.volume],
    },
  },
  {
    test: /open_interest|(^|[_.])oi([_.]|$)/,
    guide: {
      what: b("Открытый интерес: сумма открытых фьючерсных позиций.", "Open interest: total open futures positions."),
      read: [
        b("Цена и OI растут: в движение заходят новые деньги.", "Price and OI rising: new money joins the move."),
        b("Цена растёт, OI падает: закрываются шорты, импульс короткий.", "Price up, OI down: shorts are closing, the push may be short-lived."),
      ],
      scenario: "trend",
      proxy: "oi",
      tags: [TAG.derivatives],
    },
  },
  {
    test: /cvd|delta/,
    guide: {
      what: b("Кумулятивная дельта: накопленная разница рыночных покупок и продаж.", "Cumulative delta: running difference between market buys and sells."),
      read: [
        b("Растёт вместе с ценой: рост поддержан агрессивными покупками.", "Rising with price: aggressive buying backs the rise."),
        b("Цена растёт, дельта падает: покупки пассивные, рост слабый.", "Price up, delta down: buying is passive, the rise is weak."),
      ],
      scenario: "trend",
      proxy: "cvd",
      tags: [TAG.volume],
    },
  },
  { test: /rsi/, guide: { ...CUSTOM_GUIDES["custom.rsi"], proxy: "custom.rsi" } },
  { test: /macd/, guide: { ...CUSTOM_GUIDES["custom.macd"], proxy: "custom.macd", demoKind: "histogram" } },
  { test: /atr/, guide: { ...CUSTOM_GUIDES["custom.atr"], proxy: "custom.atr" } },
  { test: /hurst|dfa/, guide: { ...CUSTOM_GUIDES["custom.hurst"], proxy: "custom.hurst" } },
  {
    test: /zscore|z_score/,
    guide: { ...CUSTOM_GUIDES["custom.zscore"], proxy: "custom.zscore", what: b("Z-оценка: насколько текущее значение отличается от обычного, в стандартных отклонениях.", "Z-score: how unusual the current value is, in standard deviations.") },
  },
  { test: /realized_vol|vol_level|volatility|vol_of_vol|expected_vol|vol_forecast|band_width/, guide: { ...CUSTOM_GUIDES["custom.rv_yz"], proxy: "custom.rv_yz" } },
  {
    test: /volume/,
    guide: {
      what: b("Оборот за бар: сколько торговали.", "Turnover per bar: how much was traded."),
      read: [
        b("Всплеск объёма подтверждает пробой.", "A volume spike confirms a breakout."),
        b("Движение без объёма легко откатывается.", "A move without volume is easy to reverse."),
      ],
      scenario: "burst",
      proxy: "volume",
      demoKind: "histogram",
      tags: [TAG.volume],
    },
  },
  {
    test: /state_probabilities|p_bull|p_bear|p_range|\.bull$|\.bear$|\.range$/,
    guide: {
      what: b("Вероятность режима рынка по модели: рост, флэт или падение, от 0 до 1.", "Model probability of a market regime: up, range or down, 0 to 1."),
      read: [
        b("Выше 0,6: модель уверенно видит этот режим.", "Above 0.6: the model is confident in this regime."),
        b("Вероятности близки: режим не определён, лучше ждать.", "Probabilities close together: no clear regime, better to wait."),
      ],
      levels: [0.6, 0.4],
      bounds: [0, 1],
      scenario: "swing",
      proxy: "prob",
      tags: [TAG.model],
    },
  },
  {
    test: /entropy|certainty|confidence|agreement/,
    guide: {
      what: b("Уверенность модели в текущей оценке.", "How sure the model is about its current estimate."),
      read: [
        b("Высокая уверенность: сигналам модели можно доверять больше.", "High confidence: the model's signals carry more weight."),
        b("Энтропия растёт: модель видит смешанный рынок.", "Rising entropy: the model sees a mixed market."),
      ],
      scenario: "swing",
      proxy: "prob",
      tags: [TAG.model],
    },
  },
  {
    test: /transition|p_stay|duration|state_age|run_so_far|hazard|survival/,
    guide: {
      what: b("Сколько длится текущий режим и насколько вероятна его смена.", "How long the current regime has lasted and how likely it is to change."),
      read: [
        b("Вероятность смены растёт: режим стареет.", "Change probability rising: the regime is ageing."),
        b("Ожидаемая длительность помогает выбрать горизонт сделки.", "Expected duration helps pick the trade horizon."),
      ],
      scenario: "swing",
      proxy: "prob",
      tags: [TAG.model],
    },
  },
  {
    test: /forecast|fair_value|p50|quantile/,
    guide: {
      what: b("Прогноз модели: ожидаемая цена или диапазон на горизонт.", "Model forecast: expected price or range over the horizon."),
      read: [
        b("Цена выше прогноза: рынок опередил модель.", "Price above the forecast: the market ran ahead of the model."),
        b("Широкий диапазон: неопределённость высокая.", "A wide band: uncertainty is high."),
      ],
      scenario: "trend",
      proxy: "custom.ema",
      overlay: true,
      tags: [TAG.model],
    },
  },
  {
    test: /cascade|instability|stress|intensity|anomaly|fsae|nsde/,
    guide: {
      what: b("Оценка модели риска резкого движения или аномалии.", "Model estimate of the risk of a sharp move or an anomaly."),
      read: [
        b("Рост значения: риск рывка выше обычного.", "Rising value: the risk of a jump is above normal."),
        b("Используйте как фильтр риска, а не как направление.", "Use it as a risk filter, not as a direction."),
      ],
      scenario: "burst",
      proxy: "liq",
      tags: [TAG.model, TAG.vol],
    },
  },
];

const GROUP_GUIDES: Record<string, IndicatorGuide> = {
  price: {
    what: b("Метрика цены из конвейера Feed.", "Price metric from the Feed pipeline."),
    read: [b("Смотрите на направление и экстремумы относительно истории.", "Watch direction and extremes against history.")],
    scenario: "swing",
    proxy: "custom.log_return_x",
  },
  volume: {
    what: b("Метрика объёма и потока сделок из конвейера Feed.", "Volume and order-flow metric from the Feed pipeline."),
    read: [b("Всплески показывают, где рынок был активен.", "Spikes show where the market was active.")],
    scenario: "burst",
    proxy: "volume",
    demoKind: "histogram",
    tags: [TAG.volume],
  },
  volatility: {
    what: b("Метрика волатильности из конвейера Feed.", "Volatility metric from the Feed pipeline."),
    read: [b("Рост означает более широкие движения и больший риск на бар.", "A rise means wider moves and more risk per bar.")],
    scenario: "burst",
    proxy: "custom.rv_cc",
    tags: [TAG.vol],
  },
};

const MODEL_GUIDE: IndicatorGuide = {
  what: b("Выход модели Workbench на выбранном таймфрейме модели.", "Workbench model output on the selected model timeframe."),
  read: [b("Модель обучена на истории; смотрите на смену уровня, а не на отдельный бар.", "The model is fit on history; watch level changes, not a single bar.")],
  scenario: "swing",
  proxy: "prob",
  tags: [TAG.model],
};

export function customGuide(id: string): IndicatorGuide | undefined {
  return CUSTOM_GUIDES[id.toLowerCase()];
}

/** Card for any id; `group` is the browse folder (price, volume, …) or "model". */
export function indicatorGuide(id: string, group?: string | null): IndicatorGuide {
  const key = id.toLowerCase();
  const own = CUSTOM_GUIDES[key];
  if (own) return own;
  const hit = KEYWORD_GUIDES.find((k) => k.test.test(key));
  if (hit) return hit.guide;
  if (group === "model") return MODEL_GUIDE;
  return GROUP_GUIDES[group ?? ""] ?? GROUP_GUIDES.price;
}

export const pick = (text: Bi, ru: boolean) => (ru ? text.ru : text.en);
