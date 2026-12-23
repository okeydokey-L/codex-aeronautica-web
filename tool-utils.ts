export const fmt = (value:number) => value.toLocaleString('zh-CN',{maximumFractionDigits:3});

export function saveFile(name:string, content:string|Blob, type='image/svg+xml;charset=utf-8') {
 const url=URL.createObjectURL(content instanceof Blob?content:new Blob([content],{type}));
 const link=document.createElement('a');
 link.href=url;
 link.download=name;
 link.click();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export function downloadJson(name:string,data:unknown) {
 saveFile(name,JSON.stringify(data,null,2),'application/json;charset=utf-8');
}

import type { AirfoilMorphParams } from './rc-physics';

type Transfers={
 parameters:{mass:string};
 airfoil:{root:string;tip:string;semi:string;morphParams?:AirfoilMorphParams};
 cg:{chord:string;area?:string;ar?:string;layout?:'conventional'|'flying-wing'};
 battery:{mass:string;area?:string;ar?:string;profileId?:string};
};
export function sendToTool<K extends keyof Transfers>(tool:K, detail:Transfers[K]) {
 window.dispatchEvent(new CustomEvent('aerolab-transfer-'+tool,{detail}));
 location.hash='#tools/'+tool;
}
export function listenToTool<K extends keyof Transfers>(tool:K, receive:(data:Transfers[K])=>void) {
 const name='aerolab-transfer-'+tool;
 const listener=(event:Event)=>receive((event as CustomEvent<Transfers[K]>).detail);
 window.addEventListener(name,listener);
 return ()=>window.removeEventListener(name,listener);
}

export const CUSTOM_TUNNEL_FOIL_KEY = 'aerolab-custom-tunnel-foil-v1';
export const CUSTOM_TUNNEL_EVENT = 'aerolab:custom-tunnel-foil';

export interface CustomTunnelFoilPayload {
 name: string;
 points: [number, number][];
 spanMm: number;
 rootMm: number;
 tipMm: number;
 areaDm2: number;
 massG: number;
 zeroLiftDeg: number;
 stallDeg: number;
 clMaxRef: number;
 cd0: number;
 oswaldE: number;
 thicknessPct: number;
 camberPct: number;
 updatedAt: number;
}

export function saveCustomTunnelFoil(payload: CustomTunnelFoilPayload, navigate = true) {
 const serialized = JSON.stringify(payload);
 try { sessionStorage.setItem(CUSTOM_TUNNEL_FOIL_KEY, serialized); } catch {}
 try { localStorage.setItem(CUSTOM_TUNNEL_FOIL_KEY, serialized); } catch {}
 window.dispatchEvent(new CustomEvent(CUSTOM_TUNNEL_EVENT, { detail: payload }));
 if (navigate) {
  location.hash = '#play/tunnel';
 }
}

export function loadCustomTunnelFoil(): { payload: CustomTunnelFoilPayload; fromSession: boolean } | null {
 for (const [store, fromSession] of [[sessionStorage, true], [localStorage, false]] as const) {
  try {
   const raw = store.getItem(CUSTOM_TUNNEL_FOIL_KEY);
   if (!raw) continue;
   const p = JSON.parse(raw) as Partial<CustomTunnelFoilPayload>;
   if (
    p &&
    typeof p.name === 'string' &&
    Array.isArray(p.points) &&
    p.points.length >= 16 &&
    Number.isFinite(p.spanMm) &&
    Number.isFinite(p.clMaxRef)
   ) {
    return { payload: p as CustomTunnelFoilPayload, fromSession };
   }
  } catch {}
 }
 return null;
}
