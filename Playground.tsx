import { ModuleNav, SiteFooter } from './SiteChrome';
import { lazy, Suspense, useEffect, useState } from 'react';
import { m, useReducedMotion } from 'framer-motion';
import PaperChallenge from './PaperChallenge';
import PaintStudio2D from './PaintStudio2D';
import WindTunnel from './WindTunnel';
import { LIVERY_KEY, loadLivery, playTabs } from './play-data';
import { AIRCRAFT_KEY, loadAircraftId } from './aircraft-catalog';
import './play.css';

const Showroom3D = lazy(() => import('./Showroom3D'));
const EASE = [0.16, 1, 0.3, 1] as const;

export default function Playground({ route }: { route: string }) {
  const tab = playTabs.some(t => t.id === route.split('/')[1]) ? route.split('/')[1] : 'flight';
  const [paint, setPaint] = useState(loadLivery);
  const [aircraftId, setAircraftId] = useState(loadAircraftId);
  const reduced = useReducedMotion();

  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === AIRCRAFT_KEY || event.key === null) setAircraftId(loadAircraftId());
      if (event.key === LIVERY_KEY || event.key === null) setPaint(loadLivery());
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  return (
    <div className="play-app">
      <ModuleNav section="play" />
      <main>
        <m.div
          className="play-intro"
          initial={reduced ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: EASE }}
        >
          <div>
            <h1>先玩起来，再飞远一点。</h1>
            <p>折一架，涂一架。把飞行的想法放到眼前。</p>
          </div>
        </m.div>
        <nav className="play-tabs" aria-label="飞行乐园导航">
          {playTabs.map((t, i) => {
            const active = tab === t.id;
            return (
              <a key={t.id} href={'#play/' + t.id} aria-current={active ? 'page' : undefined}>
                {active && (
                  <m.span
                    layoutId={reduced ? undefined : 'play-tab-indicator'}
                    className="play-tab-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    aria-hidden="true"
                  />
                )}
                <span className="play-tab-content">
                  <span className="play-tab-icon" aria-hidden="true">
                    {['↗', '◒', '◇', '≋'][i]}
                  </span>
                  {t.label}
                </span>
              </a>
            );
          })}
        </nav>
        <div hidden={tab !== 'flight'}>
          <PaperChallenge active={tab === 'flight'} />
        </div>
        <div hidden={tab !== 'paint'}>
          <PaintStudio2D livery={paint} onChange={setPaint} aircraftId={aircraftId} onAircraftChange={setAircraftId} />
        </div>
        {tab === 'showroom' && (
          <Suspense fallback={<p className="play-loading" role="status">正在打开 3D 展示台…</p>}>
            <Showroom3D livery={paint} aircraftId={aircraftId} onAircraftChange={setAircraftId} />
          </Suspense>
        )}
        {tab === 'tunnel' && <WindTunnel />}
      </main>
      <SiteFooter className="play-footer" note="浏览器里玩，本机留住作品与纪录。" />
    </div>
  );
}
