export type Point=[number,number];
export function naca4(code:string,n=100):Point[]{
 if(!/^\d{4}$/.test(code))throw Error('请输入四位数字，例如 2412。');
 const m=+code[0]/100,p=+code[1]/10,t=+code.slice(2)/100;
 if(t<=0||t>.4||m>0&&p===0)throw Error('厚度须为 01–40；有弯度时最大弯度位置不能为 0。');
 const upper:Point[]=[],lower:Point[]=[];
 for(let i=0;i<=n;i++){const x=(1-Math.cos(Math.PI*i/n))/2;const yt=5*t*(.2969*Math.sqrt(x)-.126*x-.3516*x*x+.2843*x**3-.1036*x**4);let yc=0,dy=0;
 if(m){if(x<p){yc=m/p**2*(2*p*x-x*x);dy=2*m/p**2*(p-x)}else{yc=m/(1-p)**2*((1-2*p)+2*p*x-x*x);dy=2*m/(1-p)**2*(p-x)}}
 const a=Math.atan(dy);upper.push([x-yt*Math.sin(a),yc+yt*Math.cos(a)]);lower.push([x+yt*Math.sin(a),yc-yt*Math.cos(a)])}
 return [...upper.reverse(),...lower.slice(1)];
}
export function parseDat(text:string):Point[]{
 if(text.length>200000)throw Error('DAT 文件须小于 200KB。');
 const lines=text.replace(/^\ufeff/,'').split(/\r?\n/).map(l=>l.trim()).filter(l=>l&&!l.startsWith('#'));
 const pair=(l:string)=>l.split(/[\s,]+/).map(Number);
 if(lines.length&&(!/^[-+\d.]/.test(lines[0])||pair(lines[0]).length!==2||!pair(lines[0]).every(Number.isFinite)))lines.shift();
 const points=lines.map(l=>{const a=pair(l);if(a.length!==2||!a.every(Number.isFinite))throw Error('需要 Selig DAT：可选名称行，随后每行两个有限数值 x y。');return a as Point});
 if(points.length<10||points.length>2000)throw Error('需要 10–2000 个坐标点。');
 if(points.some(([x,y])=>x<-.1||x>1.1||Math.abs(y)>.6))throw Error('仅支持归一化翼型坐标（弦长约为 1）。不支持 Lednicer 分段格式。');
 const xs=points.map(p=>p[0]),range=Math.max(...xs)-Math.min(...xs);
 if(range<.9||range>1.1||points[0][0]<.8||points[points.length-1][0]<.8)throw Error('需要按尾缘 → 前缘 → 尾缘排列的 Selig DAT 坐标。');
 const nose=xs.indexOf(Math.min(...xs));
 if(nose<2||nose>points.length-3)throw Error('未找到完整上下翼面。');
 // Normalize tiny imported chord offsets while preserving contour order.
 const min=Math.min(...xs);return points.map(([x,y])=>[(x-min)/range,y/range]);
}
export function reynolds(speed:number,chordMM:number,nu:number){if(![speed,chordMM,nu].every(v=>Number.isFinite(v)&&v>0))return null;const r=speed*chordMM/1000/nu;return Number.isFinite(r)?r:null}
export type Rib={chord:number,station:number,points:Point[]};
export function ribs(points:Point[],root:number,tip:number,semi:number,count:number):Rib[]{
 if(![root,tip,semi,count].every(Number.isFinite)||root<=0||tip<=0||semi<=0||root>3000||tip>3000||semi>20000||!Number.isInteger(count)||count<2||count>30)throw Error('根弦、梢弦须在 0–3000mm，半翼展在 0–20000mm；肋片数量须为 2–30 的整数。');
 return Array.from({length:count},(_,i)=>{const f=i/(count-1),chord=root+(tip-root)*f;return {chord,station:semi*f,points:points.map(([x,y])=>[x*chord,y*chord])}});
}
export type RibOptions={labels?:boolean;hole?:{percent:number;diameter:number}};

export function fitFoil(points:Point[],width=800,height=270,padding=24) {
 const xs=points.map(([x])=>x).concat(0,1), ys=points.map(([,y])=>y).concat(0);
 const left=Math.min(...xs),right=Math.max(...xs),bottom=Math.min(...ys),top=Math.max(...ys);
 const scale=Math.min((width-2*padding)/(right-left),(height-2*padding)/(top-bottom));
 const project=(x:number,y:number):Point=>[width/2+(x-(left+right)/2)*scale,height/2-(y-(bottom+top)/2)*scale];
 return {points:points.map(([x,y])=>project(x,y)),chord:[project(0,0),project(1,0)]};
}

