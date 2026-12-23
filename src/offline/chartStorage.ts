/** Fixture-only drawing preferences. This workbench does not open any account, keychain or previous profile. */
const values = new Map<string,string>();
export const chartStorage = {
  getItem(key:string) { return values.get(key) ?? null; },
  setItem(key:string, value:string) { values.set(key, value); },
  removeItem(key:string) { values.delete(key); }
};
