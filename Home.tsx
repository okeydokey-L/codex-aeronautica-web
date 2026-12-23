import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUpRight, BookOpen, Expand, Menu, Plane, Wind, X } from 'lucide-react';
import { AnimatePresence, m, useReducedMotion, useScroll, useSpring } from 'framer-motion';
import { siteConfig } from './site-config';
import { SiteFooter } from './SiteChrome';
import { extraTabs } from './Extras';
import { naca4 } from './foil-math';
import { STORY_CHAPTERS } from './aviation-story';
import CodexIntroOverlay from './CodexIntroOverlay';
import { CodexCardSeasonEmbed, CodexFestivalEditionNote, CodexWinterSnowfall } from './CodexFestivalDecor';
import { detectFestivalForDate, getFestivalSpec } from './codex-festivals';
import type { FestivalId } from './codex-festivals';
import {
  CodexAstrolabeRose,
  CodexEraGlyph,
  CodexFlightArcFlourish,
  CodexFolioDivider,
  CodexWaxSeal,
} from './CodexOrnaments';
import './home.css';

const AviationStory3D = lazy(() => import('./AviationStory3D'));

const EASE = [0.23, 1, 0.32, 1] as const;
const INTRO_SEEN_KEY = 'zhanyi-codex-intro-seen';

function shouldAutoPlayIntro(): boolean {
  try {
    const h = window.location.hash;
    const isRootHome = h === '' || h === '#' || h === '#home';
    if (!isRootHome) return false;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    return sessionStorage.getItem(INTRO_SEEN_KEY) !== '1';
  } catch {
    return false;
  }
}

const foilSpecs: Record<string, { camber: string; thick: string; zeroLift: string; role: string }> = {
  '2412': { camber: '2.0%', thick: '12%', zeroLift: '-2.1°', role: '经典练习机 · 平衡升阻' },
  '0012': { camber: '0.0%', thick: '12%', zeroLift: '0.0°', role: '对称特技翼 · 倒飞无偏置' },
  '4412': { camber: '4.0%', thick: '12%', zeroLift: '-4.2°', role: '高弯度翼型 · 慢飞与滑翔' },
};

const ARCHIVAL_PLATES = [
  {
    id: 'davinci-1505',
    code: '典藏手稿一 · 1505 年',
    title: '达芬奇《论鸟的飞行》机械扑翼与空气螺旋手稿',
    caption: '鹅毛笔铁胆墨水原稿复绘：剖析关节翼骨、木质齿轮滑轮连杆、空气螺旋升力器与维特鲁威羽翼几何。',
    src: '/media/codex-davinci-1505.webp',
    alt: '1505 年达芬奇论鸟的飞行手稿：机械扑翼、木质齿轮传动、空气螺旋与鸟翼几何草图',
  },
  {
    id: 'wright-1903',
    code: '典藏手稿二 · 1903 年基蒂霍克',
    title: '莱特一号双翼张线、1:20 翼型与风洞升力实验笔记',
    caption: '1903 航空工程手稿复绘：双翼翘曲桁架与对角张线、前置鸭翼、自建风洞升力曲线与 24° 木桨螺距几何。',
    src: '/media/codex-wright-1903.webp',
    alt: '1903 年基蒂霍克莱特一号工程手稿：正侧视图、1比20弯度翼型、升力曲线与螺旋桨螺距图',
  },
] as const;

type ArchivalPlate = (typeof ARCHIVAL_PLATES)[number];

const WORKBENCH_PLATES = [
  { roman: '一', name: '气动与翼面性能', desc: 'ISA 大气密度、失速/巡航速、雷诺数与 WCL 分级', href: '#tools/parameters' },
  { roman: '二', name: '动力与续航匹配', desc: '无刷电机桨叶推重比、内阻压降、Peukert 与电调选型', href: '#tools/battery' },
  { roman: '三', name: '重心与静稳定裕度', desc: '平尾容积 V_H、中性点 NP、静稳裕度 SM 与飞翼校核', href: '#tools/cg' },
  { roman: '四', name: '翼型与 3D 肋片', desc: 'UIUC 翼型库、厚度弯度零升迎角与 DXF 激光导出', href: '#tools/airfoil' },
  { roman: '五', name: '3D 航模展示台', desc: '6 款机型部件点选、无级拆解与本地 .glb', href: '#play/showroom' },
  { roman: '六', name: '3D 迷你风洞', desc: '9 层体积烟幕流场与 3D 网格实时翼型切片', href: '#play/tunnel' },
];

