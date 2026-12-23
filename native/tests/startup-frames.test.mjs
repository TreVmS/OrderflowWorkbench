import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import {runInNewContext} from 'node:vm'

const js=readFileSync(new URL('../src/startup_frames.js',import.meta.url),'utf8')
function harness(initiallyHidden) {
  let seq=1,now=0
  const queue=new Map(), listeners={}
  const document={hidden:initiallyHidden}
  const nativeRequest=()=>1234,nativeCancel=()=>{}
  const window={requestAnimationFrame:nativeRequest,cancelAnimationFrame:nativeCancel,
    setTimeout(cb,ms){const id=seq++;queue.set(id,{cb,at:now+ms});return id},
    clearTimeout(id){queue.delete(id)},
    addEventListener(name,fn){listeners[name]=fn}}
  function tick(ms) {
    const end=now+ms
    while(queue.size) {
      const first=[...queue].sort((a,b)=>a[1].at-b[1].at)[0]
      if(first[1].at>end)break
      queue.delete(first[0]);now=first[1].at;first[1].cb()
    }
    now=end
  }
  runInNewContext(js,{window,document,performance:{now:()=>now}})
  return {window,document,tick,listeners,nativeRequest,nativeCancel}
}
test('visible WebKit always retains the standard frame scheduler',()=>{
  const h=harness(false)
  assert.equal(h.window.requestAnimationFrame,h.nativeRequest)
  assert.equal(h.window.cancelAnimationFrame,h.nativeCancel)
})
test('hidden startup reveals streamed content, and pending frames are cancellable',()=>{
  const h=harness(true);let ran=[]
  h.window.requestAnimationFrame(t=>ran.push(t))
  const skip=h.window.requestAnimationFrame(()=>ran.push('cancelled'))
  h.window.cancelAnimationFrame(skip);h.tick(16)
  assert.deepEqual(ran,[16])
})
test('the startup shim unwinds after load; captured references use native scheduling too',()=>{
  const h=harness(true), saved=h.window.requestAnimationFrame
  h.listeners.load();h.tick(250)
  assert.equal(h.window.requestAnimationFrame,h.nativeRequest)
  assert.equal(h.window.cancelAnimationFrame,h.nativeCancel)
  assert.equal(saved(()=>{}),1234)
})
test('there is a hard startup time limit even when the load event never fires',()=>{
  const h=harness(true)
  h.tick(4000)
  assert.equal(h.window.requestAnimationFrame,h.nativeRequest)
  assert.equal(h.window.cancelAnimationFrame,h.nativeCancel)
})
