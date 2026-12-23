import {lazy, Suspense, useState} from 'react';
import {RotateCcw, Palette} from 'lucide-react';
import type {Livery} from './play-data';
const AircraftScene=lazy(()=>import('./AircraftScene'));

export default function Showroom({paint}:{paint:Livery}) {
  const [exploded,setExploded]=useState(false),[spin,setSpin]=useState(false),[view,setView]=useState('perspective'),[reset,setReset]=useState(0);
  return <section className="play-experience" aria-labelledby="showroom-title">
    <div className="play-heading"><div><h2 id="showroom-title">绕着它，看一圈。</h2><p>拖动旋转，滚轮或双指缩放。你的涂装已经准备好了。</p></div><span className="play-caption">练习机概念模型 · 不提供结构尺寸</span></div>
    <div className="play-layout">
      <div className="play-stage showroom-stage"><div className="stage-bar"><span>{paint.registration || '展翼练习机'}</span><span>{exploded?'部件分解视图':'整机展示'}</span></div>
        <Suspense fallback={<div className="scene-loading" role="status">正在打开 3D 展示台…</div>}><AircraftScene paint={paint} exploded={exploded} spin={spin} view={view} reset={reset}/></Suspense>
        <p className="stage-footnote">配色来自涂装设计器。可使用右侧视角按钮，无需拖动。</p>
      </div>
      <div className="play-controls"><h3>观察视角</h3><div className="view-buttons">{[['perspective','立体'],['top','俯视'],['side','侧视'],['front','正视']].map(([id,name])=><button key={id} aria-pressed={view===id} onClick={()=>{setView(id);setReset(n=>n+1)}}>{name}</button>)}</div>
        <label className="play-toggle"><input type="checkbox" checked={exploded} onChange={e=>setExploded(e.target.checked)}/><span>拆开看结构</span></label>
        <label className="play-toggle"><input type="checkbox" checked={spin} onChange={e=>setSpin(e.target.checked)}/><span>自动旋转</span></label>
        <div className="play-actions"><button onClick={()=>{setView('perspective');setReset(n=>n+1);setSpin(false);setExploded(false)}}><RotateCcw size={17}/>重置视角与结构</button></div>
        <div className="component-key"><h3>认一认这些部件</h3><p><strong>主翼</strong>提供主要升力，分解时向上移。</p><p><strong>机身</strong>连接各部件，容纳机载设备。</p><p><strong>尾翼</strong>参与稳定与操纵，位于机尾。</p><p><strong>动力组件</strong>机头螺旋桨与桨罩。</p></div>
        <a className="play-link" href="#play/paint"><Palette size={17}/>回到涂装设计器</a>
      </div>
    </div>
  </section>;
}
