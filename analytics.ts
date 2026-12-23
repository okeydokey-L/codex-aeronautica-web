type PageView = (props: Record<string, unknown>) => Record<string, unknown>;

declare global {
  interface Window {
    umami?: { track?: (transform: PageView) => unknown };
  }
}

const scriptId = 'zhanyi-umami';
const duplicateWindowMs = 1000;
let lastView: { url: string; time: number } | undefined;

export function normalizeHashRoute(hash: string): string {
  const path = hash.replace(/^#?\/*/, '');
  return path ? '/' + path : '/home';
}

export function trackPageView(): void {
  const umami = window.umami;
  if (typeof umami?.track !== 'function') return;

  const url = normalizeHashRoute(window.location.hash);
  const title = document.title;
  const time = performance.now();
  if (lastView?.url === url && time - lastView.time < duplicateWindowMs) return;

  try {
    const result = umami.track(props => ({ ...props, url, title }));
    lastView = { url, time };
    void Promise.resolve(result).catch(() => {});
  } catch {
    // Statistics must not interrupt navigation.
  }
}

export function initAnalytics(): void {
  const websiteId = import.meta.env.VITE_UMAMI_WEBSITE_ID?.trim();
  const scriptUrl = import.meta.env.VITE_UMAMI_SCRIPT_URL?.trim();
  if (!websiteId || !scriptUrl || document.getElementById(scriptId)) return;

  const script = document.createElement('script');
  script.id = scriptId;
  script.defer = true;
  script.src = scriptUrl;
  script.dataset.websiteId = websiteId;
  script.dataset.autoTrack = 'false';
  script.addEventListener('load', () => {
    if (typeof window.umami?.track !== 'function') return;
    window.addEventListener('hashchange', trackPageView);
    trackPageView();
  }, { once: true });
  document.head.append(script);
}
