import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CLOSED_AFTER_MS, HistoryCache, historyKey, isCompleteAnswer } from '../lib/history-cache.mjs';

const now = Date.parse('2030-11-02T12:00:00Z');

test('only closed history windows get a key', () => {
  const old = now - CLOSED_AFTER_MS - 1;
  assert.ok(historyKey('GET', `/fixtures/footprint?symbol=BTCUSDT&to=${old}`, null, now));
  assert.equal(historyKey('GET', `/fixtures/footprint?symbol=BTCUSDT&to=${now - 60_000}`, null, now), null);
  assert.equal(historyKey('GET', '/fixtures/footprint?symbol=BTCUSDT', null, now), null);
  assert.equal(historyKey('POST', `/fixtures/footprint?to=${old}`, null, now), null);
  assert.equal(historyKey('GET', `/fixtures/board?to=${old}`, null, now), null);
  assert.ok(historyKey('GET', '/fixtures/venue-candles?symbol=BTCUSDT&to=2030-10-20T00:00:00.000Z', null, now));
});

test('parameter order does not matter, the session does', () => {
  const a = historyKey('GET', '/fixtures/venue-candles?symbol=BTC&to=2030-10-20T00:00:00Z', null, now);
  const b = historyKey('GET', '/fixtures/venue-candles?to=2030-10-20T00:00:00Z&symbol=BTC', null, now);
  const c = historyKey('GET', '/fixtures/venue-candles?to=2030-10-20T00:00:00Z&symbol=BTC', 'fixture-session-B', now);
  assert.equal(a, b);
  assert.notEqual(a, c);
});

test('partial reads are not cached', () => {
  assert.equal(isCompleteAnswer(Buffer.from('{"barsReadComplete":false}')), false);
  assert.equal(isCompleteAnswer(Buffer.from('{"levelsReadComplete":false}')), false);
  assert.equal(isCompleteAnswer(Buffer.from('not json')), false);
  assert.equal(isCompleteAnswer(Buffer.from('{"rows":[]}')), true);
});

test('the least recently used entries go first when over the limit', () => {
  const dir = mkdtempSync(join(tmpdir(), 'history-cache-'));
  const body = (n) => Buffer.from(JSON.stringify({ n, noise: Array.from({ length: 400 }, (_, i) => (i * 7919 + n * 104729) % 1000003) }));
  const probe = new HistoryCache(join(dir, 'probe'), 1 << 30);
  probe.put('p', body(1), 'application/json');
  const size = probe.bytes;
  const cache = new HistoryCache(join(dir, 'c'), size * 2.5 * 4);
  cache.put('a', body(1), 'application/json');
  cache.put('b', body(2), 'application/json');
  cache.index.get('a').used = 0;
  for (let i = 3; i < 12; i++) cache.put(`k${i}`, body(i), 'application/json');
  assert.equal(cache.get('a'), null);
  assert.ok(cache.bytes <= cache.limit);
  cache.save();
  const reopened = new HistoryCache(join(dir, 'c'), cache.limit);
  assert.equal(reopened.index.size, cache.index.size);
});

const price = { open:1, high:2, low:1, close:2, volume:0 };
const ts = Date.parse('2030-10-19T00:00:00Z');
const h = 3600000;
const query = `/fixtures/venue-candles?symbol=BTCUSDT&exchange=bybit&interval=1h&limit=2&to=${ts+2*h-1}`;
const page = (data) => Buffer.from(JSON.stringify({data}));
const bars = [0,1].map(n=>({ts:new Date(ts+n*h).toISOString(), ...price, n_base_bars:12, base_timeframe:'5m'}));

