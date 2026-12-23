import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ModuleNav, SiteFooter } from './SiteChrome';
import FilePicker from './FilePicker';
import './extras.css';

interface PublicGalleryItem {
  id: number;
  title: string;
  kind: string;
  shot_date: string;
  note: string;
  image_url: string;
  uploaded_by: string;
  created_at: string;
  is_seed?: boolean;
  deleted_at?: string;
  deleted_by?: string;
}

async function compressImageToBlob(file: File): Promise<{ blob: Blob; filename: string }> {
  if (file.size > 12_000_000 || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('请选择 12MB 以内的 JPG、PNG 或 WebP 图片。');
  }
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1440 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('浏览器无法处理图片。');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        out => (out ? resolve(out) : reject(new Error('图片压缩失败。'))),
        'image/jpeg',
        0.84
      );
    });
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'gallery-photo';
    return { blob, filename: `${baseName}.jpg` };
  } finally {
    bitmap.close();
  }
}

export default function GalleryPage() {
  const [items, setItems] = useState<PublicGalleryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [adminUser, setAdminUser] = useState<string | null>(null);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [trash, setTrash] = useState<PublicGalleryItem[]>([]);
  const [showUploader, setShowUploader] = useState(false);
  const [showTrash, setShowTrash] = useState(false);
  const [lastTrashed, setLastTrashed] = useState<PublicGalleryItem | null>(null);

  // In-page Admin Login Modal state (avoids detouring to #admin/invoices!)
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [loginUser, setLoginUser] = useState('');
  const [loginPass, setLoginPass] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);

  // Upload form state
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [kind, setKind] = useState<'作品' | '活动'>('作品');
  const [note, setNote] = useState('');
  const [status, setStatus] = useState('');
  const [filter, setFilter] = useState<'全部' | '作品' | '活动'>('全部');
  const [busy, setBusy] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const fetchGallery = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await fetch('/api/invoice/gallery', { cache: 'no-store' });
      if (!res.ok) throw new Error('暂时未能读取社团公共相册。');
      const data = (await res.json()) as { items?: PublicGalleryItem[] };
      setItems(Array.isArray(data.items) ? data.items : []);
    } catch (err) {
      setLoadError((err as Error).message || '加载失败');
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchTrash = useCallback(async () => {
    try {
      const res = await fetch('/api/invoice/gallery/trash', { credentials: 'include', cache: 'no-store' });
      if (!res.ok) return [];
      const data = (await res.json()) as { items?: PublicGalleryItem[] };
      const list = Array.isArray(data.items) ? data.items : [];
      setTrash(list);
      return list;
    } catch {
      return [];
    }
  }, []);

  useEffect(() => {
    void fetchGallery();
    fetch('/api/invoice/auth/me', { credentials: 'include' })
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (data?.authenticated && typeof data.username === 'string') {
          setAdminUser(data.username);
          setIsSuperAdmin(Boolean(data.is_super_admin));
          void fetchTrash();
        }
      })
      .catch(() => {});
  }, [fetchGallery, fetchTrash]);

  const filtered = items.filter(p => filter === '全部' || p.kind === filter);
  const selectedIndex = selectedId !== null ? filtered.findIndex(p => p.id === selectedId) : -1;
  const selected = selectedIndex >= 0 ? filtered[selectedIndex] : null;

  useEffect(() => {
    if (!selected && !showLoginModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showLoginModal) setShowLoginModal(false);
        else setSelectedId(null);
      } else if (selected && filtered.length > 1) {
        if (e.key === 'ArrowLeft') {
          const prevIdx = (selectedIndex - 1 + filtered.length) % filtered.length;
          setSelectedId(filtered[prevIdx].id);
        } else if (e.key === 'ArrowRight') {
          const nextIdx = (selectedIndex + 1) % filtered.length;
          setSelectedId(filtered[nextIdx].id);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected, selectedIndex, filtered, showLoginModal]);

  const handleInPageLogin = async (e: FormEvent) => {
    e.preventDefault();
    if (!loginUser.trim() || !loginPass) {
      setLoginError('请输入管理员账号与密码。');
      return;
    }
    setLoginBusy(true);
    setLoginError('');
    try {
      const res = await fetch('/api/invoice/auth/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: loginUser.trim(), password: loginPass }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        authenticated?: boolean;
        username?: string;
        is_super_admin?: boolean;
        detail?: string;
      };
      if (!res.ok || !data.authenticated || !data.username) {
        throw new Error(data.detail || '账号或密码不正确。');
      }
      setAdminUser(data.username);
      setIsSuperAdmin(Boolean(data.is_super_admin));
      setLoginPass('');
      setShowLoginModal(false);
      setShowUploader(true);
      const trashList = await fetchTrash();
      if (items.length === 0 && trashList.length > 0) {
        setShowTrash(true);
      }
      setStatus(`已以管理员 ${data.username} 登录，可直接在本页上传新照片或管理回收站。`);
    } catch (err) {
      setLoginError((err as Error).message || '登录失败，请稍后再试。');
    } finally {
      setLoginBusy(false);
    }
  };

  const handleAdminUpload = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setStatus('正在压缩并发布至全站公共相册……');
    try {
      const { blob, filename } = await compressImageToBlob(file);
      const fd = new FormData();
      fd.append('file', blob, filename);
      fd.append('title', title.trim() || file.name.replace(/\.[^.]+$/, '').slice(0, 80));
      fd.append('kind', kind);
      fd.append('shot_date', date);
      fd.append('note', note.trim());

      const res = await fetch('/api/invoice/gallery', {
        method: 'POST',
        credentials: 'include',
        body: fd,
      });
      const payload = (await res.json().catch(() => ({}))) as { item?: PublicGalleryItem; detail?: string };
      if (!res.ok || !payload.item) {
        throw new Error(payload.detail || '上传失败，请确认管理员登录状态。');
      }
      setItems(prev => [payload.item!, ...prev]);
      setTitle('');
      setNote('');
      setLastTrashed(null);
      setStatus(`已发布《${payload.item.title}》，全站访客立即可见。`);
    } catch (err) {
      setStatus((err as Error).message || '发布失败');
    } finally {
      setBusy(false);
    }
  };

  const handleAdminDelete = async (item: PublicGalleryItem) => {
    if (!window.confirm(`确定把《${item.title}》移入回收站吗？\n移入后访客将看不到这张照片，管理员可随时在回收站恢复。`)) {
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/invoice/gallery/${item.id}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      if (!res.ok) {
        const payload = (await res.json().catch(() => ({}))) as { detail?: string };
        throw new Error(payload.detail || '移除失败。');
      }
      setItems(prev => prev.filter(x => x.id !== item.id));
      if (selectedId === item.id) setSelectedId(null);
      setLastTrashed(item);
      setStatus(`已将《${item.title}》移入回收站。`);
      void fetchTrash();
    } catch (err) {
      setStatus((err as Error).message || '移除失败');
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async (item: PublicGalleryItem) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/invoice/gallery/${item.id}/restore`, {
        method: 'POST',
        credentials: 'include',
      });
      const payload = (await res.json().catch(() => ({}))) as { detail?: string };
      if (!res.ok) throw new Error(payload.detail || '恢复失败。');
      setLastTrashed(null);
      setStatus(`已恢复《${item.title}》，全站访客重新可见。`);
      await Promise.all([fetchGallery(), fetchTrash()]);
    } catch (err) {
      setStatus((err as Error).message || '恢复失败');
    } finally {
      setBusy(false);
    }
  };

  const handlePurge = async (item: PublicGalleryItem) => {
    if (!window.confirm(`彻底删除《${item.title}》？\n此操作不可恢复，图片文件也会从服务器删除。`)) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/invoice/gallery/${item.id}/purge`, {
        method: 'DELETE',
        credentials: 'include',
      });
      const payload = (await res.json().catch(() => ({}))) as { detail?: string };
      if (!res.ok) throw new Error(payload.detail || '彻底删除失败。');
      if (lastTrashed?.id === item.id) setLastTrashed(null);
      setStatus(`已彻底删除《${item.title}》。`);
      void fetchTrash();
    } catch (err) {
      setStatus((err as Error).message || '彻底删除失败');
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/invoice/auth/logout', { method: 'POST', credentials: 'include' });
    } catch {}
    setAdminUser(null);
    setIsSuperAdmin(false);
    setTrash([]);
    setShowUploader(false);
    setShowTrash(false);
    setLastTrashed(null);
    setStatus('');
  };

  return (
    <div className="tool-app">
      <ModuleNav section="gallery" />
      <main style={{ paddingBottom: 56 }}>
        <div className="workspace-top">
          <div>
            <span className="workspace-label">社团飞行影像志</span>
            <h1>作品与活动展墙。</h1>
          </div>
          <p>
            收录社团机型骨架、风洞试验与外场试飞记录。
            <br />
            点击任意装裱图版可展开大图与试飞手记。
          </p>
        </div>

        {/* Exhibition Filter & In-Page Admin Controls Bar */}
        <div className="album-toolbar">
          <div className="album-filter-tabs" role="group" aria-label="相册分类筛选">
            {(
              [
                ['全部', '全部档案'],
                ['作品', '机型与作品'],
                ['活动', '外场与活动'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                aria-pressed={filter === val}
                onClick={() => setFilter(val)}
              >
                {label}
              </button>
            ))}
            <span className="album-count">
              {loading ? '读取中…' : `共 ${filtered.length} 幅${filter !== '全部' ? `（总计 ${items.length} 幅）` : ''}`}
            </span>
          </div>

          <div className="album-toolbar-right">
            <button type="button" onClick={() => void fetchGallery()} disabled={loading} aria-label="刷新相册">
              <RefreshCw size={13} /> 刷新
            </button>

            {adminUser ? (
              <>
                <span className="album-admin-badge">管理员 {adminUser}</span>
                <button
                  type="button"
                  className={showUploader ? 'album-btn-ink' : 'album-btn-ochre'}
                  onClick={() => setShowUploader(v => !v)}
                >
                  <Plus size={14} /> {showUploader ? '收起上传台' : '发布新照片'}
                </button>
                <button
                  type="button"
                  className={showTrash ? 'album-btn-ink' : ''}
                  onClick={() => setShowTrash(v => !v)}
                >
                  <Trash2 size={13} /> 回收站（{trash.length}）
                </button>
                <a className="album-ext-link" href="#admin/invoices">
                  社团账房 <ArrowUpRight size={13} />
                </a>
                <button type="button" onClick={() => void handleLogout()}>
                  <LogOut size={13} /> 退出
                </button>
              </>
            ) : (
              <button
                type="button"
                className="album-btn-ochre"
                onClick={() => {
                  setLoginError('');
                  setShowLoginModal(true);
                }}
              >
                <Lock size={13} /> 社团管理员传图
              </button>
            )}
          </div>
        </div>

        {/* Status / Undo Toast Banner */}
        {status && (
          <div className="album-status-banner" role="status">
            <span>{status}</span>
            <div style={{ display: 'inline-flex', gap: 8 }}>
              {lastTrashed && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleRestore(lastTrashed)}
                  style={{ minHeight: 30, padding: '4px 10px', fontSize: 12 }}
                >
                  <RotateCcw size={13} /> 撤销移入回收站
                </button>
              )}
              <button
                type="button"
                onClick={() => setStatus('')}
                aria-label="关闭提示"
                style={{ minHeight: 30, padding: '4px 8px', fontSize: 12 }}
              >
                <X size={13} />
              </button>
            </div>
          </div>
        )}

        {/* Collapsible In-Page Admin Upload Drawer */}
        {adminUser && showUploader && (
          <section className="album-drawer" aria-label="管理员上传新照片">
            <div className="panel-title">
              <h3>
                <Upload size={15} style={{ verticalAlign: '-2px', marginRight: 6 }} />
                上传新影像至全站公共相册
              </h3>
              <span>自动压缩优化 · 发布后全站访客可见</span>
            </div>
            <div className="input-grid">
              <label className="tool-field">
                图版标题
                <input
                  maxLength={80}
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                  placeholder="例如：KT-KFm2 练习机外场首飞合照"
                />
              </label>
              <label className="tool-field">
                档案分类
                <select value={kind} onChange={e => setKind(e.target.value === '活动' ? '活动' : '作品')}>
                  <option value="作品">作品（机型 / 制作 / 实验）</option>
                  <option value="活动">活动（试飞 / 招新 / 日常）</option>
                </select>
              </label>
              <label className="tool-field">
                拍摄日期
                <input type="date" value={date} onChange={e => setDate(e.target.value)} />
              </label>
              <label className="tool-field">
                试飞手记 / 机型参数（可选）
                <input
                  value={note}
                  maxLength={1000}
                  onChange={e => setNote(e.target.value)}
                  placeholder="例如：翼展 1497mm，3S 1800mAh，微风配平顺畅…"
                />
              </label>
            </div>
            <label className="tool-field extra-section">
              选择照片文件（支持 JPG / PNG / WebP，单张 12MB 以内）
              <FilePicker
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={busy}
                onChange={async e => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  await handleAdminUpload(f);
                }}
              />
            </label>
          </section>
        )}

        {/* Collapsible Recycle Bin Drawer */}
        {adminUser && showTrash && (
          <section className="album-drawer" aria-label="相册回收站">
            <div className="panel-title">
              <h3>
                <Trash2 size={15} style={{ verticalAlign: '-2px', marginRight: 6 }} />
                相册回收站（{trash.length}）
              </h3>
              <span>移入回收站的照片对访客隐藏，可随时一键恢复</span>
            </div>
            {trash.length === 0 ? (
              <p className="tool-note" style={{ marginTop: 0 }}>
                回收站目前是空的。
              </p>
            ) : (
              <div style={{ display: 'grid', gap: 10 }}>
                {trash.map(t => (
                  <div
                    key={t.id}
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      gap: 12,
                      padding: '10px 12px',
                      border: '1px solid #c9b694',
                      background: '#faf3e2',
                    }}
                  >
                    <img
                      src={t.image_url}
                      alt={t.title}
                      style={{ width: 72, height: 50, objectFit: 'cover', border: '1px solid #b5a180' }}
                    />
                    <div style={{ flex: 1, minWidth: 180, fontSize: 13, color: '#533c26' }}>
                      <strong style={{ color: '#2b1d11', display: 'block' }}>{t.title}</strong>
                      <span style={{ fontSize: 12, color: '#755b3e' }}>
                        {t.kind} · 由 {t.deleted_by || '管理员'} 于 {t.deleted_at} 移入回收站
                      </span>
                    </div>
                    <div style={{ display: 'inline-flex', gap: 8 }}>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRestore(t)}
                        style={{ minHeight: 34, padding: '5px 12px', fontSize: 12.5 }}
                      >
                        <RotateCcw size={13} /> 恢复上墙
                      </button>
                      {isSuperAdmin && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handlePurge(t)}
                          style={{ minHeight: 34, padding: '5px 12px', fontSize: 12.5, color: '#8f2e24' }}
                        >
                          彻底删除
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {loadError && (
          <div className="tool-card" style={{ marginBottom: 20 }}>
            <p className="tool-error" role="alert">
              {loadError}
            </p>
          </div>
        )}

        {/* Main Archival Exhibition Wall */}
        {loading && items.length === 0 ? (
          <div className="album-empty-folio">
            <p style={{ color: '#6c553b' }}>正在展开社团影像档案……</p>
          </div>
        ) : filtered.length === 0 ? (
          <section className="album-empty-folio" aria-label="相册空状态指引">
            <div className="album-empty-head">
              <span>第六卷 · 社团影像征集与策展</span>
              <h2>
                {items.length === 0
                  ? '外场试飞与工坊实拍影像整理上墙中。'
                  : `当前还没有「${filter}」分类下的公开影像。`}
              </h2>
              <p>
                {adminUser && trash.length > 0
                  ? `当前公开展墙为空，回收站中存有 ${trash.length} 幅归档图版可随时恢复上墙，也可以直接上传社团实拍的新照片。`
                  : '这里用于留存展翼航模社成员亲手切割的 KT 板整机、轻木激光翼肋骨架与周末外场首飞瞬间。社团管理员可点击右上角直接在本页登录传图。'}
              </p>
            </div>

            <div className="album-empty-themes">
              <div>
                <strong>Ⅰ · 工坊骨架与装调</strong>
                <small>记录 5mm KT 板折弯、碳管主梁粘接、舵机拉杆与电装走线细节。</small>
              </div>
              <div>
                <strong>Ⅱ · 外场配平与首飞</strong>
                <small>记录手掷滑翔测试、起飞离地瞬间与不同风况下的飞行姿态。</small>
              </div>
              <div>
                <strong>Ⅲ · 社团招新与交流</strong>
                <small>记录百团招新展位、气动研讨课堂与外场集体试飞合影。</small>
              </div>
            </div>

            <div className="album-empty-actions">
              {adminUser ? (
                <>
                  <button
                    type="button"
                    className="album-btn-ink"
                    onClick={() => setShowUploader(true)}
                  >
                    <Upload size={14} /> 立即上传第一张照片
                  </button>
                  {trash.length > 0 && (
                    <button
                      type="button"
                      className="album-btn-ochre"
                      onClick={() => setShowTrash(true)}
                    >
                      <RotateCcw size={14} /> 查看回收站中的 {trash.length} 幅归档影像
                    </button>
                  )}
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="album-btn-ink"
                    onClick={() => {
                      setLoginError('');
                      setShowLoginModal(true);
                    }}
                  >
                    <Lock size={14} /> 管理员本页登录传图
                  </button>
                  <a className="tool-link-btn" href="#play/tunnel">
                    体验 3D 迷你风洞 <ArrowUpRight size={14} />
                  </a>
                  <a className="tool-link-btn" href="#tools/parameters">
                    打开航模设计工具台 <ArrowUpRight size={14} />
                  </a>
                </>
              )}
            </div>
          </section>
        ) : (
          <div className="album-wall">
            {filtered.map((p, idx) => {
              const isLead = filter === '全部' && filtered.length >= 2 && idx === 0;
              const plateNo = String(idx + 1).padStart(2, '0');
              return (
                <article
                  className={'album-plate' + (isLead ? ' is-lead' : '')}
                  key={p.id}
                >
                  <button
                    type="button"
                    className="album-photo-btn"
                    onClick={() => setSelectedId(p.id)}
                    aria-label={'放大阅览图版：' + p.title}
                  >
                    <img src={p.image_url} alt={p.title} loading={idx < 3 ? 'eager' : 'lazy'} />
                  </button>

                  <div className="album-caption">
                    <div className="album-meta-top">
                      <span className={'album-stamp' + (p.kind === '活动' ? ' is-event' : '')}>
                        {p.kind === '活动' ? '外场活动' : '作品档案'}
                      </span>
                      <span>
                        图版 {plateNo} · {p.shot_date || '归档收录'}
                      </span>
                    </div>

                    <h3>{p.title}</h3>
                    {p.note && <p className="album-note">{p.note}</p>}

                    <div className="album-foot">
                      <span>
                        {p.uploaded_by && p.uploaded_by !== 'system'
                          ? `记录人 ${p.uploaded_by}`
                          : '社团典藏档案'}
                      </span>
                      {adminUser ? (
                        <button
                          type="button"
                          className="album-trash-link"
                          disabled={busy}
                          onClick={() => void handleAdminDelete(p)}
                          aria-label={'将 ' + p.title + ' 移入回收站'}
                        >
                          <Trash2 size={12} /> 移入回收站
                        </button>
                      ) : (
                        <span style={{ color: '#8a531e', cursor: 'pointer' }} onClick={() => setSelectedId(p.id)}>
                          点击放大 ↗
                        </span>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* In-Page Admin Login Modal (Zero Detour to Invoice System) */}
        {showLoginModal && (
          <div
            className="album-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="album-login-title"
            onClick={() => setShowLoginModal(false)}
          >
            <div className="album-login-sheet" onClick={e => e.stopPropagation()}>
              <div className="album-login-head">
                <div>
                  <h2 id="album-login-title">社团管理员登录</h2>
                  <p>登录后直接在本页发布社团相册或恢复回收站照片，无需跳转至账房页面。</p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowLoginModal(false)}
                  aria-label="关闭登录窗口"
                  style={{ minHeight: 32, padding: '4px 8px' }}
                >
                  <X size={16} />
                </button>
              </div>

              <form onSubmit={e => void handleInPageLogin(e)} style={{ display: 'grid', gap: 14 }}>
                <label className="tool-field">
                  管理员账号
                  <input
                    autoFocus
                    autoComplete="username"
                    value={loginUser}
                    onChange={e => setLoginUser(e.target.value)}
                    placeholder="请输入社团管理员账号"
                  />
                </label>
                <label className="tool-field">
                  登录密码
                  <input
                    type="password"
                    autoComplete="current-password"
                    value={loginPass}
                    onChange={e => setLoginPass(e.target.value)}
                    placeholder="请输入密码"
                  />
                </label>

                {loginError && (
                  <p className="tool-error" role="alert" style={{ padding: '4px 0 0' }}>
                    {loginError}
                  </p>
                )}

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
                  <button type="button" onClick={() => setShowLoginModal(false)} disabled={loginBusy}>
                    取消
                  </button>
                  <button type="submit" className="album-btn-ink" disabled={loginBusy}>
                    <Lock size={14} /> {loginBusy ? '正在验证…' : '登录并开启传图'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Archival Lightbox Viewer with Prev/Next Keyboard & Button Navigation */}
        {selected && (
          <div
            className="album-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label={selected.title}
            onClick={() => setSelectedId(null)}
          >
            <div className="album-lightbox-sheet" onClick={e => e.stopPropagation()}>
              <div className="album-lightbox-top">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                  <span className={'album-stamp' + (selected.kind === '活动' ? ' is-event' : '')}>
                    {selected.kind === '活动' ? '外场活动' : '作品档案'}
                  </span>
                  <h3 style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {selected.title}
                  </h3>
                </div>
                <div style={{ display: 'inline-flex', gap: 6, flexShrink: 0 }}>
                  {filtered.length > 1 && (
                    <>
                      <button
                        type="button"
                        aria-label="上一幅"
                        onClick={() =>
                          setSelectedId(filtered[(selectedIndex - 1 + filtered.length) % filtered.length].id)
                        }
                        style={{ minHeight: 32, padding: '4px 9px' }}
                      >
                        <ArrowLeft size={15} />
                      </button>
                      <button
                        type="button"
                        aria-label="下一幅"
                        onClick={() =>
                          setSelectedId(filtered[(selectedIndex + 1) % filtered.length].id)
                        }
                        style={{ minHeight: 32, padding: '4px 9px' }}
                      >
                        <ArrowRight size={15} />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    autoFocus
                    onClick={() => setSelectedId(null)}
                    aria-label="关闭大图预览"
                    style={{ minHeight: 32, padding: '4px 10px' }}
                  >
                    <X size={15} /> 关闭
                  </button>
                </div>
              </div>

              <div className="album-lightbox-stage">
                <img src={selected.image_url} alt={selected.title} />
              </div>

              <div className="album-lightbox-foot">
                <div style={{ maxWidth: 720, lineHeight: 1.7 }}>
                  <strong style={{ color: '#2b1d11' }}>{selected.shot_date || '社团档案'}</strong>
                  {selected.note ? ` — ${selected.note}` : ' — 展翼航模社影像档案'}
                </div>
                <span style={{ fontSize: 12, color: '#755b3e' }}>
                  {selectedIndex + 1} / {filtered.length}
                </span>
              </div>
            </div>
          </div>
        )}
      </main>
      <SiteFooter className="tool-footer" />
    </div>
  );
}
