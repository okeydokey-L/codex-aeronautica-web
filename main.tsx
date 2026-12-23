import {lazy,Suspense,useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {LazyMotion,domMax} from 'framer-motion';
import Home from './Home';
import {extraTabs} from './Extras';
import {playTabs} from './play-data';
import {ModuleNav,SiteFooter} from './SiteChrome';
import {initAnalytics} from './analytics';
import './style.css';
import './engineering.css';
const Tools=lazy(()=>import('./Tools'));
const Playground=lazy(()=>import('./Playground'));
const InvoiceAdmin=lazy(()=>import('./InvoiceAdmin'));
const GalleryPage=lazy(()=>import('./GalleryPage'));
const toolIds=['parameters','weight','curve','airfoil',...extraTabs.map(t=>t[0])];
function classifyRoute(hash:string){
 const home=['','#','#home','#about','#work'].includes(hash);
 const tool=hash==='#tools'||toolIds.some(id=>hash==='#tools/'+id);
 const play=hash==='#play'||playTabs.some(t=>hash==='#play/'+t.id);
 const gallery=hash==='#gallery'||hash==='#tools/gallery';
 const admin=hash==='#admin/invoices'||hash==='#admin';
 return {home,tool,play,gallery,admin,missing:!home&&!tool&&!play&&!gallery&&!admin};
}
function updatePageTitle(hash:string){
 const {tool,play,gallery,admin,missing}=classifyRoute(hash);
 document.title=missing?'未找到页面 — 展翼航模社':admin?'社团账房 — 展翼航模社':gallery?'作品与相册 — 展翼航模社':tool?'航模工具台 — 展翼航模社':play?'飞行乐园 — 展翼航模社':'展翼航模社 — 让想法在这里展翼';
}
function App(){
 const [hash,H]=useState(location.hash);
 const [toolsVisited,setToolsVisited]=useState(()=>classifyRoute(location.hash).tool);
 useEffect(()=>{
  const change=()=>{updatePageTitle(location.hash);H(location.hash)};
  change();
  window.addEventListener('hashchange',change);
  initAnalytics();
  return()=>window.removeEventListener('hashchange',change);
 },[]);
 const {home,tool,play,gallery,admin,missing}=classifyRoute(hash);
 useEffect(()=>{
  if(tool)setToolsVisited(true);
 },[tool]);
 useEffect(()=>{
  if(hash==='#about'||hash==='#work')requestAnimationFrame(()=>document.getElementById(hash.slice(1))?.scrollIntoView());else window.scrollTo(0,0);
 },[hash]);
 return <>{home&&<Home/>}{play&&<Suspense fallback={<main className="play-loading" role="status">正在打开飞行乐园…</main>}><Playground route={hash}/></Suspense>}{gallery&&<Suspense fallback={<main className="play-loading" role="status">正在打开作品与相册…</main>}><GalleryPage/></Suspense>}{admin&&<Suspense fallback={<main className="play-loading" role="status">正在打开社团账房…</main>}><InvoiceAdmin/></Suspense>}{toolsVisited&&<div hidden={!tool}><Suspense fallback={<main className="play-loading" role="status">正在展开气动与结构计算台…</main>}><Tools/></Suspense></div>}{missing&&<div className="tool-app"><ModuleNav section="tools"/><main className="not-found"><span>404</span><h1>这条航线还不存在</h1><p>链接可能有误，返回首页或进入工具台继续探索。</p><a className="club-button" href="#home">返回首页</a></main><SiteFooter/></div>}</>;
}
createRoot(document.getElementById('root')!).render(<LazyMotion features={domMax} strict><App/></LazyMotion>);
