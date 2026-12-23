import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DragEvent, FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Globe,
  History,
  LayoutDashboard,
  Lock,
  LogOut,
  Plane,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Upload,
  Users,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import './invoice-admin.css';

interface InvoiceRecord {
  id: number;
  invoice_no: string | null;
  invoice_code: string;
  invoice_type: string;
  issue_date: string;
  seller_name: string;
  seller_tax_id: string;
  buyer_name: string;
  buyer_tax_id: string;
  item_summary: string;
  amount_excl_tax: number;
  tax_amount: number;
  total_amount: number;
  amount_chinese: string;
  amount_verified: boolean;
  category: string;
  reimburser: string;
  project_tag: string;
  status: string;
  parse_status: 'parsed' | 'partial' | 'manual_required';
  parse_note: string;
  notes: string;
  goods_name: string;
  procurement_category: string;
  quantity: number;
  unit: string;
  funding_source: string;
  is_imported: string;
  is_sme: string;
  user_unit: string;
  storage_location: string;
  spec: string;
  model_no: string;
  manufacturer: string;
  brand: string;
  tech_params: string;
  original_filename: string;
  file_size: number;
  created_at: string;
  updated_at: string;
}

interface ReportDefaults {
  funding_source: string;
  is_imported: string;
  is_sme: string;
  default_user: string;
  user_unit: string;
  storage_location: string;
}

interface SummaryData {
  total_count: number;
  total_amount: number;
  amount_excl_tax: number;
  tax_amount: number;
  verified_count: number;
  pending_count: number;
  reimbursed_count: number;
  top_category: string;
  top_category_amount: number;
}

interface UploadItemResult {
  filename: string;
  outcome: 'created' | 'manual_required' | 'duplicate' | 'error';
  message: string;
  invoice?: InvoiceRecord;
}

interface UploadBatchReport {
  results: UploadItemResult[];
  counts: {
    created: number;
    manual_required: number;
    duplicate: number;
    error: number;
  };
}

interface DailyTrafficPoint {
  date: string;
  pv: number;
  uv: number;
}

interface TopPageStat {
  path: string;
  pv: number;
  uv: number;
}

interface AuditLogItem {
  id: number;
  operator: string;
  action: string;
  invoice_id: number | null;
  invoice_no: string;
  goods_name: string;
  detail: string;
  client_ip: string;
  created_at: string;
}

interface AuditOperatorStat {
  operator: string;
  count: number;
  last_at: string;
}

interface AuditLogResponse {
  items: AuditLogItem[];
  total_logs: number;
  by_operator: AuditOperatorStat[];
}

interface DailyIpPoint {
  date: string;
  total: number;
  human: number;
  bot: number;
}

interface HourlyIpPoint {
  hour: string;
  label: string;
  ips: number;
  hits: number;
}

interface TopIpStat {
  ip: string;
  hits: number;
  page_hits: number;
  days_active: number;
  last_seen: string;
  is_bot: boolean;
  client_tag: string;
  top_path: string;
}

interface RecentIpItem {
  ip: string;
  hits: number;
  last_seen: string;
  is_bot: boolean;
  client_tag: string;
  last_path: string;
  status: number;
}

interface IpAnalyticsData {
  available: boolean;
  today_unique_ips: number;
  today_human_ips: number;
  last_7d_unique_ips: number;
  last_14d_unique_ips: number;
  last_14d_human_ips: number;
  human_requests_14d: number;
  bot_requests_14d: number;
  daily_14d: DailyIpPoint[];
  hourly_24h: HourlyIpPoint[];
  top_ips: TopIpStat[];
  recent_ips: RecentIpItem[];
  updated_at: string;
}

interface AdminOverviewData {
  username: string;
  traffic: {
    available: boolean;
    total_pageviews: number;
    total_visitors: number;
    total_visits: number;
    today_pageviews: number;
    today_visitors: number;
    last_7d_pageviews: number;
    last_7d_visitors: number;
    last_30d_pageviews: number;
    last_30d_visitors: number;
    daily_14d: DailyTrafficPoint[];
    top_pages: TopPageStat[];
    first_seen: string;
    last_seen: string;
    updated_at: string;
  };
  ip_analytics?: IpAnalyticsData;
  invoices: {
    total_count: number;
    total_amount: number;
    pending_count: number;
    verified_count: number;
    reimbursed_count: number;
  };
  audit?: AuditLogResponse;
}

const AUDIT_ACTIONS = ['上传发票', '修改发票', '变更状态', '删除发票', '导出报表', '更新公共项', '登录后台'];

const ROUTE_LABELS: Record<string, string> = {
  '/': '展翼首页',
  '/home': '展翼首页',
  '/about': '关于展翼',
  '/work': '航模工坊入口',
  '/tools': '工程工具台',
  '/tools/parameters': '机翼参数计算',
  '/tools/weight': '整机重量预算',
  '/tools/curve': 'CSV 试验曲线',
  '/tools/airfoil': '翼型与 3D 肋片',
  '/play': '飞行乐园',
  '/play/flight': '飞行乐园主页',
  '/play/tunnel': '3D 迷你风洞',
  '/play/showroom': '3D 航模展示台',
};

function labelRoutePath(path: string): string {
  return ROUTE_LABELS[path] || path;
}

const DEFAULT_CATEGORIES = [
  '动力电装',
  '机翼板材耗材',
  '碳杆五金',
  '3D打印耗材',
  '加工快递',
  '活动差旅',
  '其他',
];

const DEFAULT_STATUSES = ['待核对', '已核对', '已报销'];

const EMPTY_DEFAULTS: ReportDefaults = {
  funding_source: '',
  is_imported: '',
  is_sme: '',
  default_user: '',
  user_unit: '',
  storage_location: '',
};

