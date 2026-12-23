import {renderToStaticMarkup} from 'react-dom/server';
import {createElement} from 'react';
import {expect,it} from 'vitest';
import Surface3D,{type Grid3D} from './Surface3D';
const grid:Grid3D={xLabels:['40k','41k'],yLabels:['DEC','JAN'],z:[[null,122],[110,105]],xTitle:'Strike',yTitle:'Expiry',zTitle:'Mark IV',zFormat:v=>v+'%',ramp:'iv',description:(r,c)=>r===0&&c===0?'Missing OTM quote':'Measured'};
it('retains the selected map gap as coordinates in 3D without inventing a zero-height vertex',()=>{
 const html=renderToStaticMarkup(createElement(Surface3D,{grid,active:{r:0,c:0}}));
 expect(html).toContain('Missing OTM quote');expect(html).toContain('This cell has no height');expect(html).toContain('data-pinned="true"');expect(html).toContain('<dd>—</dd>');expect(html).not.toContain('√DTE');
 const invalid=renderToStaticMarkup(createElement(Surface3D,{grid,active:{r:0,c:9}}));expect(invalid).not.toContain('data-pinned="true"');
});

it("keeps units and provenance readable without opening the canvas or mistaking derived values for quotes",()=>{
 const labeled:Grid3D={...grid,units:{x:"USD",y:"UTC",z:"%"},expirySpacing:"√days",origin:(_,c)=>c?"quoted":"interpolated"};
 const quote=renderToStaticMarkup(createElement(Surface3D,{grid:labeled,active:{r:0,c:1}}));
 expect(quote).toContain('data-point-origin="quoted"');
 expect(quote).toContain('122%');
 expect(quote).toContain('Surface coordinates');
 expect(quote).toContain('UTC · √days');
 const estimate=renderToStaticMarkup(createElement(Surface3D,{grid:labeled,active:{r:1,c:0}}));
 expect(estimate).toContain('data-point-origin="interpolated"');
 const missing=renderToStaticMarkup(createElement(Surface3D,{grid:labeled,active:{r:0,c:0}}));
 expect(missing).toContain('data-point-origin="missing"');
 expect(missing).toContain('<dd>—</dd>');
});

it("does not offer a 3D scale for completely missing values, but retains an actual zero",()=>{
 const none=renderToStaticMarkup(createElement(Surface3D,{grid:{...grid,z:[[null,null],[null,null]]}}));
 expect(none).toContain('No values at these coordinates.');
 expect(none).not.toContain('sf-key__scale');
 const zero=renderToStaticMarkup(createElement(Surface3D,{grid:{...grid,z:[[0,null],[null,null]]},active:{r:0,c:0}}));
 expect(zero).toContain('sf-key__scale');
 expect(zero).toContain('<dd>0%</dd>');
});
