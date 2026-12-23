// Only the visual pass uses screen coordinates. All labels, marks and hit
// targets refer back to a finite sample of the unmodified source grid.
export type Sample = { r: number; c: number };
export type SampleOrigin="quoted"|"interpolated"|"derived"|"grid";
export type ScreenSample = Sample & {
  sx: number;
  sy: number;
  d: number;
  color: [number, number, number];
  origin: SampleOrigin;
};
type Mesh = (ScreenSample | null)[][];
type Paint = { canvas: HTMLCanvasElement; image: ImageData; depth: Float32Array };

function blank(w: number, h: number): Paint {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  return {canvas, image: new ImageData(w, h), depth: new Float32Array(w * h)};
}

/** Draw solid facets into a depth-tested layer. Using a single opaque sample
 * per pixel avoids alpha buildup and the seam between the two halves of a
 * folded quad. Colour interpolation affects paint only, never the quote. */
export function shadeSurface(
  ctx: CanvasRenderingContext2D, mesh: Mesh, w: number, h: number,
  cache: { current: Paint | null }, moving: boolean, joinX?: (r:number,left:number)=>boolean,
) {
  const dpr = ctx.canvas.width / w;
  const scale = Math.min(dpr, Math.sqrt((moving ? 440000 : 1800000) / (w * h)));
  const width = Math.ceil(w * scale), height = Math.ceil(h * scale);
  const sx = width / w, sy = height / h;
  if (!cache.current || cache.current.image.width !== width || cache.current.image.height !== height) {
    cache.current = blank(width, height);
  }
  const { canvas, image, depth } = cache.current;
  const pixels = image.data;
  depth.fill(0);
  pixels.fill(0);
  const pt = (p: ScreenSample) => ({ x: p.sx * sx, y: p.sy * sy, d: 1 / (4.2 + p.d), col: p.color });
  const points = mesh.map(row => row.map(s => s && pt(s)));
  type Corner = ReturnType<typeof pt>;
  const fill = (a: Corner, b: Corner, c: Corner) => {
    const l = Math.max(0, Math.floor(Math.min(a.x,b.x,c.x)));
    const r = Math.min(width - 1, Math.ceil(Math.max(a.x,b.x,c.x)));
    const t = Math.max(0, Math.floor(Math.min(a.y,b.y,c.y)));
    const bottom = Math.min(height - 1, Math.ceil(Math.max(a.y,b.y,c.y)));
    const det = (b.y-c.y)*(a.x-c.x) + (c.x-b.x)*(a.y-c.y);
    if (Math.abs(det) < 1e-5 || l > r || t > bottom) return;
    const ax = (b.y-c.y)/det, ay = (c.x-b.x)/det;
    const bx = (c.y-a.y)/det, by = (a.x-c.x)/det;
    // AB and BC are grid edges. AC is an internal diagonal and has no ink.
    const distAB = 1 / (Math.hypot(ax+bx,ay+by) * scale);
    const distBC = 1 / (Math.hypot(ax,ay) * scale);
    for (let y = t; y <= bottom; y++) {
      let u = ax*(l+.5-c.x) + ay*(y+.5-c.y);
      let v = bx*(l+.5-c.x) + by*(y+.5-c.y);
      for (let x = l, i = y * width + l; x <= r; x++, i++, u += ax, v += bx) {
        const s = 1 - u - v;
        if (u < -1e-7 || v < -1e-7 || s < -1e-7) continue;
        const inv = u*a.d + v*b.d + s*c.d;
        if (inv <= depth[i]) continue;
        depth[i] = inv;
        const ca = u*a.d/inv, cb = v*b.d/inv, cc = s*c.d/inv;
        const edge = Math.max(0, 1 - Math.min(s*distAB, u*distBC) / .86);
        const light = .24 * edge;
        const k = i * 4;
        pixels[k]   = (a.col[0]*ca + b.col[0]*cb + c.col[0]*cc)*(1-light) + 186*light;
        pixels[k+1] = (a.col[1]*ca + b.col[1]*cb + c.col[1]*cc)*(1-light) + 216*light;
        pixels[k+2] = (a.col[2]*ca + b.col[2]*cb + c.col[2]*cc)*(1-light) + 255*light;
        pixels[k+3] = 255;
      }
    }
  };
  for (let r = 1; r < points.length; r++) {
    for (let c = 1; c < points[r].length; c++) {
      const a = points[r-1][c-1], b = points[r-1][c], d = points[r][c-1], e = points[r][c];
      if (!a || !b || !d || !e || joinX&&(!joinX(r-1,c-1)||!joinX(r,c-1))) continue;
      fill(a,b,e);
      fill(e,d,a);
    }
  }
  canvas.getContext("2d")?.putImageData(image,0,0);
  ctx.drawImage(canvas,0,0,w,h);

  // Reject a point only if the entire sub-pixel footprint is behind a face.
  // A quote on the silhouette, or next to an absent corner, still has a mark.
  const visible = (x: number,y: number,inv: number) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return false;
    const i = Math.floor(x*sx-.5), j = Math.floor(y*sy-.5);
    for (let row = Math.max(0,j); row <= Math.min(height-1,j+1); row++) {
      for (let col = Math.max(0,i); col <= Math.min(width-1,i+1); col++) {
        if (inv + .00032 >= depth[row*width+col]) return true;
      }
    }
    return false;
  };
  const markers: ScreenSample[] = [];
  for (const row of mesh) for (const p of row) {
    if (p && visible(p.sx,p.sy,1/(4.2+p.d))) markers.push(p);
  }
  markers.sort((a,b) => b.d - a.d);
  const dense = markers.length > 950;
  for (const p of markers) {
    const isolated = !mesh[p.r]?.[p.c-1] && !mesh[p.r]?.[p.c+1];
    const q=p.origin==="quoted";
    const e=p.origin==="interpolated";
    const radius=q?(dense?2:2.7):isolated?2.3:dense?1:1.55;
    ctx.beginPath();
    if(q){
      ctx.moveTo(p.sx,p.sy-radius);ctx.lineTo(p.sx+radius,p.sy);ctx.lineTo(p.sx,p.sy+radius);ctx.lineTo(p.sx-radius,p.sy);ctx.closePath();
      ctx.fillStyle="#e8f4ff";ctx.strokeStyle="#102d65";ctx.lineWidth=.85;ctx.fill();ctx.stroke();
    }else{
      ctx.arc(p.sx,p.sy,radius,0,2*Math.PI);
      ctx.strokeStyle=e?"#a8c8f3be":"#335b8e";ctx.lineWidth=dense?.5:.8;
      if(!e){ctx.fillStyle=isolated?"rgb("+p.color.join(",")+")":"#cee2ff";ctx.fill();}
      ctx.stroke();
    }
  }
  // Highlight only the visible pieces of the selected cross-sections.
  const trace = (ctx: CanvasRenderingContext2D, line: (ScreenSample|null)[], ink: string, width: number) => {
    ctx.beginPath();
    for (let i = 1; i < line.length; i++) {
      const a = line[i-1], b = line[i];
      if (!a || !b || joinX&&a.r===b.r&&!joinX(a.r,Math.min(a.c,b.c))) continue;
      const dx = b.sx - a.sx, dy = b.sy - a.sy;
      const steps = Math.max(1, Math.ceil(Math.hypot(dx,dy)));
      const start = 1/(4.2+a.d), end = 1/(4.2+b.d);
      let pen = false;
      for (let j=0; j<=steps; j++) {
        const t = j/steps;
        const x = a.sx+t*dx, y = a.sy+t*dy;
        if (!visible(x,y,start+(end-start)*t)) { pen=false; continue; }
        if (pen) ctx.lineTo(x,y);
        else ctx.moveTo(x,y);
        pen = true;
      }
    }
    ctx.lineWidth = width;
    ctx.strokeStyle = ink;
    ctx.stroke();
  };
  return { markers, trace };
}

export type PaintLayer = Paint;