export function ribHoleCenter(points:Point[],x:number,radius:number):Point|null {
 const crossings:number[]=[];
 points.forEach(([a,b],i)=>{
  const [c,d]=points[(i+1)%points.length];
  if((a<=x&&x<c)||(c<=x&&x<a))crossings.push(b+(d-b)*(x-a)/(c-a));
 });
 crossings.sort((a,b)=>a-b);
 if(crossings.length!==2 || crossings[1]-crossings[0]<2*radius)return null;
 const y=(crossings[0]+crossings[1])/2;
 const fits=points.every(([a,b],i)=>{
  const [c,d]=points[(i+1)%points.length];
  const dx=c-a,dy=d-b,length=dx*dx+dy*dy;
  const t=length?Math.max(0,Math.min(1,((x-a)*dx+(y-b)*dy)/length)):0;
  return Math.hypot(x-a-t*dx,y-b-t*dy)>=radius+0.00001;
 });
 return fits?[x,y]:null;
}

export function layout(r:Rib[],options:RibOptions={}) {
 const hole=options.hole;
 if(hole&&(!Number.isFinite(hole.percent)||hole.percent<=0||hole.percent>=100||
  !Number.isFinite(hole.diameter)||hole.diameter<=0))throw Error('孔位须在 0% 与 100% 之间，孔径须大于 0 mm。');
 let y=10;
 return r.map((rib,index)=>{
  const low=Math.min(...rib.points.map(p=>p[1])),high=Math.max(...rib.points.map(p=>p[1]));
  const left=Math.min(...rib.points.map(p=>p[0]));
  const dx=10-left,dy=y-low;
  const points:Point[]=rib.points.map(([x,v])=>[x+dx,v+dy]);
  const center=hole?ribHoleCenter(rib.points,rib.chord*hole.percent/100,hole.diameter/2):null;
  if(hole&&!center)throw Error(`R${index+1} 的圆孔超出翼型轮廓，请缩小孔径或调整孔位。`);
  const label=options.labels?{text:'R'+(index+1),x:10,y:y+high-low+3}:null;
  y+=high-low+15;
  return {...rib,points,label,hole:center&&hole?{x:center[0]+dx,y:center[1]+dy,radius:hole.diameter/2}:null};
 });
}

const number=(v:number)=>v.toFixed(6);
export function svgRibs(r:Rib[],options:RibOptions={}) {
 const rows=layout(r,options),all=rows.flatMap(r=>r.points);
 const w=Math.max(35,...all.map(p=>p[0]))+10,h=Math.max(...all.map(p=>p[1]))+12;
 const outlines=rows.map(({points,label,hole})=>[
  `<polygon points="${points.map(([x,y])=>number(x)+','+number(h-y)).join(' ')}" fill="none" stroke="black" stroke-width="0.1"/>`,
  hole?`<circle cx="${number(hole.x)}" cy="${number(h-hole.y)}" r="${number(hole.radius)}" fill="none" stroke="black" stroke-width="0.1"/>`:'',
  label?`<text x="${label.x}" y="${number(h-label.y)}" font-size="3" font-family="sans-serif">${label.text}</text>`:'',
 ].join('')).join('');
 return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}"><title>Rib outlines, millimetres, no kerf compensation</title>${outlines}</svg>`;
}

export function dxfRibs(r:Rib[],options:RibOptions={}) {
 const pairs:(string|number)[]=[];
 const add=(...fields:(string|number)[])=>pairs.push(...fields);
 const xyz=(x:number,y:number)=>[10,number(x),20,number(y),30,0];
 add(0,'SECTION',2,'HEADER',9,'$ACADVER',1,'AC1009',9,'$MEASUREMENT',70,1,9,'$LUNITS',70,2,9,'$LUPREC',70,3,0,'ENDSEC');
 add(0,'SECTION',2,'TABLES',0,'TABLE',2,'LTYPE',70,1,
  0,'LTYPE',2,'CONTINUOUS',70,0,3,'Solid line',72,65,73,0,40,0,0,'ENDTAB',
  0,'TABLE',2,'LAYER',70,4);
 for(const [name,color] of [['0',7],['RIBS',7],['HOLES',4],['LABELS',2]] as const)add(0,'LAYER',2,name,70,0,62,color,6,'CONTINUOUS');
 add(0,'ENDTAB',0,'ENDSEC',0,'SECTION',2,'ENTITIES');
 for(const {points,label,hole} of layout(r,options)){
  add(0,'POLYLINE',8,'RIBS',66,1,...xyz(0,0),70,1);
  for(const [x,y] of points)add(0,'VERTEX',8,'RIBS',...xyz(x,y),70,0);
  add(0,'SEQEND',8,'RIBS');
  if(hole)add(0,'CIRCLE',8,'HOLES',...xyz(hole.x,hole.y),40,number(hole.radius));
  if(label)add(0,'TEXT',8,'LABELS',...xyz(label.x,label.y),40,3,1,label.text);
 }
 add(0,'ENDSEC',0,'EOF');
 return pairs.join('\r\n')+'\r\n';
}
