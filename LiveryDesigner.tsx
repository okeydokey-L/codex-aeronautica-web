import {useRef, useState} from 'react';
import {Download, Save, RotateCcw, Box} from 'lucide-react';
import {PlaneDrawing} from './PlaneDrawing';
import {defaultLivery, LIVERY_KEY} from './play-data';
import {saveFile} from './tool-utils';
import type {Livery} from './play-data';

const palettes = [
  {name: '展翼蓝', body: '#e4e7e9', wing: '#dce4e8', accent: '#4cb3f0'},
  {name: '日落橙', body: '#efebe2', wing: '#efebe2', accent: '#ed824b'},
  {name: '竞速红', body: '#30343a', wing: '#e4e7e9', accent: '#ee5757'},
];
export default function LiveryDesigner({paint, onChange}: {paint: Livery; onChange: (p: Livery) => void}) {
  const svg = useRef<SVGSVGElement>(null);
  const [message, setMessage] = useState(''), [exporting, setExporting] = useState(false);
  const update = (key: keyof Livery, value: string) => onChange({...paint, [key]: value});
  function serialized() {if (!svg.current) throw Error('预览未就绪。'); return new XMLSerializer().serializeToString(svg.current);}
  function save() {
    try {localStorage.setItem(LIVERY_KEY, JSON.stringify(paint)); setMessage('涂装已保存到此浏览器，下次打开会恢复。');}
    catch {setMessage('本机保存失败，请导出 SVG 或 PNG 保留设计。');}
  }
  async function exportPNG() {
    setExporting(true);
    let url = '';
    try {
      url = URL.createObjectURL(new Blob([serialized()], {type: 'image/svg+xml'}));
      const image = new Image(); image.src = url; await image.decode();
      const canvas = document.createElement('canvas'); canvas.width = 1800; canvas.height = 1200;
      const ctx = canvas.getContext('2d'); if (!ctx) throw Error('浏览器无法生成图片。');
      ctx.drawImage(image, 0, 0, 1800, 1200);
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(Error('图片生成失败。')), 'image/png'));
      saveFile('展翼涂装.png', blob); setMessage('PNG 已导出，尺寸 1800 × 1200。');
    } catch (e) {setMessage('导出失败：' + (e as Error).message);}
    finally {if (url) URL.revokeObjectURL(url); setExporting(false);}
  }
  return <section className="play-experience" aria-labelledby="paint-title">
    <div className="play-heading"><div><h2 id="paint-title">给你的飞机，一个新名字。</h2><p>配色、编号与翼尖图案，改完直接去 3D 展示台看看。</p></div><span className="play-caption">涂装概念图 · 非加工图纸</span></div>
    <div className="play-layout">
      <div className="play-stage paint-stage"><div className="stage-bar"><span>高翼练习机 / 俯视图</span><span>{paint.registration || '未编号'}</span></div><PlaneDrawing ref={svg} paint={paint}/><div className="play-actions drawing-actions"><a href="#play/showroom"><Box size={17}/>在 3D 中查看</a><span>相同配色，同一架飞机。</span></div></div>
      <div className="play-controls">
        <h3>选一套配色</h3><div className="palette-presets">{palettes.map(p => <button key={p.name} onClick={() => onChange({...paint, body: p.body, wing: p.wing, accent: p.accent})}><span style={{background: p.accent}} aria-hidden="true"/>{p.name}</button>)}</div>
        <div className="color-fields">{([['body', '机身颜色'], ['wing', '机翼颜色'], ['accent', '点缀颜色']] as const).map(([key, label]) => <label key={key}>{label}<input type="color" aria-label={label} value={paint[key]} onChange={e => update(key, e.target.value)}/></label>)}</div>
        <label className="play-field">翼面图案<select value={paint.pattern} onChange={e => update('pattern', e.target.value)}><option value="tips">翼尖配色</option><option value="bands">竞速条带</option><option value="plain">纯色机翼</option></select></label>
        <label className="play-field">飞机编号<input aria-label="飞机编号" value={paint.registration} maxLength={12} placeholder="ZY-001" onChange={e => update('registration', e.target.value.toUpperCase().replace(/[^A-Z0-9 -]/g, ''))}/><small>最多 12 位字母、数字、空格或短横线。</small></label>
        <div className="play-actions"><button className="play-primary" onClick={save}><Save size={17}/>保存涂装</button><button aria-label="恢复默认涂装" onClick={() => {onChange({...defaultLivery}); setMessage('已恢复默认预览；点击保存后才会覆盖本机涂装。');}}><RotateCcw size={17}/></button></div>
        <div className="play-actions"><button onClick={() => {try {saveFile('展翼涂装.svg', serialized()); setMessage('SVG 已导出，可用矢量编辑器继续修改。');} catch(e) {setMessage((e as Error).message);}}}><Download size={16}/>导出 SVG</button><button disabled={exporting} onClick={exportPNG}><Download size={16}/>{exporting ? '生成中…' : '导出 PNG'}</button></div>
        <p role="status" className="play-status">{message || '颜色即时预览。点击保存，将配色留在当前浏览器。'}</p>
      </div>
    </div>
  </section>;
}
