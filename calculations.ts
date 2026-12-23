export function wing(span:number,area:number,mass:number,root:number,tip:number){
 if(![span,area,mass,root,tip].every(x=>Number.isFinite(x)&&x>0))return null;
 const taper=tip/root;
 const result={
  aspect:span*span/area, loading:mass/(area*100), taper, trapezoid:span*(root+tip)/2,
  mac:(2/3)*root*(1+taper+taper*taper)/(1+taper),
  macY:(span/6)*(1+2*taper)/(1+taper),
  wcl:mass/Math.pow(area*100,1.5),
 };
 return Object.values(result).every(x=>Number.isFinite(x)&&x>0)?result:null;
}
export type Part={id:string,name:string,mass:string,count:string};
export function budget(parts:Part[],limit:number){
 if(!Number.isFinite(limit)||limit<=0||parts.some(p=>p.mass.trim()===''||p.count.trim()===''||!Number.isFinite(+p.mass)||+p.mass<0||!Number.isInteger(+p.count)||+p.count<1))return null;
 const total=parts.reduce((s,p)=>s+(+p.mass)*(+p.count),0);const result={total,remaining:limit-total,percent:100*total/limit};return Object.values(result).every(Number.isFinite)?result:null;
}
