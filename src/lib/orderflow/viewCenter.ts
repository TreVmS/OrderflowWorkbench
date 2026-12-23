/** Shared price anchor for rendering and gestures, including history-only loads. */
export function footprintViewCenter(manual: number | null, live: number | null, historicalClose: number | null | undefined, historicalPoc: number): number {
  for (const value of [manual, live, historicalClose, historicalPoc]) {
    if (value != null && Number.isFinite(value) && value > 0) return value;
  }
  return 0; // Empty charts cannot initiate a price gesture.
}