function foilToCodexPath(code: string): string {
  const pts = naca4(code);
  return (
    pts
      .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${(52 + x * 442).toFixed(2)},${(156 - y * 442).toFixed(2)}`)
      .join(' ') + ' Z'
  );
}

export default function Home() {
  const [foil, setFoil] = useState('2412');
  const [coverIndex, setCoverIndex] = useState(0);
  const [showFoil, setShowFoil] = useState(false);
  const coverNames = ['莱特飞行者一号', '悬臂单翼机', '喷气客机', '无尾飞翼', '展翼 KT-KFm2'];
  const [menu, setMenu] = useState(false);
  const [activeChapter, setActiveChapter] = useState(0);
  const [lightboxPlate, setLightboxPlate] = useState<ArchivalPlate | null>(null);
  const activeFestival: FestivalId = useMemo(() => detectFestivalForDate(), []);
  const activeFestivalSpec = useMemo(() => getFestivalSpec(activeFestival), [activeFestival]);
  const [showIntro, setShowIntro] = useState<boolean>(() => shouldAutoPlayIntro());
  const [heroRevealed, setHeroRevealed] = useState<boolean>(() => !shouldAutoPlayIntro());
  const [introKey, setIntroKey] = useState(0);
  const menuButton = useRef<HTMLButtonElement>(null);
  const figureRef = useRef<HTMLDivElement>(null);
  const chapterRefs = useRef<(HTMLElement | null)[]>([]);
  const reduced = Boolean(useReducedMotion());

  const handleIntroReveal = useCallback(() => {
    setHeroRevealed(true);
    try {
      sessionStorage.setItem(INTRO_SEEN_KEY, '1');
    } catch {}
  }, []);

  const handleIntroComplete = useCallback(() => {
    setShowIntro(false);
    setHeroRevealed(true);
    try {
      sessionStorage.setItem(INTRO_SEEN_KEY, '1');
    } catch {}
  }, []);

  const replayIntro = useCallback(() => {
    setMenu(false);
    setFoil('2412');
    setShowFoil(false);
    setCoverIndex(0);
    window.scrollTo({ top: 0, behavior: 'auto' });
    setHeroRevealed(false);
    setIntroKey(k => k + 1);
    setShowIntro(true);
  }, []);

  const { scrollYProgress } = useScroll();
  const smoothScroll = useSpring(scrollYProgress, { stiffness: 150, damping: 28, restDelta: 0.001 });

  useEffect(() => {
    const close = () => setMenu(false);
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxPlate(null);
        setMenu(false);
        menuButton.current?.focus();
      }
    };
    window.addEventListener('hashchange', close);
    window.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('hashchange', close);
      window.removeEventListener('keydown', escape);
    };
  }, []);

  // Scroll-spy chapters cleanly via IntersectionObserver
  useEffect(() => {
    const nodes = chapterRefs.current.filter((n): n is HTMLElement => Boolean(n));
    if (nodes.length === 0) return;

    const observer = new IntersectionObserver(
      entries => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const idx = Number((entry.target as HTMLElement).dataset.chapterIndex);
            if (Number.isFinite(idx)) {
              setActiveChapter(prev => (prev === idx ? prev : idx));
            }
          }
        }
      },
      { rootMargin: '-36% 0px -44% 0px', threshold: 0.01 }
    );

    nodes.forEach(node => observer.observe(node));
    return () => observer.disconnect();
  }, []);

  const jumpToChapter = useCallback((idx: number) => {
    setActiveChapter(idx);
    const target = chapterRefs.current[idx];
    if (target) {
      target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
    }
  }, [reduced]);

  const scrollToStoryline = () => {
    document.getElementById('storyline')?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
  };

  const foilPath = useMemo(() => foilToCodexPath(foil), [foil]);
  const activeFoilInfo = foilSpecs[foil] ?? foilSpecs['2412'];
  const progressPct = ((activeChapter + 1) / STORY_CHAPTERS.length) * 100;

  return (
    <div className="club-home codex-home" data-festival={activeFestival}>
      {showIntro && (
        <CodexIntroOverlay
          key={introKey}
          targetRef={figureRef}
          onRevealStart={handleIntroReveal}
          onComplete={handleIntroComplete}
          reduced={reduced}
          festival={activeFestival}
        />
      )}

      {!reduced && (
        <m.div
          className="codex-scroll-bar"
          style={{ scaleX: smoothScroll }}
          aria-hidden="true"
        />
      )}

      {/* Subtle antique laid-paper, Vitruvian backdrop texture & drafting margin rulers */}
      <div className="codex-paper-texture" aria-hidden="true" />
      <div className="codex-center-crease" aria-hidden="true" />
      <div className="codex-margin-ruler codex-margin-ruler-left" aria-hidden="true" />
      <div className="codex-margin-ruler codex-margin-ruler-right" aria-hidden="true" />

      <header className="club-nav codex-nav">
        <a href="#home" className="club-logo codex-brand">
          <span className="codex-emblem" aria-hidden="true">
            <Plane size={17} />
          </span>
          <span className="codex-brand-name">展翼航模社</span>
          <span className="codex-brand-latin">ZHANYI AEROLAB</span>
        </a>

        <button
          ref={menuButton}
          className="mobile-menu-toggle"
          aria-label={menu ? '关闭导航菜单' : '打开导航菜单'}
          aria-expanded={menu}
          aria-controls="home-menu"
          onClick={() => setMenu(!menu)}
        >
          {menu ? <X size={21} /> : <Menu size={21} />}
        </button>

        <nav
          id="home-menu"
          className={menu ? 'is-open' : ''}
          aria-label="主页导航"
          onClick={() => setMenu(false)}
        >
          <a href="#storyline" onClick={e => { e.preventDefault(); scrollToStoryline(); }}>
            飞行手稿
          </a>
          <a href="#work">设计工具箱</a>
          <a href="#gallery">作品相册</a>
          <a href="#about">关于展翼</a>
          <a href="#play/tunnel">飞行乐园</a>
        </nav>

        <div className="codex-nav-actions">
          <button
            type="button"
            className="codex-replay-btn"
            onClick={replayIntro}
            title="重播古籍开卷动画"
          >
            <BookOpen size={14} />
            <span>重播开场</span>
          </button>
          <a href="#tools/parameters" className="codex-nav-cta">
            进入工具台 <ArrowUpRight size={15} className="arrow-nudge" />
          </a>
        </div>
      </header>

      <main className="codex-main">
        {/* ==================== FOLIO I: CODEX PROLOGUE ==================== */}
        <section className="codex-prologue" aria-labelledby="prologue-title">

          <div className="codex-prologue-grid">
            <div className="codex-prologue-copy" key={`copy-${introKey}`}>
              <m.div
                className="codex-kicker"
                initial={reduced ? false : { opacity: 0, y: 10 }}
                animate={heroRevealed ? { opacity: 1, y: 0 } : { opacity: 0, y: 10 }}
                transition={{ duration: 0.48, ease: EASE }}
              >
                展翼航模社　／　飞行手稿　1903 — 2026
              </m.div>

              

              <m.h1
                id="prologue-title"
                className="codex-hero-title"
                initial={reduced ? false : { opacity: 0, y: 18 }}
                animate={heroRevealed ? { opacity: 1, y: 0 } : { opacity: 0, y: 18 }}
                transition={{ duration: 0.64, delay: heroRevealed ? 0.08 : 0, ease: EASE }}
              >
                从一张图纸，
                <br />
                到第一次<span className="codex-ochre-word">起飞</span>。
              </m.h1>

              <m.p
                className="codex-hero-lead"
                initial={reduced ? false : { opacity: 0, y: 14 }}
                animate={heroRevealed ? { opacity: 1, y: 0 } : { opacity: 0, y: 14 }}
                transition={{ duration: 0.58, delay: heroRevealed ? 0.2 : 0, ease: EASE }}
              >
                在展翼，我们画翼型、切 KT 板，带着亲手做的飞机去试飞。翻开这本手稿，看看一架飞机是怎么飞起来的。
              </m.p>

              <m.div
                className="codex-hero-actions"
                initial={reduced ? false : { opacity: 0, y: 12 }}
                animate={heroRevealed ? { opacity: 1, y: 0 } : { opacity: 0, y: 12 }}
                transition={{ duration: 0.52, delay: heroRevealed ? 0.42 : 0, ease: EASE }}
              >
                <button type="button" className="codex-btn-ink" onClick={scrollToStoryline}>
                  翻阅飞行手稿 <ArrowDown size={16} />
                </button>
                <a className="codex-btn-vellum" href="#play/tunnel">
                  试试迷你风洞 <Wind size={15} />
                </a>
              </m.div>
            </div>

            <div className="flight-plate">
              <div className="flight-figure" ref={figureRef}>
                <CodexAstrolabeRose className="flight-rose" />
                {showIntro ? null : showFoil ? (
                  <div className="codex-tabula-card">
                    <CodexCardSeasonEmbed festival={activeFestival} variant="card" placement="bl" />
                    <div className="codex-tabula-head">
                      <span>图版一 · 达芬奇扑翼几何 × 现代 NACA 翼型</span>
                      <label className="codex-foil-select">
                        <span>翼型</span>
                        <select aria-label="首页手稿翼型切换" value={foil} onChange={e => setFoil(e.target.value)}>
                          <option value="2412">NACA 2412</option>
                          <option value="0012">NACA 0012</option>
                          <option value="4412">NACA 4412</option>
                        </select>
                      </label>
                    </div>

                    <svg
                      viewBox="0 0 540 292"
                      className="codex-tabula-svg"
                      role="img"
                      aria-label={`NACA ${foil} 手稿叠合翼型图`}
                    >
                      <g fill="none" stroke="#c0ac88" strokeWidth="0.9">
                        <circle cx="163" cy="156" r="114" strokeDasharray="3 5" />
                        <circle cx="163" cy="156" r="68" />
                        <line x1="20" y1="156" x2="520" y2="156" />
                        <line x1="163" y1="24" x2="163" y2="274" />
                        <path d="M 163 156 L 306 62" strokeDasharray="4 4" />
                        <path d="M 163 156 L 466 96" strokeDasharray="4 4" />
                        <path d="M 231 156 A 68 68 0 0 0 216 112" stroke="#8a531e" strokeWidth="1.2" />
                      </g>

                      {/* Da Vinci Ornithopter feathered spar sketch */}
                      <g fill="none" stroke="#8c7152" strokeWidth="1.1">
                        <path d="M 56 142 Q 170 46 344 66 Q 444 80 502 130" />
                        <path d="M 106 106 L 148 154 M 164 80 L 204 154 M 232 66 L 270 154 M 304 66 L 340 154 M 378 78 L 410 152" />
                        <circle cx="164" cy="80" r="3" fill="#f3e8cf" stroke="#533c26" />
                        <circle cx="232" cy="66" r="3" fill="#f3e8cf" stroke="#533c26" />
                        <circle cx="304" cy="66" r="3" fill="#f3e8cf" stroke="#533c26" />
                      </g>

                      {/* Live Morphed NACA Airfoil in deep iron-gall ink */}
                      <m.path
                        d={foilPath}
                        initial={{ d: foilPath }}
                        animate={{ d: foilPath }}
                        transition={{ duration: reduced ? 0 : 0.55, ease: EASE }}
                        fill="rgba(138, 83, 30, 0.13)"
                        stroke="#2b1d11"
                        strokeWidth="2.2"
                      />

                      {/* 25% MAC Aerodynamic Center + Lift Vector */}
                      <circle cx="163" cy="156" r="5" fill="#f3e8cf" stroke="#8a531e" strokeWidth="2" />
                      <line x1="163" y1="151" x2="163" y2="48" stroke="#8a531e" strokeWidth="1.6" />
                      <polygon points="163,40 158,52 168,52" fill="#8a531e" />
                      <text x="175" y="54" fill="#8a531e" fontFamily="Georgia, serif" fontStyle="italic" fontSize="12">
                        L · 升力矢量 (25% MAC)
                      </text>
                      <text x="238" y="140" fill="#533c26" fontFamily="Georgia, serif" fontStyle="italic" fontSize="11.5">
                        α · 迎角
                      </text>
                    </svg>

                    <div className="codex-tabula-meta">
                      <span>弯度 <strong>{activeFoilInfo.camber}</strong></span>
                      <span>厚度 <strong>{activeFoilInfo.thick}</strong></span>
                      <span>零升迎角 <strong>{activeFoilInfo.zeroLift}</strong></span>
                      <a href="#tools/airfoil" className="codex-tabula-link">
                        生成 3D 肋片 <ArrowUpRight size={13} />
                      </a>
                    </div>
                  </div>
                ) : (
                  <Suspense fallback={<img className="flight-loading" src="/media/codex-wright-1903.webp" alt="莱特一号手稿" />}>
                    <AviationStory3D cover activeIndex={coverIndex} onSelectChapter={setCoverIndex} reduced={reduced} festival={activeFestival} />
                  </Suspense>
                )}
              </div>
              <div className="flight-caption">
                <button onClick={() => jumpToChapter(coverIndex)}>
                  {STORY_CHAPTERS[coverIndex].year} · {coverNames[coverIndex]} <ArrowUpRight size={14} />
                </button>
                <button onClick={() => setShowFoil(value => !value)}>
                  {showFoil ? '返回 3D 模型' : '查看翼型图'}
                </button>
              </div>
            </div>
          </div>

          {/* 5-Era Quick Jump Index Strip */}
          <m.div
            key={`era-${introKey}`}
            className="codex-era-index"
            initial={reduced ? false : { opacity: 0, y: 14 }}
            animate={heroRevealed ? { opacity: 1, y: 0 } : { opacity: 0, y: 14 }}
            transition={{ duration: 0.56, delay: heroRevealed ? 0.48 : 0, ease: EASE }}
          >
            {STORY_CHAPTERS.map((ch, idx) => (
              <button
                key={ch.id}
                type="button"
                className={'codex-era-card' + (idx === coverIndex ? ' is-current' : '')}
                aria-pressed={idx === coverIndex && !showFoil}
                onClick={() => {
                  setCoverIndex(idx);
                  setShowFoil(false);
                }}
              >
                <span className="codex-era-yr">{ch.year}</span>
                <strong>{coverNames[idx]}</strong>
                <CodexEraGlyph chapterId={ch.id} />
              </button>
            ))}
          </m.div>
          <CodexFestivalEditionNote festival={activeFestival} reduced={reduced} />
        </section>

        <CodexFolioDivider label="第二卷 · 航空演进" />

        {/* ==================== FOLIO II: STICKY 3D AVIATION STORYLINE ==================== */}
        <section id="storyline" className="codex-story-section" aria-label="1903 至 2026 人类飞行器与航空产业演进">
          <div className="codex-section-banner">
            <div>
              <span className="codex-banner-latin">1903 — 2026 · 航空演进手稿</span>
              <h2>五代飞行器的演进</h2>
            </div>
            <CodexFlightArcFlourish />
            <p>向下滚动翻阅五代飞行器手稿，右侧 3D 模型随年代实时演进，并可随时拖拽 360° 旋转或切换墨线透视。</p>
          </div>

          {/* Archival Real Manuscript Plates Exhibition Strip (1505 Da Vinci & 1903 Wright Sketchbook) */}
          <div className="codex-archive-strip" aria-label="航空手稿复绘">
            {ARCHIVAL_PLATES.map((plate, idx) => (
              <m.figure
                key={plate.id}
                className="codex-archive-plate"
                initial={reduced ? false : { opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.45, delay: reduced ? 0 : idx * 0.08, ease: EASE }}
              >
                <span className="codex-tape codex-tape-tl" aria-hidden="true" />
                <span className="codex-tape codex-tape-tr" aria-hidden="true" />
                <button
                  type="button"
                  className="codex-archive-frame"
                  onClick={() => setLightboxPlate(plate)}
                  aria-label={`放大查阅手稿：${plate.title}`}
                >
                  <img src={plate.src} alt={plate.alt} loading="lazy" decoding="async" />
                  <span className="codex-archive-zoom">
                    <Expand size={13} /> 放大阅览手稿
                  </span>
                </button>
                <figcaption className="codex-archive-meta">
                  <span className="codex-archive-code">{plate.code}</span>
                  <strong>{plate.title}</strong>
                  <p>{plate.caption}</p>
                </figcaption>
              </m.figure>
            ))}
          </div>

          <div className="codex-story-grid">
            {/* Left Scrolling Manuscript Chapters */}
            <div className="codex-chapters-col">
              <div className="codex-quill-track" aria-hidden="true">
                <div className="codex-quill-fill" style={{ height: `${progressPct}%` }} />
              </div>

              {STORY_CHAPTERS.map((ch, idx) => {
                const isActive = idx === activeChapter;
                return (
                  <article
                    key={ch.id}
                    ref={el => {
                      chapterRefs.current[idx] = el;
                    }}
                    data-chapter-index={idx}
                    className={'codex-chapter-card' + (isActive ? ' is-active' : ' is-dim')}
                    onClick={() => {
                      if (!isActive) setActiveChapter(idx);
                    }}
                  >
                    <span className="codex-chapter-dot" aria-hidden="true" />
                    {isActive && <CodexCardSeasonEmbed festival={activeFestival} variant="card" placement="tr" />}
                    <div className="codex-chapter-head">
                      <span className="codex-chapter-year">{ch.year}</span>
                      <span className="codex-chapter-folio">
                        {ch.roman} · {ch.tag}
                      </span>
                    </div>
                    <h3>{ch.title}</h3>
                    <p className="codex-chapter-sub">{ch.subtitle}</p>
                    <p className="codex-chapter-body">{ch.narrative}</p>
                    <ul className="codex-chapter-points">
                      {ch.highlights.map(item => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                    <div className="codex-chapter-actions">
                      <a href={ch.actionHref} className="codex-btn-ink codex-btn-sm">
                        {ch.actionLabel} <ArrowUpRight size={14} className="arrow-nudge" />
                      </a>
                      {ch.secondaryLabel && ch.secondaryHref && (
                        <a href={ch.secondaryHref} className="codex-btn-vellum codex-btn-sm">
                          {ch.secondaryLabel}
                        </a>
                      )}
                    </div>
                    <CodexEraGlyph chapterId={ch.id} />
                  </article>
                );
              })}
            </div>

            {/* Right Sticky Shared 3D Codex Stage */}
            <div className="codex-stage-col">
              <div className="codex-stage-sticky">
                <Suspense
                  fallback={
                    <div className="codex-stage codex-stage-skeleton">
                      <span>正在铺开 3D 飞行手稿画布…</span>
                    </div>
                  }
                >
                  <AviationStory3D
                    activeIndex={activeChapter}
                    onSelectChapter={jumpToChapter}
                    reduced={reduced}
                    festival={activeFestival}
                  />
                </Suspense>
              </div>
            </div>
          </div>
        </section>

        <CodexFolioDivider label="第三卷 · 航模工坊" />

        {/* ==================== FOLIO III: UNIFIED PARCHMENT WORKBENCH & ABOUT EPILOGUE ==================== */}
        <section id="work" className="codex-epilogue" aria-labelledby="epilogue-title">
          <div className="codex-workbench-plate">
            <CodexCardSeasonEmbed festival={activeFestival} variant="plate" placement="bl" />
            <div className="codex-workbench-intro">
              <CodexWaxSeal
                className="codex-workbench-seal"
                topText={activeFestivalSpec?.sealTop ?? '展翼航模社藏印'}
                bottomText={activeFestivalSpec?.sealBottom ?? '1903 — 2026'}
                centerChar={activeFestivalSpec?.sealChar ?? '展翼'}
              />
              <span className="codex-kicker">手稿的下一页，由你落笔</span>
              <h2 id="epilogue-title">
                下一架飞机，
                <br />
                从你的草图开始。
              </h2>
              <p>
                展翼航模社把前人留在纸上的气动规律，做成了触手可及的随身工具箱。算清翼载与重心、画出可切割的 3D 翼肋、再把整机送进三维风洞试流——所有设计都在浏览器本机完成。
              </p>
              <div className="codex-epilogue-cta">
                <a className="codex-btn-ink" href="#tools/parameters">
                  打开航模设计工具台 <ArrowUpRight size={16} className="arrow-nudge" />
                </a>
                <a className="codex-btn-vellum" href="#play/tunnel">
                  试试迷你风洞 <Wind size={15} />
                </a>
              </div>
            </div>

            <div className="codex-plates-grid">
              {WORKBENCH_PLATES.map((item, idx) => (
                <m.a
                  key={item.roman}
                  href={item.href}
                  className="codex-tool-plate"
                  initial={reduced ? false : { opacity: 0, y: 14 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ duration: 0.42, delay: reduced ? 0 : idx * 0.048, ease: EASE }}
                >
                  <div className="codex-tool-plate-top">
                    <span className="codex-plate-num">图版 {item.roman}</span>
                    <ArrowUpRight size={15} className="arrow-nudge" />
                  </div>
                  <strong>{item.name}</strong>
                  <small>{item.desc}</small>
                </m.a>
              ))}
            </div>
          </div>

          <div className="codex-extra-tools" aria-label="更多工程工具与相册">
            <span className="codex-extra-label">更多工具</span>
            <div className="codex-extra-links">
              <a href="#tools/weight">整机重量预算 ↗</a>
              <a href="#tools/curve">UIUC / XFOIL 极曲线对照 ↗</a>
              {extraTabs.map(([id, name]) => (
                <a key={id} href={'#tools/' + id}>
                  {name} ↗
                </a>
              ))}
              <a href="#gallery">作品与活动相册 ↗</a>
            </div>
          </div>

          <m.section
            id="about"
            className="codex-about-ledger"
            aria-labelledby="about-club-title"
            initial={reduced ? false : { opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.48, ease: EASE }}
          >
            <div>
              <span className="codex-about-latin">关于展翼航模社</span>
              <h2 id="about-club-title">把对飞行的好奇，落到尺寸、材料与风里。</h2>
              <p>{siteConfig.positioning}</p>
              <div style={{ marginTop: 16, display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                <a href="#gallery" className="codex-btn-vellum codex-btn-sm">
                  浏览作品与活动相册 <ArrowUpRight size={14} className="arrow-nudge" />
                </a>
                <a href="#tools/parameters" className="codex-btn-vellum codex-btn-sm">
                  打开设计工具台 <ArrowUpRight size={14} className="arrow-nudge" />
                </a>
              </div>
            </div>
            <div className="codex-about-details">
              <div>
                <strong>日常制作与试飞节奏</strong>
                <p style={{ display: 'grid', gap: 4 }}>
                  {siteConfig.workflowSteps.map(step => (
                    <span key={step}>{step}</span>
                  ))}
                </p>
              </div>
              <div>
                <strong>加入我们</strong>
                <p>{siteConfig.joinInstructions}</p>
              </div>
              <div>
                <strong>联系社团</strong>
                <p>
                  {siteConfig.contactEmail ? (
                    <a href={'mailto:' + siteConfig.contactEmail}>{siteConfig.contactEmail}</a>
                  ) : (
                    siteConfig.contactPlaceholder
                  )}
                </p>
              </div>
            </div>
          </m.section>
        </section>
      </main>

      <SiteFooter className="club-close codex-footer" />

      {activeFestival === 'winter-holiday' && !reduced && <CodexWinterSnowfall />}

      {/* Museum Archival Manuscript Lightbox */}
      <AnimatePresence>
        {lightboxPlate && (
          <m.div
            className="codex-lightbox"
            role="dialog"
            aria-modal="true"
            aria-label={lightboxPlate.title}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22, ease: EASE }}
            onClick={() => setLightboxPlate(null)}
          >
            <m.div
              className="codex-lightbox-sheet"
              initial={reduced ? false : { opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={reduced ? undefined : { opacity: 0, scale: 0.96, y: 6 }}
              transition={{ duration: 0.24, ease: EASE }}
              onClick={e => e.stopPropagation()}
            >
              <div className="codex-lightbox-head">
                <div>
                  <span>{lightboxPlate.code}</span>
                  <h3>{lightboxPlate.title}</h3>
                </div>
                <button
                  type="button"
                  className="codex-lightbox-close"
                  aria-label="关闭手稿放大预览"
                  onClick={() => setLightboxPlate(null)}
                >
                  <X size={18} />
                </button>
              </div>
              <div className="codex-lightbox-img-wrap">
                <img src={lightboxPlate.src} alt={lightboxPlate.alt} />
              </div>
              <p className="codex-lightbox-caption">{lightboxPlate.caption}</p>
            </m.div>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}
