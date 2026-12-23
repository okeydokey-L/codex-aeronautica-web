import {useEffect, useMemo, useRef, useState} from 'react';
import {Pause, Play, RotateCcw, Send} from 'lucide-react';
import {paperModels, readRecord, RECORD_KEY, simulateFlight} from './play-data';
import type {Flight, FlightRecord, PaperId} from './play-data';

type Round = {flight: Flight; model: PaperId; angle: number; speed: number; wind:number};
const windLabel=(wind:number)=>wind===0?'无风':`${wind<0?'逆风':'顺风'} ${Math.abs(wind)} m/s`;
export default function PaperChallenge({active}: {active: boolean}) {
  const [model, setModel] = useState<PaperId>('balanced');
  const [angle, setAngle] = useState(25), [speed, setSpeed] = useState(12);
  const [wind,setWind]=useState(0);
  const [round, setRound] = useState<Round | null>(null);
  const [progress, setProgress] = useState(0), [status, setStatus] = useState<'ready' | 'flying' | 'paused' | 'landed'>('ready');
  const [record, setRecord] = useState<FlightRecord | null>(readRecord);
  const [message, setMessage] = useState(''), [storageWarning, setStorageWarning] = useState('');
  const elapsed = useRef(0);
  const busy = status === 'flying' || status === 'paused';
  const course = useMemo(() => round?.flight || null, [round]);

  useEffect(() => {if (!active) setStatus(s => s === 'flying' ? 'paused' : s);}, [active]);
  useEffect(() => {
    const pause = () => {if (document.hidden) setStatus(s => s === 'flying' ? 'paused' : s);};
    document.addEventListener('visibilitychange', pause);
    return () => document.removeEventListener('visibilitychange', pause);
  }, []);
  useEffect(() => {
    if (status !== 'flying' || !active || !round) return;
    let raf = 0, last = 0;
    const animationDuration = Math.min(8, Math.max(2, round.flight.duration));
    const step = (now: number) => {
      if (last) elapsed.current += Math.min((now - last) / 1000, .1);
      last = now;
      const fraction = Math.min(1, elapsed.current / animationDuration);
      setProgress(fraction);
      if (fraction >= 1) {
        setStatus('landed');
        if(round.wind===0){
          const next: FlightRecord = {distance: round.flight.distance, model: round.model, angle: round.angle, speed: round.speed};
          setRecord(prev=>!prev||next.distance>prev.distance?next:prev);
          setMessage('已落地。无风成绩计入本机纪录。');
        }else setMessage('已落地。有风成绩仅显示本轮距离。');
      } else raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [status, active, round]);
  useEffect(()=>{
    if(!record||status!=='landed'||round?.wind!==0)return;
    try {localStorage.setItem(RECORD_KEY,JSON.stringify(record));setStorageWarning('');}
    catch {setStorageWarning('浏览器无法保存纪录；本次纪录暂留在页面中。');}
  },[record,status,round]);

  const shown = course ? course.points[Math.min(course.points.length - 1, Math.floor(progress * (course.points.length - 1)))] : {x: 0, y: 1.5, t: 0, angle: angle * Math.PI / 180};
  const scale = Math.min(710 / Math.max(35, course ? Math.ceil(course.distance / 10) * 10 : 35), 230 / Math.max(10, course ? course.height * 1.2 : 10));
  const maxX = 710 / scale;
  const px = (x: number) => 48 + x * scale;
  const py = (y: number) => 306 - y * scale;
  const trail = course?.points.slice(0, Math.floor(progress * (course.points.length - 1)) + 1).map(p => `${px(p.x)},${py(p.y)}`).join(' ');

  function launch() {
    elapsed.current = 0;
    setProgress(0); setMessage('');
    setRound({flight: simulateFlight(model, angle, speed,wind), model, angle, speed,wind});
    setStatus('flying');
  }
  function reset() {setRound(null); setProgress(0); elapsed.current = 0; setStatus('ready'); setMessage('');}
  return <section className="play-experience" aria-labelledby="flight-title">
    <div className="play-heading"><div><h2 id="flight-title">这一掷，能飞多远？</h2><p>比较三种折翼在逆风、顺风与无风下的轨迹。</p></div><span className="play-caption">游戏模拟 · 不用于航模设计计算</span></div>
    <div className="play-layout">
      <div className="play-stage flight-stage">
        <div className="stage-bar"><span>{status === 'ready' ? '等待起飞' : status === 'flying' ? '飞行中' : status === 'paused' ? '已暂停' : '本轮已结束'}</span><span>起掷高度 1.5 m · {windLabel(round?.wind??wind)}</span></div>
        <svg viewBox="0 0 800 370" className="flight-scene" role="img" aria-label={`纸飞机飞行场景，当前距离 ${shown.x.toFixed(1)} 米`}>
          <rect width="800" height="370" fill="#ecdfc1"/>
          <path d="M0 306H800V370H0Z" fill="#dccaa6"/>
          <path d="M0 306H800" stroke="#9a8464" strokeWidth="1.4"/>
          {[0, 1, 2, 3, 4].map(i => <g key={i} fill="#533c26" fontSize="14"><path d={`M${px(maxX * i / 4)} 306v8`} stroke="#755b3e"/><text x={px(maxX * i / 4)} y="343" textAnchor="middle">{(maxX * i / 4).toFixed(0)} m</text></g>)}
          <g stroke="#c2ae8b" fill="none" strokeWidth="1.6"><path d="M97 110h54m-27-15h73 M531 85h91m-63-14h37 M350 157h40"/></g>
          {trail && <polyline points={trail} fill="none" stroke="#8a531e" strokeWidth="2.2" strokeDasharray="4 5"/>}
          <g transform={`translate(${px(shown.x)},${py(shown.y)}) rotate(${-shown.angle * 180 / Math.PI})`}>
            <path d="M21 0L-17-11-9 0-17 11Z" fill="#faf3e2" stroke="#2b1d11" strokeWidth="1.6"/>
            <path d="M21 0H-9L-17 11Z" fill="#d9c094"/>
          </g>
        </svg>
        <div className="flight-stats"><div><span>{status === 'landed' ? '本轮距离' : '飞行距离'}</span><strong data-testid="flight-distance">{shown.x.toFixed(1)} <small>m</small></strong></div><div><span>本机最远纪录</span><strong data-testid="flight-best">{record ? record.distance.toFixed(1) : '—'} <small>m</small></strong></div><div><span>本轮最高点</span><strong>{course && status === 'landed' ? course.height.toFixed(1) : '—'} <small>m</small></strong></div></div>
        <p className="play-status" role="status">{storageWarning || message || (status === 'paused' ? '点击继续飞行，或重置这一轮。' : status === 'flying' ? '飞行中，观察轨迹与落地距离。' : '选择机翼与投掷参数，然后点击起飞。')}</p>
      </div>
      <div className="play-controls">
        <fieldset disabled={busy}><legend>选择折翼</legend><div className="model-options">{paperModels.map(p => <label key={p.id} className={model === p.id ? 'selected' : ''}><input type="radio" name="paper-model" value={p.id} checked={model === p.id} onChange={() => setModel(p.id)}/><span>{p.name}<small>{p.description}</small></span></label>)}</div>
          <label className="play-range">投掷角度 <output>{angle}°</output><input aria-label="投掷角度" type="range" min="5" max="60" value={angle} onChange={e => setAngle(+e.target.value)}/></label>
          <label className="play-range">投掷力度 <output>{speed} m/s</output><input aria-label="投掷力度" type="range" min="4" max="18" value={speed} onChange={e => setSpeed(+e.target.value)}/></label>
          <label className="play-range">风速 <output>{windLabel(wind)}</output><input aria-label="风速" aria-valuetext={windLabel(wind)} type="range" min="-3" max="3" step="0.5" value={wind} onChange={e=>setWind(+e.target.value)}/></label>
        </fieldset>
        <div className="play-actions">
          {busy ? <button className="play-primary" onClick={() => setStatus(status === 'flying' ? 'paused' : 'flying')}>{status === 'flying' ? <Pause size={18}/> : <Play size={18}/>} {status === 'flying' ? '暂停' : '继续飞行'}</button> : <button className="play-primary" onClick={launch}><Send size={18}/>{status === 'landed' ? '再飞一次' : '起飞'}</button>}
          <button onClick={reset} aria-label="重置本轮"><RotateCcw size={18}/></button>
        </div>
        <p className="play-note">横纵距离采用相同比例。最远纪录仅比较无风成绩。</p>
        {record && <p className="record-detail">纪录配置：{paperModels.find(p => p.id === record.model)?.name} · {record.angle}° · {record.speed} m/s</p>}
      </div>
    </div>
  </section>;
}
