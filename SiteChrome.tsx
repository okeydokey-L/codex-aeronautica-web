import { Plane } from 'lucide-react';
import { siteConfig } from './site-config';

export function ModuleNav({ section }: { section: 'tools' | 'play' | 'gallery' }) {
  const volumeTag =
    section === 'tools'
      ? '第四卷 · 工程工具台'
      : section === 'play'
        ? '第五卷 · 飞行乐园'
        : '第六卷 · 社团影像志';

  return (
    <header className="module-nav">
      <a className="module-brand" href="#home">
        <span className="module-emblem" aria-hidden="true">
          <Plane size={16} />
        </span>
        <span className="module-brand-name">{siteConfig.name}</span>
        <span className="module-context">{volumeTag}</span>
      </a>
      <nav aria-label="全站模块导航">
        <a href="#home">首页手稿</a>
        <a href="#tools/parameters" aria-current={section === 'tools' ? 'page' : undefined}>
          工程工具台
        </a>
        <a href="#play/flight" aria-current={section === 'play' ? 'page' : undefined}>
          飞行乐园
        </a>
        <a href="#gallery" aria-current={section === 'gallery' ? 'page' : undefined}>
          作品相册
        </a>
      </nav>
    </header>
  );
}

export function SiteFooter({ className = '', note }: { className?: string; note?: string }) {
  return (
    <footer className={className + ' site-footer'}>
      <div>
        <strong>{siteConfig.name}</strong>
        <span>1903—2026 飞行手稿 · {siteConfig.englishName}</span>
      </div>
      <nav aria-label="页脚导航">
        <a href="#home">首页手稿</a>
        <a href="#about">关于与加入</a>
        <a href="#tools/parameters">工程工具台</a>
        <a href="#play/flight">飞行乐园</a>
        <a href="#gallery">作品相册</a>
      </nav>
      {note && <p>{note}</p>}
      <small>
        © {siteConfig.copyrightYear} {siteConfig.name} · 保留所有权利 ·{' '}
        <a href="#admin/invoices" style={{ opacity: 0.75 }}>
          社团账房
        </a>
      </small>
    </footer>
  );
}