function formatMoney(v: number): string {
  return `¥${Number(v || 0).toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatQty(v: number): string {
  const n = Number(v || 0);
  if (!Number.isFinite(n) || n <= 0) return '';
  return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(4)));
}

export default function InvoiceAdmin() {
  const [authState, setAuthState] = useState<'checking' | 'unauthenticated' | 'authenticated'>('checking');
  const [adminUser, setAdminUser] = useState('');
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [activeView, setActiveView] = useState<'overview' | 'audit' | 'invoices'>('invoices');
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [overviewError, setOverviewError] = useState('');
  const [auditLogs, setAuditLogs] = useState<AuditLogResponse>({ items: [], total_logs: 0, by_operator: [] });
  const [auditOperator, setAuditOperator] = useState('');
  const [auditAction, setAuditAction] = useState('');
  const [loadingAudit, setLoadingAudit] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState('');

  const [items, setItems] = useState<InvoiceRecord[]>([]);
  const [summary, setSummary] = useState<SummaryData>({
    total_count: 0,
    total_amount: 0,
    amount_excl_tax: 0,
    tax_amount: 0,
    verified_count: 0,
    pending_count: 0,
    reimbursed_count: 0,
    top_category: '',
    top_category_amount: 0,
  });
  const [months, setMonths] = useState<string[]>([]);
  const [categories, setCategories] = useState<string[]>(DEFAULT_CATEGORIES);
  const [statuses, setStatuses] = useState<string[]>(DEFAULT_STATUSES);
  const [loadingList, setLoadingList] = useState(false);
  const [listError, setListError] = useState('');

  // Report default fields panel (all optional; blank exports blank cell)
  const [showDefaults, setShowDefaults] = useState(false);
  const [reportDefaults, setReportDefaults] = useState<ReportDefaults>(EMPTY_DEFAULTS);
  const [savingDefaults, setSavingDefaults] = useState(false);
  const [defaultsFeedback, setDefaultsFeedback] = useState('');

  // Filters
  const [q, setQ] = useState('');
  const [month, setMonth] = useState('');
  const [category, setCategory] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Upload state
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadReport, setUploadReport] = useState<UploadBatchReport | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Review drawer state
  const [selected, setSelected] = useState<InvoiceRecord | null>(null);
  const [draft, setDraft] = useState<InvoiceRecord | null>(null);
  const [previewZoom, setPreviewZoom] = useState(100);
  const [saving, setSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  // IP Analytics view toggles (super-admin overview)
  const [ipChartMode, setIpChartMode] = useState<'14d' | '24h'>('14d');
  const [ipKindFilter, setIpKindFilter] = useState<'all' | 'human' | 'bot'>('all');

  const queryString = useMemo(() => {
    const p = new URLSearchParams();
    if (q.trim()) p.set('q', q.trim());
    if (month) p.set('month', month);
    if (category) p.set('category', category);
    if (statusFilter) p.set('status', statusFilter);
    return p.toString();
  }, [q, month, category, statusFilter]);

  const checkSession = useCallback(async () => {
    setAuthState('checking');
    try {
      const res = await fetch('/api/invoice/auth/me', { credentials: 'include' });
      if (res.ok) {
        const data = await res.json();
        const superFlag = Boolean(data.is_super_admin);
        setAdminUser(data.username || '');
        setIsSuperAdmin(superFlag);
        setActiveView(superFlag ? 'overview' : 'invoices');
        if (Array.isArray(data.categories)) setCategories(data.categories);
        if (Array.isArray(data.statuses)) setStatuses(data.statuses);
        setAuthState('authenticated');
      } else {
        setIsSuperAdmin(false);
        setAuthState('unauthenticated');
      }
    } catch {
      setIsSuperAdmin(false);
      setAuthState('unauthenticated');
      setLoginError('暂时无法连接发票后端服务，请确认服务已启动。');
    }
  }, []);

  useEffect(() => {
    checkSession();
  }, [checkSession]);

  const fetchOverview = useCallback(async () => {
    if (!isSuperAdmin) return;
    setLoadingOverview(true);
    setOverviewError('');
    try {
      const res = await fetch('/api/invoice/admin/overview', { credentials: 'include' });
      if (res.status === 401) {
        setAuthState('unauthenticated');
        return;
      }
      if (res.status === 403) {
        setIsSuperAdmin(false);
        setActiveView('invoices');
        return;
      }
      if (!res.ok) {
        throw new Error(`加载总控概览失败 (${res.status})`);
      }
      const data = (await res.json()) as AdminOverviewData;
      setOverview(data);
    } catch (err) {
      setOverviewError(err instanceof Error ? err.message : '加载访问统计失败');
    } finally {
      setLoadingOverview(false);
    }
  }, [isSuperAdmin]);

  const fetchAuditLogs = useCallback(async () => {
    if (!isSuperAdmin) return;
    setLoadingAudit(true);
    try {
      const p = new URLSearchParams();
      if (auditOperator) p.set('operator', auditOperator);
      if (auditAction) p.set('action', auditAction);
      p.set('limit', '150');
      const res = await fetch(`/api/invoice/admin/audit-logs?${p.toString()}`, { credentials: 'include' });
      if (res.status === 401) {
        setAuthState('unauthenticated');
        return;
      }
      if (res.status === 403) {
        setIsSuperAdmin(false);
        setActiveView('invoices');
        return;
      }
      if (res.ok) {
        setAuditLogs((await res.json()) as AuditLogResponse);
      }
    } finally {
      setLoadingAudit(false);
    }
  }, [isSuperAdmin, auditOperator, auditAction]);

  useEffect(() => {
    if (authState === 'authenticated' && isSuperAdmin && activeView === 'overview') {
      fetchOverview();
    }
  }, [authState, isSuperAdmin, activeView, fetchOverview]);

  useEffect(() => {
    if (authState === 'authenticated' && isSuperAdmin && activeView === 'audit') {
      fetchAuditLogs();
    }
  }, [authState, isSuperAdmin, activeView, fetchAuditLogs]);

  const fetchList = useCallback(async () => {
    setLoadingList(true);
    setListError('');
    try {
      const url = queryString ? `/api/invoice/list?${queryString}` : '/api/invoice/list';
      const res = await fetch(url, { credentials: 'include' });
      if (res.status === 401) {
        setAuthState('unauthenticated');
        return;
      }
      if (!res.ok) {
        throw new Error(`加载失败 (${res.status})`);
      }
      const data = await res.json();
      setItems(data.items || []);
      if (data.summary) setSummary(data.summary);
      if (Array.isArray(data.months)) setMonths(data.months);
      if (Array.isArray(data.categories)) setCategories(data.categories);
      if (Array.isArray(data.statuses)) setStatuses(data.statuses);
      if (data.report_defaults) setReportDefaults({ ...EMPTY_DEFAULTS, ...data.report_defaults });
    } catch (err) {
      setListError(err instanceof Error ? err.message : '加载台账失败');
    } finally {
      setLoadingList(false);
    }
  }, [queryString]);

  useEffect(() => {
    if (authState === 'authenticated') {
      const t = window.setTimeout(() => {
        fetchList();
      }, 120);
      return () => window.clearTimeout(t);
    }
  }, [authState, fetchList]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && selected) {
        setSelected(null);
        setDraft(null);
        setSaveFeedback(null);
        setConfirmDeleteId(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected]);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setLoginBusy(true);
    setLoginError('');
    try {
      const res = await fetch('/api/invoice/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setLoginError(data.detail || '登录失败，请检查管理员账号与密码。');
        return;
      }
      const superFlag = Boolean(data.is_super_admin);
      setAdminUser(data.username || username.trim());
      setIsSuperAdmin(superFlag);
      setActiveView(superFlag ? 'overview' : 'invoices');
      setPassword('');
      setAuthState('authenticated');
    } catch {
      setLoginError('无法连接社团账房服务，请稍后重试。');
    } finally {
      setLoginBusy(false);
    }
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/invoice/auth/logout', { method: 'POST', credentials: 'include' });
    } catch {}
    setSelected(null);
    setDraft(null);
    setUploadReport(null);
    setOverview(null);
    setIsSuperAdmin(false);
    setActiveView('invoices');
    setAuthState('unauthenticated');
  };

  const handleSaveDefaults = async () => {
    setSavingDefaults(true);
    setDefaultsFeedback('');
    try {
      const res = await fetch('/api/invoice/report-defaults', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(reportDefaults),
      });
      if (res.ok) {
        const saved = await res.json();
        setReportDefaults({ ...EMPTY_DEFAULTS, ...saved });
        setDefaultsFeedback('公共默认项已保存，导出 Excel 时将自动应用到留空字段。');
      }
    } finally {
      setSavingDefaults(false);
    }
  };

  const handleUploadFiles = async (fileList: FileList | File[]) => {
    const pdfs = Array.from(fileList).filter(
      f => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
    );
    if (pdfs.length === 0) {
      setUploadReport({
        results: [{ filename: '未选择有效文件', outcome: 'error', message: '请上传 .pdf 格式的电子发票文件。' }],
        counts: { created: 0, manual_required: 0, duplicate: 0, error: 1 },
      });
      return;
    }

    setUploading(true);
    setUploadReport(null);
    try {
      const fd = new FormData();
      for (const f of pdfs.slice(0, 30)) {
        fd.append('files', f);
      }
      const res = await fetch('/api/invoice/upload', {
        method: 'POST',
        credentials: 'include',
        body: fd,
      });
      if (res.status === 401) {
        setAuthState('unauthenticated');
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setUploadReport({
          results: [{ filename: '批量上传', outcome: 'error', message: data.detail || '上传失败' }],
          counts: { created: 0, manual_required: 0, duplicate: 0, error: 1 },
        });
        return;
      }
      setUploadReport(data as UploadBatchReport);
      await fetchList();
    } catch {
      setUploadReport({
        results: [{ filename: '批量上传', outcome: 'error', message: '网络异常，上传中断。' }],
        counts: { created: 0, manual_required: 0, duplicate: 0, error: 1 },
      });
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files?.length) {
      handleUploadFiles(e.dataTransfer.files);
    }
  };

  const openDrawer = (rec: InvoiceRecord) => {
    setSelected(rec);
    setDraft({ ...rec });
    setPreviewZoom(100);
    setSaveFeedback(null);
    setConfirmDeleteId(null);
  };

  const saveDraft = async (overrideStatus?: string) => {
    if (!draft) return;
    setSaving(true);
    setSaveFeedback(null);
    try {
      const payload = {
        invoice_no: draft.invoice_no ?? '',
        invoice_type: draft.invoice_type,
        issue_date: draft.issue_date,
        seller_name: draft.seller_name,
        buyer_name: draft.buyer_name,
        item_summary: draft.item_summary,
        amount_excl_tax: Number(draft.amount_excl_tax) || 0,
        tax_amount: Number(draft.tax_amount) || 0,
        total_amount: Number(draft.total_amount) || 0,
        category: draft.category,
        reimburser: draft.reimburser,
        project_tag: draft.project_tag,
        status: overrideStatus ?? draft.status,
        notes: draft.notes,
        goods_name: draft.goods_name,
        procurement_category: draft.procurement_category,
        quantity: Number(draft.quantity) || 1,
        unit: draft.unit,
        funding_source: draft.funding_source,
        is_imported: draft.is_imported,
        is_sme: draft.is_sme,
        user_unit: draft.user_unit,
        storage_location: draft.storage_location,
        spec: draft.spec,
        model_no: draft.model_no,
        manufacturer: draft.manufacturer,
        brand: draft.brand,
        tech_params: draft.tech_params,
      };
      const res = await fetch(`/api/invoice/${draft.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSaveFeedback({ kind: 'err', text: data.detail || '保存失败' });
        return;
      }
      setSelected(data);
      setDraft(data);
      setSaveFeedback({ kind: 'ok', text: overrideStatus ? `已更新为「${overrideStatus}」并保存` : '台账修改已保存' });
      await fetchList();
    } catch {
      setSaveFeedback({ kind: 'err', text: '网络异常，未能保存修改。' });
    } finally {
      setSaving(false);
    }
  };

  const quickChangeStatus = async (rec: InvoiceRecord, nextStatus: string) => {
    try {
      const res = await fetch(`/api/invoice/${rec.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res.ok) {
        const updated = await res.json();
        setItems(prev => prev.map(it => (it.id === rec.id ? updated : it)));
        if (selected?.id === rec.id) {
          setSelected(updated);
          setDraft(updated);
        }
        fetchList();
      }
    } catch {}
  };

  const deleteInvoice = async (id: number) => {
    try {
      const res = await fetch(`/api/invoice/${id}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      if (res.ok) {
        if (selected?.id === id) {
          setSelected(null);
          setDraft(null);
        }
        setConfirmDeleteId(null);
        await fetchList();
      }
    } catch {}
  };

  const exportUrl = queryString ? `/api/invoice/export.xlsx?${queryString}` : '/api/invoice/export.xlsx';
  const hasFilters = Boolean(q.trim() || month || category || statusFilter);

  if (authState === 'checking') {
    return (
      <div className="inv-shell inv-auth-shell">
        <div className="inv-paper-grain" aria-hidden="true" />
        <div className="inv-checking">正在校验管理员登录态…</div>
      </div>
    );
  }

  if (authState === 'unauthenticated') {
    return (
      <div className="inv-shell inv-auth-shell">
        <div className="inv-paper-grain" aria-hidden="true" />
        <div className="inv-login-card">
          <div className="inv-login-brand">
            <span className="inv-emblem" aria-hidden="true">
              <Plane size={18} />
            </span>
            <div>
              <h1>展翼航模社 · 社团账房</h1>
              <p>管理员 PDF 电子发票解析与报销台账系统</p>
            </div>
          </div>

          <form className="inv-login-form" onSubmit={handleLogin}>
            <label className="inv-field">
              <span>管理员账号</span>
              <input
                type="text"
                autoComplete="username"
                value={username}
                onChange={e => setUsername(e.target.value)}
                placeholder="请输入管理员账号"
                required
              />
            </label>

            <label className="inv-field">
              <span>管理员密码</span>
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="请输入管理员密码"
                required
              />
            </label>

            {loginError && (
              <div className="inv-alert inv-alert-err" role="alert">
                <AlertTriangle size={15} />
                <span>{loginError}</span>
              </div>
            )}

            <button type="submit" className="inv-btn-ink inv-login-submit" disabled={loginBusy}>
              <Lock size={15} />
              <span>{loginBusy ? '正在验证身份…' : '登录社团账房'}</span>
            </button>
          </form>

          <div className="inv-login-foot">
            <span>仅限社团财务管理员使用 · 原始发票受权限保护</span>
            <a href="#home">
              <ArrowLeft size={14} /> 返回展翼首页
            </a>
          </div>
        </div>
      </div>
    );
  }

  const draftSumDiff = draft
    ? Math.abs((Number(draft.amount_excl_tax) || 0) + (Number(draft.tax_amount) || 0) - (Number(draft.total_amount) || 0))
    : 0;

  return (
    <div className="inv-shell">
      <div className="inv-paper-grain" aria-hidden="true" />

      <header className="inv-topbar">
        <div className="inv-topbar-inner">
          <div className="inv-topbar-left">
            <a href="#home" className="inv-brand-link">
              <span className="inv-emblem" aria-hidden="true">
                <Plane size={16} />
              </span>
              <strong>展翼航模社</strong>
            </a>
            <span className="inv-topbar-sep">/</span>
            <span className="inv-topbar-title">
              {isSuperAdmin && activeView === 'overview'
                ? '管理员总控台 · 访问统计与审计'
                : isSuperAdmin && activeView === 'audit'
                  ? '管理员总控台 · 发票操作记录'
                  : '社团账房 · PDF 发票管理'}
            </span>
          </div>

          <div className="inv-topbar-right">
            {isSuperAdmin && (
              <div className="inv-mode-switch" role="tablist" aria-label="超级管理员功能切换">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeView === 'overview'}
                  className={activeView === 'overview' ? 'is-active' : ''}
                  onClick={() => setActiveView('overview')}
                >
                  <LayoutDashboard size={14} /> 访问统计
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeView === 'audit'}
                  className={activeView === 'audit' ? 'is-active' : ''}
                  onClick={() => setActiveView('audit')}
                >
                  <History size={14} /> 发票操作记录
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeView === 'invoices'}
                  className={activeView === 'invoices' ? 'is-active' : ''}
                  onClick={() => setActiveView('invoices')}
                >
                  <FileText size={14} /> 发票台账
                </button>
              </div>
            )}
            <span className="inv-user-pill">
              <ShieldCheck size={14} /> {isSuperAdmin ? '超级管理员' : '管理员'}：{adminUser}
            </span>
            <a href="#home" className="inv-btn-vellum inv-btn-sm">
              <ArrowLeft size={14} /> 返回主站
            </a>
            <button type="button" className="inv-btn-vellum inv-btn-sm" onClick={handleLogout}>
              <LogOut size={14} /> 退出登录
            </button>
          </div>
        </div>
      </header>

      <main className="inv-main">
        {isSuperAdmin && activeView === 'overview' ? (
          <section className="inv-overview-wrap" aria-label="超级管理员专属总控台">
            <div className="inv-overview-head">
              <div>
                <h1>管理员总控台</h1>
                <p>
                  仅限账号 <code>{adminUser}</code> 访问 · 汇聚站点实时访问统计与发票管理快捷入口
                </p>
              </div>
              <button
                type="button"
                className="inv-btn-vellum inv-btn-sm"
                onClick={fetchOverview}
                disabled={loadingOverview}
              >
                <RefreshCw size={14} className={loadingOverview ? 'inv-spin' : ''} /> 刷新统计
              </button>
            </div>

            {overviewError && (
              <div className="inv-alert inv-alert-err" role="alert">
                <AlertTriangle size={15} />
                <span>{overviewError}</span>
              </div>
            )}

            {/* Two Dedicated Super-Admin Portals */}
            <div className="inv-portal-grid">
              <div className="inv-portal-card inv-portal-traffic">
                <div className="inv-portal-badge">
                  <BarChart3 size={14} /> 站点访问量监控
                </div>
                <h2>全站访问概览</h2>
                <p>
                  数据源自 Umami 实时埋点（已自动剔除后台路径），每分钟同步一次
                  {overview?.traffic.updated_at ? ` · 最近同步 ${overview.traffic.updated_at}` : ''}。
                </p>

                <div className="inv-traffic-kpis">
                  <div className="inv-kpi-card">
                    <span className="inv-kpi-label">累计页面访问 (PV)</span>
                    <strong className="inv-kpi-val inv-kpi-accent">
                      {overview ? overview.traffic.total_pageviews.toLocaleString('zh-CN') : '—'}
                    </strong>
                    <small>
                      独立访客 {overview ? overview.traffic.total_visitors.toLocaleString('zh-CN') : '—'} 人 · 会话{' '}
                      {overview ? overview.traffic.total_visits.toLocaleString('zh-CN') : '—'} 次
                    </small>
                  </div>

                  <div className="inv-kpi-card">
                    <span className="inv-kpi-label">今日访问量</span>
                    <strong className="inv-kpi-val">
                      {overview ? overview.traffic.today_pageviews.toLocaleString('zh-CN') : '—'} 次
                    </strong>
                    <small>今日独立访客 {overview ? overview.traffic.today_visitors : '—'} 人</small>
                  </div>

                  <div className="inv-kpi-card">
                    <span className="inv-kpi-label">近 7 天访问量</span>
                    <strong className="inv-kpi-val">
                      {overview ? overview.traffic.last_7d_pageviews.toLocaleString('zh-CN') : '—'} 次
                    </strong>
                    <small>近 7 天独立访客 {overview ? overview.traffic.last_7d_visitors : '—'} 人</small>
                  </div>

                  <div className="inv-kpi-card">
                    <span className="inv-kpi-label">近 30 天访问量</span>
                    <strong className="inv-kpi-val">
                      {overview ? overview.traffic.last_30d_pageviews.toLocaleString('zh-CN') : '—'} 次
                    </strong>
                    <small>
                      {overview?.traffic.last_seen ? `最近一次访问 ${overview.traffic.last_seen}` : '实时监测中'}
                    </small>
                  </div>
                </div>
              </div>

              <div className="inv-portal-card inv-portal-invoice">
                <div className="inv-portal-badge">
                  <History size={14} /> 谁操作了发票 · 审计入口
                </div>
                <h2>发票操作记录与账房入口</h2>
                <p>实时记录每位管理员账号的上传、修改、状态变更、删除与报表导出轨迹，仅超级管理员账号可查阅。</p>

                <div className="inv-portal-stats">
                  <div>
                    <span>累计操作日志</span>
                    <strong>{overview?.audit ? `${overview.audit.total_logs} 条` : '0 条'}</strong>
                  </div>
                  <div>
                    <span>已入库发票</span>
                    <strong>{overview ? `${overview.invoices.total_count} 张` : `${summary.total_count} 张`}</strong>
                  </div>
                  <div>
                    <span>累计预算总价</span>
                    <strong>{formatMoney(overview ? overview.invoices.total_amount : summary.total_amount)}</strong>
                  </div>
                </div>

                {overview?.audit && overview.audit.items.length > 0 ? (
                  <ul className="inv-mini-audit">
                    {overview.audit.items.slice(0, 4).map(log => (
                      <li key={log.id}>
                        <span className="inv-audit-op">{log.operator}</span>
                        <span className="inv-audit-act">{log.action}</span>
                        <span className="inv-audit-desc" title={log.detail}>
                          {log.goods_name ? `${log.goods_name} · ` : ''}
                          {log.detail}
                        </span>
                        <time>{log.created_at.slice(5, 16)}</time>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="inv-mini-audit-empty">暂无操作记录，后续任意账号上传/修改/删除/导出发票都会自动记录于此。</div>
                )}

                <div className="inv-portal-actions">
                  <button
                    type="button"
                    className="inv-btn-ink"
                    onClick={() => setActiveView('audit')}
                  >
                    查看全部操作记录 <ArrowRight size={15} />
                  </button>
                  <button
                    type="button"
                    className="inv-btn-vellum"
                    onClick={() => setActiveView('invoices')}
                  >
                    <FileSpreadsheet size={14} /> 进入发票台账
                  </button>
                </div>
              </div>
            </div>

            {/* 14-Day Trend + Top Pages */}
            <div className="inv-analytics-grid">
              <div className="inv-panel-box">
                <div className="inv-panel-box-head">
                  <strong>
                    <BarChart3 size={15} /> 近 14 天每日访问趋势（PV）
                  </strong>
                  <span>单位：次浏览（悬停查看独立访客）</span>
                </div>
                {overview && overview.traffic.daily_14d.length > 0 ? (
                  (() => {
                    const maxPv = Math.max(1, ...overview.traffic.daily_14d.map(d => d.pv));
                    return (
                      <div className="inv-bar-chart" role="img" aria-label="近 14 天每日页面访问量柱状图">
                        {overview.traffic.daily_14d.map(day => {
                          const pct = Math.max(day.pv > 0 ? 8 : 2, Math.round((day.pv / maxPv) * 100));
                          return (
                            <div
                              key={day.date}
                              className="inv-bar-col"
                              title={`${day.date}：${day.pv} 次浏览 / ${day.uv} 位独立访客`}
                            >
                              <span className="inv-bar-num">{day.pv > 0 ? day.pv : ''}</span>
                              <div className="inv-bar-track">
                                <div className="inv-bar-fill" style={{ height: `${pct}%` }} />
                              </div>
                              <span className="inv-bar-date">{day.date}</span>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()
                ) : (
                  <div className="inv-panel-empty">
                    {loadingOverview ? '正在加载近 14 天趋势…' : '暂无趋势数据，请稍后刷新。'}
                  </div>
                )}

                {/* Embedded IP Trend & 24h Distribution right below the 14-day PV chart */}
                {overview?.ip_analytics?.available && (() => {
                  const ip = overview.ip_analytics;
                  const totalReqs = Math.max(1, ip.human_requests_14d + ip.bot_requests_14d);
                  const humanPct = Math.round((ip.human_requests_14d / totalReqs) * 100);
                  const maxDailyIp = Math.max(1, ...ip.daily_14d.map(d => d.total));
                  const maxHourlyIp = Math.max(1, ...ip.hourly_24h.map(h => h.ips));

                  return (
                    <div className="inv-ip-subpanel">
                      <div className="inv-panel-box-head" style={{ paddingTop: 14, borderTop: '1px dashed var(--rule)' }}>
                        <strong>
                          <Globe size={15} /> {ipChartMode === '14d' ? '近 14 天独立 IP 趋势' : '近 24 小时分时 IP 热度'}
                        </strong>
                        <div className="inv-ip-pills" role="group" aria-label="切换 IP 图表维度">
                          <button
                            type="button"
                            className={ipChartMode === '14d' ? 'is-on' : ''}
                            onClick={() => setIpChartMode('14d')}
                          >
                            14 天 IP
                          </button>
                          <button
                            type="button"
                            className={ipChartMode === '24h' ? 'is-on' : ''}
                            onClick={() => setIpChartMode('24h')}
                          >
                            24h 时段
                          </button>
                        </div>
                      </div>

                      <div className="inv-ip-mini-kpis">
                        <span>
                          今日 IP <strong>{ip.today_unique_ips}</strong>
                          <small>（真实 {ip.today_human_ips}）</small>
                        </span>
                        <span>
                          近 7 天 <strong>{ip.last_7d_unique_ips}</strong>
                        </span>
                        <span>
                          14 天累计 <strong>{ip.last_14d_unique_ips}</strong>
                          <small>（真实 {ip.last_14d_human_ips}）</small>
                        </span>
                      </div>

                      {ipChartMode === '14d' ? (
                        <div className="inv-bar-chart inv-ip-bar-chart" role="img" aria-label="近 14 天每日独立 IP 柱状图">
                          {ip.daily_14d.map(day => {
                            const hPct = day.human > 0 ? Math.max(6, Math.round((day.human / maxDailyIp) * 100)) : 0;
                            const bPct = day.bot > 0 ? Math.max(6, Math.round((day.bot / maxDailyIp) * 100)) : 0;
                            return (
                              <div
                                key={day.date}
                                className="inv-bar-col"
                                title={`${day.date}：共 ${day.total} 个独立 IP（真实浏览器 ${day.human} / 爬虫探测 ${day.bot}）`}
                              >
                                <span className="inv-bar-num">{day.total > 0 ? day.total : ''}</span>
                                <div className="inv-bar-track inv-ip-stack-track">
                                  {bPct > 0 && <div className="inv-ip-bar-bot" style={{ height: `${bPct}%` }} />}
                                  {hPct > 0 && <div className="inv-ip-bar-human" style={{ height: `${hPct}%` }} />}
                                </div>
                                <span className="inv-bar-date">{day.date}</span>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="inv-hourly-chart" role="img" aria-label="近 24 小时分时独立 IP 分布图">
                          {ip.hourly_24h.map((h, idx) => {
                            const pct = h.ips > 0 ? Math.max(8, Math.round((h.ips / maxHourlyIp) * 100)) : 3;
                            return (
                              <div
                                key={h.label}
                                className="inv-hourly-col"
                                title={`${h.label}：${h.ips} 个独立 IP / ${h.hits} 次请求`}
                              >
                                <div className="inv-hourly-track">
                                  <div className="inv-hourly-fill" style={{ height: `${pct}%` }} />
                                </div>
                                <span className="inv-hourly-lbl">{idx % 3 === 0 ? `${h.hour}h` : ''}</span>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      <div className="inv-ip-ratio-wrap">
                        <div className="inv-ip-ratio-head">
                          <span>
                            <i className="inv-dot-human" /> 真实访客请求 {humanPct}%（{ip.human_requests_14d.toLocaleString('zh-CN')}）
                          </span>
                          <span>
                            <i className="inv-dot-bot" /> 爬虫/探测 {100 - humanPct}%（{ip.bot_requests_14d.toLocaleString('zh-CN')}）
                          </span>
                        </div>
                        <div className="inv-ip-ratio-bar">
                          <div className="inv-ip-ratio-human" style={{ width: `${humanPct}%` }} />
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>

              <div className="inv-panel-box">
                <div className="inv-panel-box-head">
                  <strong>
                    <Users size={15} /> 热门页面访问排行
                  </strong>
                  <span>浏览量 / 访客数</span>
                </div>
                {overview && overview.traffic.top_pages.length > 0 ? (
                  <ul className="inv-top-pages">
                    {overview.traffic.top_pages.map(pg => (
                      <li key={pg.path}>
                        <div className="inv-page-name">
                          <strong>{labelRoutePath(pg.path)}</strong>
                          <code>{pg.path}</code>
                        </div>
                        <div className="inv-page-nums">
                          <strong>{pg.pv}</strong>
                          <span>{pg.uv} 人</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="inv-panel-empty">
                    {loadingOverview ? '正在加载页面排行…' : '暂无页面访问记录。'}
                  </div>
                )}
              </div>
            </div>

            {/* Full-Width IP Ranking & Recent Live IP Access Feed */}
            {overview?.ip_analytics?.available && (() => {
              const ipData = overview.ip_analytics;
              const filteredTop = ipData.top_ips.filter(item =>
                ipKindFilter === 'all' ? true : ipKindFilter === 'human' ? !item.is_bot : item.is_bot
              );
              const maxHits = Math.max(1, ...filteredTop.map(x => x.hits));

              return (
                <div className="inv-analytics-grid">
                  <div className="inv-panel-box">
                    <div className="inv-panel-box-head">
                      <strong>
                        <Globe size={15} /> 活跃访客 IP 访问排行（近 14 天）
                      </strong>
                      <div className="inv-ip-pills" role="group" aria-label="筛选 IP 类型">
                        <button
                          type="button"
                          className={ipKindFilter === 'all' ? 'is-on' : ''}
                          onClick={() => setIpKindFilter('all')}
                        >
                          全部
                        </button>
                        <button
                          type="button"
                          className={ipKindFilter === 'human' ? 'is-on' : ''}
                          onClick={() => setIpKindFilter('human')}
                        >
                          仅真实访客
                        </button>
                        <button
                          type="button"
                          className={ipKindFilter === 'bot' ? 'is-on' : ''}
                          onClick={() => setIpKindFilter('bot')}
                        >
                          仅爬虫
                        </button>
                      </div>
                    </div>

                    {filteredTop.length > 0 ? (
                      <ul className="inv-ip-rank-list">
                        {filteredTop.slice(0, 10).map(item => {
                          const wPct = Math.max(6, Math.round((item.hits / maxHits) * 100));
                          return (
                            <li key={item.ip}>
                              <div className="inv-ip-rank-top">
                                <div className="inv-ip-id">
                                  <code>{item.ip}</code>
                                  <span className={'inv-ip-tag ' + (item.is_bot ? 'is-bot' : 'is-human')}>
                                    {item.client_tag}
                                  </span>
                                </div>
                                <div className="inv-ip-meta">
                                  <strong>{item.hits} 次</strong>
                                  <span>活跃 {item.days_active} 天 · {item.last_seen}</span>
                                </div>
                              </div>
                              <div className="inv-ip-hbar-track">
                                <div
                                  className={'inv-ip-hbar-fill ' + (item.is_bot ? 'is-bot' : 'is-human')}
                                  style={{ width: `${wPct}%` }}
                                />
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <div className="inv-panel-empty">该筛选条件下暂无 IP 记录。</div>
                    )}
                  </div>

                  <div className="inv-panel-box">
                    <div className="inv-panel-box-head">
                      <strong>
                        <History size={15} /> 最近来访 IP 动态
                      </strong>
                      <span>按最新访问时间倒序</span>
                    </div>
                    {ipData.recent_ips.length > 0 ? (
                      <ul className="inv-ip-recent-list">
                        {ipData.recent_ips.slice(0, 10).map(item => (
                          <li key={item.ip}>
                            <div className="inv-ip-recent-left">
                              <div className="inv-ip-id">
                                <code>{item.ip}</code>
                                <span className={'inv-ip-tag ' + (item.is_bot ? 'is-bot' : 'is-human')}>
                                  {item.client_tag}
                                </span>
                              </div>
                              <span className="inv-ip-path" title={item.last_path}>
                                {item.last_path}
                              </span>
                            </div>
                            <div className="inv-ip-recent-right">
                              <strong>{item.last_seen}</strong>
                              <span>累计 {item.hits} 次</span>
                            </div>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <div className="inv-panel-empty">暂无最近来访记录。</div>
                    )}
                  </div>
                </div>
              );
            })()}
          </section>
        ) : isSuperAdmin && activeView === 'audit' ? (
          <section className="inv-overview-wrap" aria-label="发票操作记录审计视图">
            <div className="inv-overview-head">
              <div>
                <h1>发票操作记录（谁操作了发票）</h1>
                <p>
                  仅限超级管理员 <code>{adminUser}</code> 查阅 · 自动记录所有账号的上传、修改、状态变更、删除与报表导出明细
                </p>
              </div>
              <div className="inv-toolbar-actions">
                <button
                  type="button"
                  className="inv-btn-vellum inv-btn-sm"
                  onClick={fetchAuditLogs}
                  disabled={loadingAudit}
                >
                  <RefreshCw size={14} className={loadingAudit ? 'inv-spin' : ''} /> 刷新记录
                </button>
                <button
                  type="button"
                  className="inv-btn-ink inv-btn-sm"
                  onClick={() => setActiveView('invoices')}
                >
                  进入发票台账 <ArrowRight size={14} />
                </button>
              </div>
            </div>

            {auditLogs.by_operator.length > 0 && (
              <div className="inv-audit-op-grid">
                {auditLogs.by_operator.map(op => (
                  <button
                    key={op.operator}
                    type="button"
                    className={'inv-kpi-card inv-op-card' + (auditOperator === op.operator ? ' is-picked' : '')}
                    onClick={() => setAuditOperator(prev => (prev === op.operator ? '' : op.operator))}
                  >
                    <span className="inv-kpi-label">操作账号</span>
                    <strong className="inv-kpi-val inv-kpi-accent">{op.operator}</strong>
                    <small>
                      累计 {op.count} 次操作 · 最近 {op.last_at}
                    </small>
                  </button>
                ))}
              </div>
            )}

            <div className="inv-toolbar">
              <div className="inv-filters">
                <select aria-label="按操作账号筛选" value={auditOperator} onChange={e => setAuditOperator(e.target.value)}>
                  <option value="">全部操作账号</option>
                  {auditLogs.by_operator.map(op => (
                    <option key={op.operator} value={op.operator}>
                      {op.operator}（{op.count} 次）
                    </option>
                  ))}
                </select>
                <select aria-label="按操作类型筛选" value={auditAction} onChange={e => setAuditAction(e.target.value)}>
                  <option value="">全部操作类型</option>
                  {AUDIT_ACTIONS.map(a => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
                {(auditOperator || auditAction) && (
                  <button
                    type="button"
                    className="inv-btn-vellum inv-btn-sm"
                    onClick={() => {
                      setAuditOperator('');
                      setAuditAction('');
                    }}
                  >
                    重置筛选
                  </button>
                )}
              </div>
              <span className="inv-muted" style={{ fontSize: 12.5 }}>
                共 {auditLogs.total_logs} 条历史操作记录
              </span>
            </div>

            <div className="inv-table-card">
              {auditLogs.items.length === 0 ? (
                <div className="inv-empty">
                  <History size={30} />
                  <strong>{loadingAudit ? '正在加载操作记录…' : '暂无匹配的操作记录'}</strong>
                  <p>此后任意管理员上传、修改、删除或导出发票时，操作账号、时间与具体变更都会实时呈现在这里。</p>
                </div>
              ) : (
                <div className="inv-table-scroll">
                  <table className="inv-table inv-audit-table">
                    <thead>
                      <tr>
                        <th>操作时间</th>
                        <th>操作账号</th>
                        <th>操作类型</th>
                        <th>涉及发票 / 货物</th>
                        <th>变更明细</th>
                        <th>来源 IP</th>
                      </tr>
                    </thead>
                    <tbody>
                      {auditLogs.items.map(log => (
                        <tr key={log.id}>
                          <td className="inv-td-date">{log.created_at}</td>
                          <td>
                            <span className="inv-audit-op">{log.operator}</span>
                          </td>
                          <td>
                            <span
                              className={
                                'inv-audit-pill ' +
                                (log.action === '删除发票'
                                  ? 'is-danger'
                                  : log.action === '上传发票' || log.action === '导出报表'
                                    ? 'is-ok'
                                    : 'is-info')
                              }
                            >
                              {log.action}
                            </span>
                          </td>
                          <td className="inv-td-no">
                            <strong>{log.goods_name || '—'}</strong>
                            <small>{log.invoice_no || (log.invoice_id ? `记录 #${log.invoice_id}` : '系统操作')}</small>
                          </td>
                          <td className="inv-audit-detail-cell">{log.detail}</td>
                          <td className="inv-td-date">{log.client_ip || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        ) : (
          <>
        {/* KPI Strip */}
        <section className="inv-kpi-grid" aria-label="财务台账汇总指标">
          <div className="inv-kpi-card">
            <span className="inv-kpi-label">当前筛选预算总价</span>
            <strong className="inv-kpi-val inv-kpi-accent">{formatMoney(summary.total_amount)}</strong>
            <small>
              不含税 {formatMoney(summary.amount_excl_tax)} · 税额 {formatMoney(summary.tax_amount)}
            </small>
          </div>

          <div className="inv-kpi-card">
            <span className="inv-kpi-label">票据总数 / 已完成</span>
            <strong className="inv-kpi-val">{summary.total_count} 张</strong>
            <small>
              已核对 {summary.verified_count} 张 · 已报销 {summary.reimbursed_count} 张
            </small>
          </div>

          <div className="inv-kpi-card">
            <span className="inv-kpi-label">待核对票据</span>
            <strong className="inv-kpi-val">{summary.pending_count} 张</strong>
            <small>{summary.pending_count > 0 ? '点击任一行可补填规格、厂家、经费来源等字段' : '当前筛选下票据已全部核对'}</small>
          </div>

          <div className="inv-kpi-card">
            <span className="inv-kpi-label">最大支出科目</span>
            <strong className="inv-kpi-val">{summary.top_category || '暂无数据'}</strong>
            <small>{summary.top_category ? `累计 ${formatMoney(summary.top_category_amount)}` : '上传 PDF 发票后自动汇总'}</small>
          </div>
        </section>

        {/* Batch PDF Upload Dropzone */}
        <section className="inv-upload-section" aria-label="批量上传 PDF 电子发票">
          <div
            className={'inv-dropzone' + (dragOver ? ' is-dragover' : '') + (uploading ? ' is-busy' : '')}
            onDragOver={e => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={onDrop}
            onClick={() => !uploading && fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={e => {
              if ((e.key === 'Enter' || e.key === ' ') && !uploading) {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf,.pdf"
              multiple
              hidden
              onChange={e => e.target.files && handleUploadFiles(e.target.files)}
            />
            <div className="inv-drop-icon" aria-hidden="true">
              <Upload size={22} />
            </div>
            <div className="inv-drop-copy">
              <strong>{uploading ? '正在解析 PDF 发票文字层并校验金额…' : '拖拽 PDF 电子发票到这里，或点击批量选择文件'}</strong>
              <p>
                自动提取货物名称、采购品目、数量、计量单位、规格、预算总价并防重校验；发票未体现的字段默认留空，可单票手填或导出后在 Excel 中补填。
              </p>
            </div>
            <span className="inv-btn-ink inv-btn-sm">{uploading ? '解析中…' : '选择 PDF 文件'}</span>
          </div>

          {uploadReport && (
            <div className="inv-batch-report" role="status">
              <div className="inv-batch-head">
                <div>
                  <strong>本次导入结果</strong>
                  <span>
                    成功解析 {uploadReport.counts.created} 份 · 待补录 {uploadReport.counts.manual_required} 份 · 重复拦截{' '}
                    {uploadReport.counts.duplicate} 份 · 异常 {uploadReport.counts.error} 份
                  </span>
                </div>
                <button
                  type="button"
                  className="inv-icon-btn"
                  aria-label="关闭本次导入报告"
                  onClick={() => setUploadReport(null)}
                >
                  <X size={15} />
                </button>
              </div>
              <ul className="inv-batch-list">
                {uploadReport.results.map((r, i) => (
                  <li key={`${r.filename}-${i}`} className={`inv-batch-row is-${r.outcome}`}>
                    <span className="inv-batch-badge">
                      {r.outcome === 'created'
                        ? '已入账'
                        : r.outcome === 'duplicate'
                          ? '重复拦截'
                          : r.outcome === 'manual_required'
                            ? '待补录'
                            : '异常'}
                    </span>
                    <strong className="inv-batch-file">{r.filename}</strong>
                    <span className="inv-batch-msg">{r.message}</span>
                    {r.invoice && (
                      <button
                        type="button"
                        className="inv-inline-link"
                        onClick={() => openDrawer(r.invoice!)}
                      >
                        核对补填
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        {/* Filter & Export Toolbar */}
        <section className="inv-toolbar" aria-label="筛选与报表导出">
          <div className="inv-filters">
            <label className="inv-search-box">
              <Search size={15} />
              <input
                type="search"
                value={q}
                onChange={e => setQ(e.target.value)}
                placeholder="搜索货物名称、品目、发票号、销售方、使用人…"
              />
            </label>

            <select aria-label="按月份筛选" value={month} onChange={e => setMonth(e.target.value)}>
              <option value="">全部月份</option>
              {months.map(m => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>

            <select aria-label="按报销科目筛选" value={category} onChange={e => setCategory(e.target.value)}>
              <option value="">全部科目</option>
              {categories.map(c => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select aria-label="按核对状态筛选" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
              <option value="">全部状态</option>
              {statuses.map(s => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            {hasFilters && (
              <button
                type="button"
                className="inv-btn-vellum inv-btn-sm"
                onClick={() => {
                  setQ('');
                  setMonth('');
                  setCategory('');
                  setStatusFilter('');
                }}
              >
                重置筛选
              </button>
            )}
          </div>

          <div className="inv-toolbar-actions">
            <button
              type="button"
              className={'inv-btn-vellum inv-btn-sm' + (showDefaults ? ' is-active-btn' : '')}
              onClick={() => {
                setShowDefaults(v => !v);
                setDefaultsFeedback('');
              }}
            >
              <SlidersHorizontal size={14} /> 报表公共项
            </button>
            <button
              type="button"
              className="inv-btn-vellum inv-btn-sm"
              onClick={fetchList}
              disabled={loadingList}
              title="刷新台账列表"
            >
              <RefreshCw size={14} className={loadingList ? 'inv-spin' : ''} /> 刷新
            </button>
            <a className="inv-btn-ink inv-btn-sm" href={exportUrl}>
              <FileSpreadsheet size={15} /> 导出 17 列 Excel 报表 (.xlsx)
            </a>
          </div>
        </section>

        {/* Optional Collapsible Report Defaults Panel */}
        {showDefaults && (
          <section className="inv-defaults-panel" aria-label="报表公共默认项设置">
            <div className="inv-defaults-head">
              <div>
                <strong>报表公共默认项（全部选填，留空则 Excel 对应单元格保持空白待手填）</strong>
                <p>若多张发票共用相同的经费来源、使用单位或存放地点，可在此统一填写；单张发票中单独填写的值优先于此处。</p>
              </div>
              <button
                type="button"
                className="inv-btn-ink inv-btn-sm"
                disabled={savingDefaults}
                onClick={handleSaveDefaults}
              >
                {savingDefaults ? '保存中…' : '保存公共项'}
              </button>
            </div>

            <div className="inv-defaults-grid">
              <label className="inv-field">
                <span>经费来源</span>
                <input
                  type="text"
                  value={reportDefaults.funding_source}
                  onChange={e => setReportDefaults({ ...reportDefaults, funding_source: e.target.value })}
                  placeholder="留空则导出为空白格"
                />
              </label>

              <label className="inv-field">
                <span>是否进口</span>
                <select
                  value={reportDefaults.is_imported}
                  onChange={e => setReportDefaults({ ...reportDefaults, is_imported: e.target.value })}
                >
                  <option value="">留空（手动填写）</option>
                  <option value="否">否</option>
                  <option value="是">是</option>
                </select>
              </label>

              <label className="inv-field">
                <span>是否面向中小企业采购</span>
                <select
                  value={reportDefaults.is_sme}
                  onChange={e => setReportDefaults({ ...reportDefaults, is_sme: e.target.value })}
                >
                  <option value="">留空（手动填写）</option>
                  <option value="是">是</option>
                  <option value="否">否</option>
                </select>
              </label>

              <label className="inv-field">
                <span>默认使用人</span>
                <input
                  type="text"
                  value={reportDefaults.default_user}
                  onChange={e => setReportDefaults({ ...reportDefaults, default_user: e.target.value })}
                  placeholder="留空则导出为空白格"
                />
              </label>

              <label className="inv-field">
                <span>使用单位</span>
                <input
                  type="text"
                  value={reportDefaults.user_unit}
                  onChange={e => setReportDefaults({ ...reportDefaults, user_unit: e.target.value })}
                  placeholder="留空则导出为空白格"
                />
              </label>

              <label className="inv-field">
                <span>存放地点</span>
                <input
                  type="text"
                  value={reportDefaults.storage_location}
                  onChange={e => setReportDefaults({ ...reportDefaults, storage_location: e.target.value })}
                  placeholder="留空则导出为空白格"
                />
              </label>
            </div>

            {defaultsFeedback && (
              <div className="inv-alert inv-alert-ok">
                <CheckCircle2 size={14} />
                <span>{defaultsFeedback}</span>
              </div>
            )}
          </section>
        )}

        {listError && (
          <div className="inv-alert inv-alert-err" role="alert">
            <AlertTriangle size={15} />
            <span>{listError}</span>
          </div>
        )}

        {/* Invoice Ledger Table */}
        <section className="inv-table-card" aria-label="发票明细台账表">
          {items.length === 0 ? (
            <div className="inv-empty">
              <FileText size={32} />
              <strong>{loadingList ? '正在翻阅台账…' : hasFilters ? '当前筛选条件下没有匹配的发票' : '账簿尚为空白'}</strong>
              <p>
                {hasFilters
                  ? '可尝试清空关键词或放宽月份、科目筛选条件。'
                  : '拖入任意电子发票 PDF 文件即可自动提取货物名称、数量、单位与预算总价，一键导出 17 列 Excel 采购报表。'}
              </p>
            </div>
          ) : (
            <div className="inv-table-scroll">
              <table className="inv-table">
                <thead>
                  <tr>
                    <th>开票日期</th>
                    <th>货物名称 / 采购品目</th>
                    <th>数量 / 单位</th>
                    <th>发票号码 / 销售方</th>
                    <th>使用人 / 单位</th>
                    <th className="is-num">预算总价</th>
                    <th>状态</th>
                    <th className="is-actions">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map(rec => (
                    <tr
                      key={rec.id}
                      className={selected?.id === rec.id ? 'is-selected' : ''}
                      onClick={() => openDrawer(rec)}
                    >
                      <td className="inv-td-date">{rec.issue_date || <span className="inv-muted">待补录</span>}</td>
                      <td className="inv-td-desc">
                        <strong>{rec.goods_name || rec.item_summary || rec.original_filename}</strong>
                        <small>{rec.procurement_category ? `品目：${rec.procurement_category}` : rec.category || '品目待填'}</small>
                      </td>
                      <td className="inv-td-qty">
                        <span>{formatQty(rec.quantity) || '—'}</span>
                        <small>{rec.unit || '单位待填'}</small>
                      </td>
                      <td className="inv-td-no">
                        <code>{rec.invoice_no || '待补录发票号'}</code>
                        <small>{rec.seller_name || '销售方待核对'}</small>
                      </td>
                      <td className="inv-td-meta">
                        <span>{rec.reimburser || reportDefaults.default_user || '—'}</span>
                        <small>{rec.user_unit || reportDefaults.user_unit || '使用单位留空'}</small>
                      </td>
                      <td className="is-num inv-td-amount">
                        <strong>{formatMoney(rec.total_amount)}</strong>
                        <small className={rec.amount_verified ? 'is-ok' : 'is-warn'}>
                          {rec.amount_verified ? '已核验' : '待复核'}
                        </small>
                      </td>
                      <td onClick={e => e.stopPropagation()}>
                        <select
                          aria-label={`修改发票 ${rec.invoice_no || rec.id} 状态`}
                          className={`inv-status-select is-${rec.status === '已报销' ? 'done' : rec.status === '已核对' ? 'checked' : 'pending'}`}
                          value={rec.status}
                          onChange={e => quickChangeStatus(rec, e.target.value)}
                        >
                          {statuses.map(s => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="is-actions" onClick={e => e.stopPropagation()}>
                        <button type="button" className="inv-inline-link" onClick={() => openDrawer(rec)}>
                          核对补填
                        </button>
                        {confirmDeleteId === rec.id ? (
                          <button
                            type="button"
                            className="inv-inline-danger"
                            onClick={() => deleteInvoice(rec.id)}
                          >
                            确认删除
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="inv-icon-btn inv-icon-danger"
                            aria-label="删除发票"
                            onClick={() => setConfirmDeleteId(rec.id)}
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
          </>
        )}
      </main>

      {/* Split-View PDF Verification & 17-Column Procurement Form Drawer */}
      {selected && draft && (
        <div
          className="inv-drawer-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`核对发票原件：${selected.original_filename}`}
          onClick={() => {
            setSelected(null);
            setDraft(null);
            setSaveFeedback(null);
          }}
        >
          <div className="inv-drawer" onClick={e => e.stopPropagation()}>
            <div className="inv-drawer-head">
              <div>
                <span className="inv-drawer-kicker">原件对照与 17 列报表字段补填 · #{selected.id}</span>
                <h2>{selected.original_filename}</h2>
              </div>
              <div className="inv-drawer-head-actions">
                <a
                  href={`/api/invoice/${selected.id}/file?download=1`}
                  download={selected.original_filename}
                  className="inv-btn-vellum inv-btn-sm"
                >
                  <Download size={14} /> 下载原件 PDF
                </a>
                <button
                  type="button"
                  className="inv-icon-btn"
                  aria-label="关闭核对抽屉"
                  onClick={() => {
                    setSelected(null);
                    setDraft(null);
                    setSaveFeedback(null);
                  }}
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="inv-drawer-body">
              <div className="inv-pdf-pane">
                <div className="inv-preview-bar">
                  <span>原件高清预览（不触发下载）</span>
                  <div className="inv-preview-zoom">
                    <button
                      type="button"
                      className="inv-icon-btn"
                      aria-label="缩小预览"
                      onClick={() => setPreviewZoom(z => Math.max(60, z - 20))}
                    >
                      <ZoomOut size={14} />
                    </button>
                    <button
                      type="button"
                      className="inv-zoom-readout"
                      onClick={() => setPreviewZoom(100)}
                      title="重置为适应宽度"
                    >
                      {previewZoom}%
                    </button>
                    <button
                      type="button"
                      className="inv-icon-btn"
                      aria-label="放大预览"
                      onClick={() => setPreviewZoom(z => Math.min(220, z + 20))}
                    >
                      <ZoomIn size={14} />
                    </button>
                    <a
                      href={`/api/invoice/${selected.id}/preview.png`}
                      target="_blank"
                      rel="noreferrer"
                      className="inv-icon-btn"
                      title="新窗口打开高清原件图"
                      aria-label="新窗口打开高清原件图"
                    >
                      <ExternalLink size={14} />
                    </a>
                  </div>
                </div>
                <div className="inv-preview-scroll">
                  <img
                    key={selected.id}
                    src={`/api/invoice/${selected.id}/preview.png`}
                    alt={`发票原件预览：${selected.original_filename}`}
                    className="inv-preview-img"
                    style={{ width: `${previewZoom}%` }}
                    onClick={() => setPreviewZoom(z => (z === 100 ? 150 : 100))}
                    title="点击切换放大 / 适应宽度"
                  />
                </div>
              </div>

              <div className="inv-form-pane">
                <div className={'inv-parse-banner ' + (draft.amount_verified ? 'is-ok' : 'is-warn')}>
                  {draft.amount_verified ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
                  <span>{draft.parse_note || '请对照左侧原件核对金额与开票日期。'}</span>
                </div>

                <div className="inv-section-title">一、采购报表字段（导出 Excel 17 列，未填项保留空白格）</div>
                <div className="inv-form-grid">
                  <label className="inv-field inv-field-full">
                    <span>货物名称</span>
                    <input
                      type="text"
                      value={draft.goods_name}
                      onChange={e => setDraft({ ...draft, goods_name: e.target.value })}
                      placeholder="自动提取自发票项目名称"
                    />
                  </label>

                  <label className="inv-field">
                    <span>采购品目</span>
                    <input
                      type="text"
                      value={draft.procurement_category}
                      onChange={e => setDraft({ ...draft, procurement_category: e.target.value })}
                      placeholder="如：化学合成材料 / 办公用品"
                    />
                  </label>

                  <label className="inv-field">
                    <span>预算总价 (元)</span>
                    <input
                      type="number"
                      step="0.01"
                      value={draft.total_amount}
                      onChange={e => setDraft({ ...draft, total_amount: parseFloat(e.target.value) || 0 })}
                    />
                  </label>

                  <label className="inv-field">
                    <span>数量</span>
                    <input
                      type="number"
                      step="any"
                      value={draft.quantity}
                      onChange={e => setDraft({ ...draft, quantity: parseFloat(e.target.value) || 0 })}
                    />
                  </label>

                  <label className="inv-field">
                    <span>计量单位</span>
                    <input
                      type="text"
                      value={draft.unit}
                      onChange={e => setDraft({ ...draft, unit: e.target.value })}
                      placeholder="如：件 / 张 / 套 / 根"
                    />
                  </label>

                  <label className="inv-field">
                    <span>经费来源</span>
                    <input
                      type="text"
                      value={draft.funding_source}
                      onChange={e => setDraft({ ...draft, funding_source: e.target.value })}
                      placeholder={reportDefaults.funding_source ? `留空沿用公共项：${reportDefaults.funding_source}` : '选填，留空则 Excel 留白'}
                    />
                  </label>

                  <label className="inv-field">
                    <span>是否进口</span>
                    <select
                      value={draft.is_imported}
                      onChange={e => setDraft({ ...draft, is_imported: e.target.value })}
                    >
                      <option value="">{reportDefaults.is_imported ? `沿用公共项（${reportDefaults.is_imported}）` : '留空（手动填写）'}</option>
                      <option value="否">否</option>
                      <option value="是">是</option>
                    </select>
                  </label>

                  <label className="inv-field">
                    <span>是否面向中小企业采购</span>
                    <select
                      value={draft.is_sme}
                      onChange={e => setDraft({ ...draft, is_sme: e.target.value })}
                    >
                      <option value="">{reportDefaults.is_sme ? `沿用公共项（${reportDefaults.is_sme}）` : '留空（手动填写）'}</option>
                      <option value="是">是</option>
                      <option value="否">否</option>
                    </select>
                  </label>

                  <label className="inv-field">
                    <span>使用人</span>
                    <input
                      type="text"
                      value={draft.reimburser}
                      onChange={e => setDraft({ ...draft, reimburser: e.target.value })}
                      placeholder={reportDefaults.default_user ? `留空沿用：${reportDefaults.default_user}` : '留空则 Excel 留白'}
                    />
                  </label>

                  <label className="inv-field">
                    <span>使用单位</span>
                    <input
                      type="text"
                      value={draft.user_unit}
                      onChange={e => setDraft({ ...draft, user_unit: e.target.value })}
                      placeholder={reportDefaults.user_unit ? `留空沿用：${reportDefaults.user_unit}` : '留空则 Excel 留白'}
                    />
                  </label>

                  <label className="inv-field">
                    <span>存放地点</span>
                    <input
                      type="text"
                      value={draft.storage_location}
                      onChange={e => setDraft({ ...draft, storage_location: e.target.value })}
                      placeholder={reportDefaults.storage_location ? `留空沿用：${reportDefaults.storage_location}` : '留空则 Excel 留白'}
                    />
                  </label>

                  <label className="inv-field">
                    <span>规格</span>
                    <input
                      type="text"
                      value={draft.spec}
                      onChange={e => setDraft({ ...draft, spec: e.target.value })}
                      placeholder="票面无规格则留空"
                    />
                  </label>

                  <label className="inv-field">
                    <span>型号</span>
                    <input
                      type="text"
                      value={draft.model_no}
                      onChange={e => setDraft({ ...draft, model_no: e.target.value })}
                      placeholder="留空则 Excel 留白"
                    />
                  </label>

                  <label className="inv-field">
                    <span>生产厂家</span>
                    <input
                      type="text"
                      value={draft.manufacturer}
                      onChange={e => setDraft({ ...draft, manufacturer: e.target.value })}
                      placeholder="留空则 Excel 留白"
                    />
                  </label>

                  <label className="inv-field">
                    <span>品牌</span>
                    <input
                      type="text"
                      value={draft.brand}
                      onChange={e => setDraft({ ...draft, brand: e.target.value })}
                      placeholder="留空则 Excel 留白"
                    />
                  </label>

                  <label className="inv-field inv-field-full">
                    <span>技术参数</span>
                    <input
                      type="text"
                      value={draft.tech_params}
                      onChange={e => setDraft({ ...draft, tech_params: e.target.value })}
                      placeholder="留空则 Excel 留白"
                    />
                  </label>

                  <label className="inv-field inv-field-full">
                    <span>备注</span>
                    <textarea
                      rows={2}
                      value={draft.notes}
                      onChange={e => setDraft({ ...draft, notes: e.target.value })}
                      placeholder="留空则 Excel 备注列留白"
                    />
                  </label>
                </div>

                <div className="inv-section-title">二、发票票面核对信息</div>
                <div className="inv-form-grid">
                  <label className="inv-field">
                    <span>开票日期</span>
                    <input
                      type="date"
                      value={draft.issue_date}
                      onChange={e => setDraft({ ...draft, issue_date: e.target.value })}
                    />
                  </label>

                  <label className="inv-field">
                    <span>发票号码</span>
                    <input
                      type="text"
                      value={draft.invoice_no || ''}
                      onChange={e => setDraft({ ...draft, invoice_no: e.target.value })}
                      placeholder="20位或8位发票号码"
                    />
                  </label>

                  <label className="inv-field">
                    <span>社团报销科目</span>
                    <select
                      value={draft.category}
                      onChange={e => setDraft({ ...draft, category: e.target.value })}
                    >
                      {categories.map(c => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="inv-field">
                    <span>核对状态</span>
                    <select
                      value={draft.status}
                      onChange={e => setDraft({ ...draft, status: e.target.value })}
                    >
                      {statuses.map(s => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="inv-field inv-field-full">
                    <span>销售方名称</span>
                    <input
                      type="text"
                      value={draft.seller_name}
                      onChange={e => setDraft({ ...draft, seller_name: e.target.value })}
                    />
                  </label>

                  <label className="inv-field inv-field-full">
                    <span>购买方抬头</span>
                    <input
                      type="text"
                      value={draft.buyer_name}
                      onChange={e => setDraft({ ...draft, buyer_name: e.target.value })}
                    />
                  </label>

                  <label className="inv-field">
                    <span>不含税金额 (元)</span>
                    <input
                      type="number"
                      step="0.01"
                      value={draft.amount_excl_tax}
                      onChange={e => setDraft({ ...draft, amount_excl_tax: parseFloat(e.target.value) || 0 })}
                    />
                  </label>

                  <label className="inv-field">
                    <span>税额 (元)</span>
                    <input
                      type="number"
                      step="0.01"
                      value={draft.tax_amount}
                      onChange={e => setDraft({ ...draft, tax_amount: parseFloat(e.target.value) || 0 })}
                    />
                  </label>

                  {draftSumDiff > 0.02 && (
                    <div className="inv-field-full inv-alert inv-alert-warn">
                      <AlertTriangle size={14} />
                      <span>
                        提示：不含税金额 + 税额（{formatMoney((Number(draft.amount_excl_tax) || 0) + (Number(draft.tax_amount) || 0))}）与预算总价（
                        {formatMoney(Number(draft.total_amount) || 0)}）相差 {formatMoney(draftSumDiff)}。
                      </span>
                    </div>
                  )}
                </div>

                {saveFeedback && (
                  <div className={'inv-alert ' + (saveFeedback.kind === 'ok' ? 'inv-alert-ok' : 'inv-alert-err')}>
                    {saveFeedback.kind === 'ok' ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
                    <span>{saveFeedback.text}</span>
                  </div>
                )}

                <div className="inv-drawer-foot">
                  {confirmDeleteId === draft.id ? (
                    <button
                      type="button"
                      className="inv-btn-danger inv-btn-sm"
                      onClick={() => deleteInvoice(draft.id)}
                    >
                      <Trash2 size={14} /> 确认永久删除
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="inv-btn-vellum inv-btn-sm"
                      onClick={() => setConfirmDeleteId(draft.id)}
                    >
                      <Trash2 size={14} /> 删除票据
                    </button>
                  )}

                  <div className="inv-drawer-foot-right">
                    <button
                      type="button"
                      className="inv-btn-vellum inv-btn-sm"
                      disabled={saving}
                      onClick={() => saveDraft()}
                    >
                      {saving ? '保存中…' : '保存修改'}
                    </button>
                    {draft.status === '待核对' && (
                      <button
                        type="button"
                        className="inv-btn-ink inv-btn-sm"
                        disabled={saving}
                        onClick={() => saveDraft('已核对')}
                      >
                        <CheckCircle2 size={14} /> 核对无误并保存
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