test('closed aggregate OHLCV uses the actual to= boundary, never end= or a recent window', () => {
  const base='/fixtures/candles?symbol=BTCUSDT&timeframe=1h';
  assert.ok(historyKey('GET',base+'&to='+ts,null,now));
  assert.equal(historyKey('GET',base+'&end='+ts,null,now),null);
  assert.equal(historyKey('GET',base+'&to='+(now-60000),null,now),null);
});
test('only a filled and continuous page reaches the candle cache during backfill', () => {
  for(const rows of [[],[bars[0]], [bars[0],{...bars[1],n_base_bars:11}],
    [bars[0],{...bars[1],close:null}], [bars[0],bars[0]],
    [{...bars[0],ts:new Date(ts-2*h).toISOString()},bars[1]], bars.map(b=>({...b,ts:new Date(Date.parse(b.ts)-3*h).toISOString()}))]) {
    assert.equal(isCompleteAnswer(page(rows),query,now),false);
  }
  assert.equal(isCompleteAnswer(page(bars),query,now),true);
  assert.equal(isCompleteAnswer(Buffer.from(JSON.stringify({data:bars,meta:{partial:true}})),query,now),false);
});
test('empty → partial → complete is recoverable under the identical history key', () => {
  const dir=mkdtempSync(join(tmpdir(),'candle-recovery-'));
  const cache=new HistoryCache(dir,1<<20), key=historyKey('GET',query,null,now);
  for(const rows of [[], [bars[0],{...bars[1],n_base_bars:5}],bars]) {
    assert.equal(cache.get(key),null);
    if(isCompleteAnswer(page(rows),query,now)) cache.put(key,page(rows),'application/json');
  }
  assert.deepEqual(JSON.parse(cache.get(key).body).data,bars);
});
test('previously full candle history can be corrected; persisted expiry survives reopen', () => {
  const dir=mkdtempSync(join(tmpdir(),'candle-expiry-'));
  const cache=new HistoryCache(dir,1<<20), key=historyKey('GET',query,null,now);
  cache.put(key,page(bars),'application/json',now+3600000);
  assert.ok(cache.get(key,now+60000));cache.save();
  const reopened=new HistoryCache(dir,1<<20);
  assert.equal(reopened.get(key,now+3600000),null);
});

test('only an explicitly linked venue alias may be pinned under a canonical symbol', () => {
  const withFields = (fields) => page(bars.map(r => ({ ...r, ...fields })));
  assert.equal(isCompleteAnswer(withFields({symbol:'XBTUSD-PERP',native_symbol:'XBTUSD-PERP',canonical_symbol:'BTCUSDT'}),query,now),true);
  // A raw alias can still be passed on and displayed by the client; the stricter cache just doesn't pin it.
  assert.equal(isCompleteAnswer(withFields({symbol:'XBTUSD-PERP'}),query,now),false);
  assert.equal(isCompleteAnswer(withFields({symbol:'BTCUSDT',canonical_symbol:'SOLUSDT'}),query,now),false);
  assert.equal(isCompleteAnswer(Buffer.from(JSON.stringify({data: bars, meta:{symbol:'ETHUSDT'}})),query,now),false);
});

test('the cache cannot manufacture aggregate minutes, off-grid bars, or already closed hours', () => {
  const start = Date.UTC(2022,0,2);
  const old = start + 3*h, nowEarly = start + h/2;
  const gold = (tf,to) => '/fixtures/candles?symbol=BTCUSDT&timeframe='+tf+'&limit=1&to='+to;
  const strip = (row) => page([{ts:start,...price,...row}]);
  assert.equal(isCompleteAnswer(strip({base_timeframe:'1m',n_base_bars:1}),gold('1m',start+59999),old),false);
  assert.equal(isCompleteAnswer(strip({ts:start+1,n_base_bars:12}),gold('1h',start+h-1),old),false);
  const query = gold('1h',start + 10*60000);
  assert.ok(historyKey('GET',query,null,nowEarly));
  // The request end is twenty minutes behind now, but this UTC hour is still forming.
  assert.equal(isCompleteAnswer(strip({n_base_bars:12}),query,nowEarly),false);
  assert.equal(isCompleteAnswer(strip({n_base_bars:12}),query,start+h),true);
});
