// Match the existing BacktestIn/_backtest wire limits. Price input has one
// additional row because each return uses two consecutive prices.
export const BACKTEST_MIN_RETURNS = 30;
export const BACKTEST_PBO_MIN_RETURNS = 64;
export const BACKTEST_MAX_RETURNS = 100_000;
export const BACKTEST_MAX_COLUMNS = 200;
export const BACKTEST_MAX_VALUES = 2_000_000;
export const BACKTEST_MAX_TRIALS = 100_000;
export const BACKTEST_PREVIEW_CURVES = 60;
const MAX_RETURN = 10;

const numeric = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
const spaceFields = (line: string) => {
  const trimmed = line.trim();
  return trimmed ? trimmed.split(/\s+/) : [""];
};
const tabFields = (line: string) => line.split("\t").flatMap(spaceFields);

function fields(line: string) {
  // An explicit delimiter can carry an empty cell. Spaces can be used as
  // padding or as separators, but two padding spaces do not assert a cell.
  if (/[,;]/.test(line)) return line.split(/[,;]/).flatMap((part) => tabFields(part.trim()));
  return line.includes("\t") ? tabFields(line) : spaceFields(line);
}

export type BacktestInputIssue =
  | { kind: "empty-line"; line: number }
  | { kind: "short-row"; line: number; expected: number; found: number }
  | { kind: "missing" | "number" | "price" | "return-range" | "price-change"; line: number; column: number }
  | { kind: "columns-limit" | "rows-limit" | "values-limit"; line: number };

export type BacktestGrid = { kind: "empty" } | { kind: "error"; issue: BacktestInputIssue } |
  { kind: "valid"; columns: number[][]; sourceRows: number; observations: number };

/** One nonempty line inside the pasted table is one time position, shared
 * by every column. Never discard an individual row, cell, or return. */
export function readBacktestGrid(text: string, asPrices: boolean): BacktestGrid {
  const lines = text.split(/\r\n|\n|\r/);
  let first = 0, last = lines.length - 1;
  while (first <= last && !lines[first].trim()) first++;
  while (last >= first && !lines[last].trim()) last--;
  if (first > last) return { kind: "empty" };

  const columns: number[][] = [];
  let previous: number[] | null = null;
  const bad = (issue: BacktestInputIssue): BacktestGrid => ({ kind: "error", issue });
  for (let i = first; i <= last; i++) {
    const raw = lines[i], line = i + 1;
    if (!raw.trim()) return bad({ kind: "empty-line", line });
    const cells = fields(raw);
    if (!columns.length) {
      if (cells.length > BACKTEST_MAX_COLUMNS) return bad({ kind: "columns-limit", line });
      for (let j = 0; j < cells.length; j++) columns.push([]);
    }
    const values: number[] = [];
    for (let j = 0; j < cells.length; j++) {
      const field = cells[j], column = j + 1;
      if (!field) return bad({ kind: "missing", line, column });
      const value = Number(field);
      if (!numeric.test(field) || !Number.isFinite(value)) return bad({ kind: "number", line, column });
      if (asPrices && value <= 0) return bad({ kind: "price", line, column });
      if (!asPrices && Math.abs(value) > MAX_RETURN) return bad({ kind: "return-range", line, column });
      values.push(value);
    }
    if (values.length !== columns.length) return bad({ kind: "short-row", line, expected: columns.length, found: values.length });
    const observations = i - first + (asPrices ? 0 : 1);
    if (observations > BACKTEST_MAX_RETURNS) return bad({ kind: "rows-limit", line });
    if (columns.length > 1 && observations * columns.length > BACKTEST_MAX_VALUES) return bad({ kind: "values-limit", line });
    for (let j = 0; j < columns.length; j++) {
      if (!asPrices) columns[j].push(values[j]);
      else if (previous !== null) {
        const change = Math.log(values[j] / previous[j]);
        if (!Number.isFinite(change) || Math.abs(change) > MAX_RETURN) return bad({ kind: "price-change", line, column: j + 1 });
        columns[j].push(change);
      }
    }
    previous = values;
  }
  return { kind: "valid", columns, sourceRows: last - first + 1, observations: columns[0].length };
}

export function backtestInputMessage(issue: BacktestInputIssue, ru: boolean) {
  const pos = ru ? `Строка ${issue.line}${"column" in issue ? `, столбец ${issue.column}` : ""}` :
    `Line ${issue.line}${"column" in issue ? `, column ${issue.column}` : ""}`;
  switch (issue.kind) {
    case "empty-line": return `${pos}: ${ru ? "пустой период внутри таблицы. Для всех столбцов нужны одинаковые периоды." :
      "an empty period inside the table. All columns need the same periods."}`;
    case "short-row": return `${pos}: ${ru ? `ожидалось столбцов: ${issue.expected}, найдено: ${issue.found}.` :
      `expected ${issue.expected} columns, found ${issue.found}.`}`;
    case "missing": return `${pos}: ${ru ? "не хватает числа." : "a value is missing."}`;
    case "number": return `${pos}: ${ru ? "нужно конечное число. Используйте точку для дробей, без заголовков и дат." :
      "expected a finite number. Use a decimal point, without headers or dates."}`;
    case "price": return `${pos}: ${ru ? "цена или equity должны быть строго больше нуля." : "price or equity must be greater than zero."}`;
    case "return-range": return `${pos}: ${ru ? "доходность за период должна быть от −10 до 10." : "period return must be between −10 and 10."}`;
    case "price-change": return `${pos}: ${ru ? "переход от предыдущей цены даёт лог-доходность вне диапазона от −10 до 10." :
      "the move from the preceding price gives a log return outside −10 to 10."}`;
    case "columns-limit": return `${pos}: ${ru ? "максимум 200 столбцов." : "maximum 200 columns."}`;
    case "rows-limit": return `${pos}: ${ru ? "максимум 100 000 доходностей." : "maximum 100,000 returns."}`;
    case "values-limit": return `${pos}: ${ru ? "максимум 2 000 000 значений во всех столбцах." : "maximum 2,000,000 values across the columns."}`;
  }
}
