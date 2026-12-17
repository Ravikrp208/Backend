import React, { useEffect, useState, useCallback } from 'react';
import {
  Users,
  Clock,
  CheckCircle2,
  XCircle,
  Utensils,
  Search,
  Download,
  FileSpreadsheet,
  Eye,
  Trash2,
  UserPlus,
  History,
  Shield,
  RefreshCw,
  Mail,
  BarChart3,
  ShieldCheck,
  Database,
  CheckSquare,
} from 'lucide-react';
import { api, getStoredUser } from '../lib/api';
import { FEST_EVENTS } from '../lib/formOptions';
import RegistrationDetailModal from '../components/RegistrationDetailModal';
import GoogleSheetSyncPanel from '../components/GoogleSheetSyncPanel';
import EmailSettingsPanel from '../components/EmailSettingsPanel';
import FestAccessHistoryPanel from '../components/FestAccessHistoryPanel';
import AnalyticsPanel from '../components/AnalyticsPanel';

const STATUS_TABS = ['ALL', 'PENDING', 'APPROVED', 'REJECTED'];
const SOURCE_FILTERS = [
  { id: 'ALL', label: 'All Sources' },
  { id: 'WEBSITE', label: 'Website' },
  { id: 'GOOGLE_SHEET_SYNC', label: 'Google Sheet' },
  { id: 'GOOGLE_FORM_WEBHOOK', label: 'Google Form' },
];

export default function AdminDashboardPage() {
  const currentUser = getStoredUser();

  const [activeTab, setActiveTab] = useState('registrations');
  const [dbHealth, setDbHealth] = useState({
    checked: false,
    connected: false,
    dbName: '',
    staleBackend: false,
  });

  const [stats, setStats] = useState({
    total_registrations: 0,
    pending_registrations: 0,
    approved_registrations: 0,
    rejected_registrations: 0,
    total_successful_collections: 0,
    total_remaining_collections: 0,
    total_fest_access_granted: 0,
  });

  // Registrations state
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [sourceFilter, setSourceFilter] = useState('ALL');
  const [eventFilter, setEventFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [registrations, setRegistrations] = useState([]);
  const [regLoading, setRegLoading] = useState(true);
  const [selectedRegId, setSelectedRegId] = useState(null);
  const [deleteConfirmRow, setDeleteConfirmRow] = useState(null);

  // Bulk selection state
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkFeedback, setBulkFeedback] = useState('');

  // Scans state
  const [scanResultFilter, setScanResultFilter] = useState('ALL');
  const [scanSearch, setScanSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [scans, setScans] = useState([]);
  const [scansLoading, setScansLoading] = useState(false);

  // Scanners staff state
  const [scanners, setScanners] = useState([]);
  const [newScanner, setNewScanner] = useState({
    username: '',
    email: '',
    fullName: '',
    counterName: 'Main Food Counter',
    gateZone: 'ALL_ZONES',
    password: '',
  });
  const [scannerFeedback, setScannerFeedback] = useState('');

  // Audit logs state
  const [auditLogs, setAuditLogs] = useState([]);

  // Quick Google Sheet status
  const [sheetStatus, setSheetStatus] = useState({ loaded: false, sheetUrl: '' });
  const [quickSyncing, setQuickSyncing] = useState(false);
  const [quickSyncBanner, setQuickSyncBanner] = useState('');

  const loadHealth = useCallback(async () => {
    try {
      const res = await api.checkHealth();
      setDbHealth({
        checked: true,
        connected: Boolean(res?.database?.connected),
        dbName: res?.database?.dbName || 'festpass',
        staleBackend: !res?.database,
      });
    } catch {
      setDbHealth({ checked: true, connected: false, dbName: '', staleBackend: false });
    }
  }, []);

  const loadSheetStatus = useCallback(async () => {
    try {
      const res = await api.getGoogleSheetConfig();
      setSheetStatus({ loaded: true, sheetUrl: res.settings?.sheetUrl || '' });
    } catch {
      setSheetStatus({ loaded: true, sheetUrl: '' });
    }
  }, []);

  const loadRegistrations = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) setRegLoading(true);
      try {
        const data = await api.getAdminRegistrations({
          status: statusFilter,
          source: sourceFilter,
          event: eventFilter,
          search: searchQuery,
          limit: 100,
        });
        setRegistrations(data.items || []);
        if (data.stats) setStats(data.stats);
      } catch (err) {
        console.error(err);
      } finally {
        if (!silent) setRegLoading(false);
      }
    },
    [statusFilter, sourceFilter, eventFilter, searchQuery]
  );

  const loadScans = useCallback(async () => {
    setScansLoading(true);
    try {
      const data = await api.getAdminScans({
        result: scanResultFilter,
        search: scanSearch,
        dateFrom,
        dateTo,
        limit: 100,
      });
      setScans(data.items || []);
    } catch (err) {
      console.error(err);
    } finally {
      setScansLoading(false);
    }
  }, [scanResultFilter, scanSearch, dateFrom, dateTo]);

  const loadScanners = useCallback(async () => {
    try {
      const data = await api.getAdminScanners();
      setScanners(data.items || []);
    } catch (err) {
      console.error(err);
    }
  }, []);

  const loadAuditLogs = useCallback(async () => {
    try {
      const data = await api.getAdminAuditLogs();
      setAuditLogs(data.items || []);
    } catch (err) {
      console.error(err);
    }
  }, []);

  useEffect(() => {
    loadHealth();
    loadRegistrations();
    loadSheetStatus();
  }, [loadHealth, loadRegistrations, loadSheetStatus]);

  useEffect(() => {
    setSelectedIds([]);
  }, [statusFilter, sourceFilter, eventFilter, searchQuery]);

  useEffect(() => {
    if (activeTab === 'scans') loadScans();
    if (activeTab === 'scanners') loadScanners();
    if (activeTab === 'audit') loadAuditLogs();
    if (activeTab === 'registrations') loadSheetStatus();
  }, [activeTab, loadScans, loadScanners, loadAuditLogs, loadSheetStatus]);

  useEffect(() => {
    if (activeTab !== 'registrations' || selectedRegId) {
      return undefined;
    }

    let lastSheetSyncAt = 0;
    const syncAndRefresh = async ({ triggerSheet = false } = {}) => {
      if (triggerSheet && sheetStatus.sheetUrl && Date.now() - lastSheetSyncAt > 4000) {
        lastSheetSyncAt = Date.now();
        try {
          await api.syncGoogleSheetNow();
        } catch {
          // Ignore transient errors
        }
      }
      await loadRegistrations({ silent: true });
    };

    const timer = setInterval(() => {
      loadRegistrations({ silent: true });
    }, 6000);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        syncAndRefresh({ triggerSheet: true });
      }
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [activeTab, sheetStatus.sheetUrl, selectedRegId, loadRegistrations]);

  const handleQuickSheetSync = async () => {
    setQuickSyncing(true);
    setQuickSyncBanner('');
    try {
      const res = await api.syncGoogleSheetNow();
      setQuickSyncBanner(
        `Google Sheet synced: ${res.rowsImported} new PENDING imported, ${res.rowsSkipped} skipped.`
      );
      await loadRegistrations();
    } catch (err) {
      setQuickSyncBanner(err.message || 'Google Sheet sync failed.');
    } finally {
      setQuickSyncing(false);
    }
  };

  const handleQuickDelete = async (id) => {
    try {
      await api.deleteRegistration(id);
      setDeleteConfirmRow(null);
      await loadRegistrations();
    } catch (err) {
      alert(err.message || 'Delete failed.');
    }
  };

  const toggleSelectRow = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === registrations.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(registrations.map((r) => r.id));
    }
  };

  const handleBulkAction = async (action) => {
    if (selectedIds.length === 0) return;
    if (
      action === 'DELETE' &&
      !window.confirm(`Permanently delete ${selectedIds.length} selected registrations?`)
    ) {
      return;
    }

    setBulkBusy(true);
    setBulkFeedback('');
    try {
      const res = await api.bulkAdminRegistrations({
        ids: selectedIds,
        action,
      });
      setBulkFeedback(
        `Bulk ${action}: ${res.succeeded} succeeded${res.failed ? `, ${res.failed} skipped/failed` : ''}.`
      );
      setSelectedIds([]);
      await loadRegistrations();
    } catch (err) {
      setBulkFeedback(err.message || 'Bulk action failed.');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleCreateScanner = async (e) => {
    e.preventDefault();
    setScannerFeedback('');
    try {
      await api.createScannerStaff(newScanner);
      setNewScanner({
        username: '',
        email: '',
        fullName: '',
        counterName: 'Main Food Counter',
        gateZone: 'ALL_ZONES',
        password: '',
      });
      setScannerFeedback('Scanner staff account created successfully.');
      loadScanners();
    } catch (err) {
      setScannerFeedback(err.message || 'Could not create scanner account.');
    }
  };

  const toggleScannerActive = async (scanner) => {
    try {
      await api.updateScannerStaff(scanner.id, { isActive: !scanner.is_active });
      loadScanners();
    } catch (err) {
      alert(err.message || 'Failed to update scanner account.');
    }
  };

  const statCards = [
    {
      label: 'Total Registrations',
      value: stats.total_registrations,
      icon: Users,
      tone: 'bg-white border-emerald-100 text-[#172033]',
      iconBg: 'bg-[#DDF8EC] text-[#004D32]',
    },
    {
      label: 'Pending Review',
      value: stats.pending_registrations,
      icon: Clock,
      tone: 'bg-white border-amber-200 text-amber-950',
      iconBg: 'bg-amber-100 text-amber-700',
    },
    {
      label: 'Approved Passes',
      value: stats.approved_registrations,
      icon: CheckCircle2,
      tone: 'bg-white border-emerald-200 text-[#004D32]',
      iconBg: 'bg-[#DDF8EC] text-[#00845A]',
    },
    {
      label: 'Fest Gate Check-Ins',
      value: stats.total_fest_access_granted || 0,
      icon: ShieldCheck,
      tone: 'bg-[#0F172A] border-[#0F172A] text-white',
      iconBg: 'bg-indigo-500/25 text-amber-200',
    },
    {
      label: 'Food Collected',
      value: stats.total_successful_collections,
      icon: Utensils,
      tone: 'bg-[#004D32] border-[#004D32] text-white',
      iconBg: 'bg-white/15 text-[#DDF8EC]',
    },
    {
      label: 'Remaining Meals',
      value: stats.total_remaining_collections,
      icon: Utensils,
      tone: 'bg-[#00845A] border-[#00845A] text-white',
      iconBg: 'bg-white/15 text-white',
    },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-7 space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#172033] tracking-tight">
              FestPass Command Center
            </h1>
            {dbHealth.checked && (
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                  dbHealth.connected
                    ? 'bg-[#DDF8EC] border-emerald-300 text-[#004D32]'
                    : 'bg-red-50 border-red-200 text-red-700'
                }`}
              >
                <Database className="w-3 h-3" />
                {dbHealth.connected
                  ? `MongoDB Atlas Connected (${dbHealth.dbName})`
                  : dbHealth.staleBackend
                  ? 'Restart Backend Server (Old Process Active on :5000)'
                  : 'MongoDB Disconnected'}
              </span>
            )}
          </div>
          <p className="text-sm text-slate-600 mt-1">
            Signed in as <strong>{currentUser?.fullName}</strong> &middot; Verify students, manage
            QR lifecycle, inspect analytics, and audit scanners.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start">
          {sheetStatus.sheetUrl ? (
            <button
              type="button"
              disabled={quickSyncing}
              onClick={handleQuickSheetSync}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#00845A] hover:bg-[#004D32] disabled:opacity-60 text-xs font-extrabold text-white shadow-xs cursor-pointer"
            >
              <FileSpreadsheet className={`w-3.5 h-3.5 ${quickSyncing ? 'animate-pulse' : ''}`} />
              {quickSyncing ? 'Syncing Sheet...' : 'Sync Google Sheet'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setActiveTab('google-sheet')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#00845A] hover:bg-[#004D32] text-xs font-extrabold text-white shadow-xs cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Connect Google Sheet
            </button>
          )}

          <button
            type="button"
            onClick={async () => {
              loadHealth();
              if (activeTab === 'registrations' && sheetStatus.sheetUrl) {
                try {
                  await api.syncGoogleSheetNow();
                } catch {
                  // Ignore if sync is already running
                }
              }
              loadRegistrations();
              if (activeTab === 'scans') loadScans();
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-emerald-200 hover:bg-[#DDF8EC]/60 text-xs font-bold text-[#004D32] shadow-xs cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh Data
          </button>
        </div>
      </div>

      {quickSyncBanner && (
        <div className="rounded-2xl bg-[#DDF8EC] border border-emerald-300 px-4 py-3 text-xs font-bold text-[#004D32]">
          {quickSyncBanner}
        </div>
      )}

      {sheetStatus.loaded && !sheetStatus.sheetUrl && activeTab === 'registrations' && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-amber-950">
            <strong>Waiting for Google Form responses?</strong> Your linked Google Sheet URL is not
            connected yet. Paste your Google Sheet link once to import responses automatically.
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('google-sheet')}
            className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold shrink-0 cursor-pointer"
          >
            Setup Google Sheet Sync
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className={`rounded-2xl border p-4 shadow-xs flex flex-col justify-between ${card.tone}`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className={`w-8 h-8 rounded-xl flex items-center justify-center ${card.iconBg}`}>
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-extrabold">{card.value}</div>
                <div className="text-[11px] font-semibold opacity-80 mt-0.5">{card.label}</div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Section Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-emerald-900/10 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('registrations')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer transition ${
            activeTab === 'registrations'
              ? 'bg-[#004D32] text-white shadow-sm'
              : 'bg-white text-slate-600 hover:bg-emerald-50 border border-slate-200'
          }`}
        >
          <Users className="w-4 h-4" />
          Registrations ({stats.total_registrations})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('analytics')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer transition ${
            activeTab === 'analytics'
              ? 'bg-[#004D32] text-white shadow-sm'
              : 'bg-white text-slate-600 hover:bg-emerald-50 border border-slate-200'
          }`}
        >
          <BarChart3 className="w-4 h-4" />
          Analytics
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('scans')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer transition ${
            activeTab === 'scans'
              ? 'bg-[#004D32] text-white shadow-sm'
              : 'bg-white text-slate-600 hover:bg-emerald-50 border border-slate-200'
          }`}
        >
          <History className="w-4 h-4" />
          Food Scan History
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('fest-access')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer transition ${
            activeTab === 'fest-access'
              ? 'bg-[#0F172A] text-white shadow-sm'
              : 'bg-white text-[#0F172A] hover:bg-indigo-50 border border-slate-200'
          }`}
        >
          <ShieldCheck className="w-4 h-4" />
          Fest Access History
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('scanners')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer transition ${
            activeTab === 'scanners'
              ? 'bg-[#004D32] text-white shadow-sm'
              : 'bg-white text-slate-600 hover:bg-emerald-50 border border-slate-200'
          }`}
        >
          <UserPlus className="w-4 h-4" />
          Scanner Staff
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('google-sheet')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer transition ${
            activeTab === 'google-sheet'
              ? 'bg-[#00845A] text-white shadow-sm'
              : 'bg-white text-[#004D32] hover:bg-emerald-50 border border-emerald-200'
          }`}
        >
          <FileSpreadsheet className="w-4 h-4" />
          Google Sheet Sync
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('email-settings')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer transition ${
            activeTab === 'email-settings'
              ? 'bg-[#00845A] text-white shadow-sm'
              : 'bg-white text-[#004D32] hover:bg-emerald-50 border border-emerald-200'
          }`}
        >
          <Mail className="w-4 h-4" />
          Email Settings
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('audit')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer transition ${
            activeTab === 'audit'
              ? 'bg-[#004D32] text-white shadow-sm'
              : 'bg-white text-slate-600 hover:bg-emerald-50 border border-slate-200'
          }`}
        >
          <Shield className="w-4 h-4" />
          Audit Logs
        </button>
      </div>

      {/* TAB 1: REGISTRATIONS */}
      {activeTab === 'registrations' && (
        <div className="bg-white rounded-3xl border border-emerald-900/10 shadow-sm overflow-hidden animate-fade-up">
          <div className="p-5 border-b border-slate-100 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              {/* Status Filter Pills */}
              <div className="flex flex-wrap gap-1.5">
                {STATUS_TABS.map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setStatusFilter(tab)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer transition ${
                      statusFilter === tab
                        ? 'bg-[#00845A] text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-emerald-50 hover:text-[#004D32]'
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>

              {/* Export Buttons */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    api.downloadRegistrationsReport(
                      { status: statusFilter, source: sourceFilter, event: eventFilter, search: searchQuery },
                      'csv'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#DDF8EC] hover:bg-emerald-200 text-[#004D32] text-xs font-extrabold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export CSV
                </button>
                <button
                  type="button"
                  onClick={() =>
                    api.downloadRegistrationsReport(
                      { status: statusFilter, source: sourceFilter, event: eventFilter, search: searchQuery },
                      'xlsx'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#004D32] hover:bg-[#00845A] text-white text-xs font-extrabold cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Export Excel
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <div className="relative md:col-span-2">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by name, Reg ID, email, roll no, or college..."
                  className="w-full rounded-xl border border-slate-200 pl-10 pr-4 py-2 text-xs focus:outline-none focus:border-[#00845A] focus:ring-2 focus:ring-[#DDF8EC]"
                />
              </div>

              <select
                value={sourceFilter}
                onChange={(e) => setSourceFilter(e.target.value)}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700"
              >
                {SOURCE_FILTERS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>

              <select
                value={eventFilter}
                onChange={(e) => setEventFilter(e.target.value)}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700"
              >
                <option value="ALL">All Events</option>
                {FEST_EVENTS.map((ev) => (
                  <option key={ev} value={ev}>
                    {ev}
                  </option>
                ))}
              </select>
            </div>

            {/* Bulk Action Bar */}
            {(selectedIds.length > 0 || bulkFeedback) && (
              <div className="rounded-2xl bg-[#F4FAF7] border border-emerald-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs font-bold text-[#004D32] flex items-center gap-2">
                  <CheckSquare className="w-4 h-4 text-[#00845A]" />
                  {selectedIds.length > 0
                    ? `${selectedIds.length} registration(s) selected`
                    : bulkFeedback}
                </div>

                {selectedIds.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => handleBulkAction('APPROVE')}
                      className="px-3.5 py-1.5 rounded-xl bg-[#00845A] hover:bg-[#004D32] text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
                    >
                      Bulk Approve
                    </button>
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => handleBulkAction('REJECT')}
                      className="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
                    >
                      Bulk Reject
                    </button>
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => handleBulkAction('DELETE')}
                      className="px-3.5 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
                    >
                      Bulk Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedIds([])}
                      className="px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {regLoading ? (
            <div className="p-12 text-center text-sm text-slate-500">
              Loading registrations from MongoDB...
            </div>
          ) : registrations.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-500">
              No registrations match your current filter.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F4FAF7] text-slate-500 font-bold uppercase tracking-wider">
                  <tr>
                    <th className="px-4 py-3 w-10">
                      <input
                        type="checkbox"
                        checked={
                          registrations.length > 0 && selectedIds.length === registrations.length
                        }
                        onChange={toggleSelectAll}
                        className="accent-[#00845A] w-4 h-4 cursor-pointer"
                        aria-label="Select all rows"
                      />
                    </th>
                    <th className="px-4 py-3">Reg ID</th>
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Course &amp; College</th>
                    <th className="px-4 py-3">Contact</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Food / Gate</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {registrations.map((row) => {
                    const isSelected = selectedIds.includes(row.id);
                    return (
                      <tr
                        key={row.id}
                        className={`transition ${
                          isSelected ? 'bg-emerald-50/70' : 'hover:bg-emerald-50/30'
                        }`}
                      >
                        <td className="px-4 py-3.5">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSelectRow(row.id)}
                            className="accent-[#00845A] w-4 h-4 cursor-pointer"
                            aria-label={`Select ${row.full_name}`}
                          />
                        </td>
                        <td className="px-4 py-3.5 font-mono font-extrabold text-[#004D32]">
                          <div>{row.registration_code}</div>
                          <span
                            className={`inline-block mt-1 px-2 py-0.5 rounded-md text-[10px] font-bold font-sans ${
                              row.source === 'GOOGLE_SHEET_SYNC' ||
                              row.source === 'GOOGLE_FORM_WEBHOOK'
                                ? 'bg-emerald-50 text-[#00845A] border border-emerald-200'
                                : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            {row.source === 'GOOGLE_SHEET_SYNC'
                              ? 'Google Sheet'
                              : row.source === 'GOOGLE_FORM_WEBHOOK'
                              ? 'Google Form'
                              : 'Website'}
                          </span>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="font-bold text-[#172033]">{row.full_name}</div>
                          <div className="text-[11px] text-slate-500">
                            {row.registration_type} &middot; Roll: {row.roll_number}
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="font-semibold text-[#172033]">
                            {row.course} ({row.year_of_study})
                          </div>
                          <div className="text-[11px] text-slate-500 max-w-xs truncate">
                            {row.college_name}
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="text-[#172033]">{row.email}</div>
                          <div className="text-[11px] text-slate-500">{row.mobile_number}</div>
                        </td>
                        <td className="px-4 py-3.5">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${
                              row.status === 'APPROVED'
                                ? 'bg-[#DDF8EC] text-[#004D32]'
                                : row.status === 'REJECTED'
                                ? 'bg-red-100 text-red-700'
                                : 'bg-amber-100 text-amber-900'
                            }`}
                          >
                            {row.status}
                          </span>
                        </td>
                        <td className="px-4 py-3.5">
                          {row.qr_code_id ? (
                            <div className="space-y-1">
                              <div
                                className={`font-bold ${
                                  row.qr_status === 'REVOKED'
                                    ? 'text-red-600'
                                    : row.scan_count >= row.max_scans
                                    ? 'text-amber-700'
                                    : 'text-[#00845A]'
                                }`}
                              >
                                {row.qr_status === 'REVOKED'
                                  ? 'REVOKED'
                                  : `${row.scan_count}/${row.max_scans} meals`}
                              </div>
                              <div className="text-[10px] font-bold text-slate-500">
                                Gate: {row.fest_access_granted ? 'Checked In' : 'Pending'}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-400">Not issued</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setSelectedRegId(row.id)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#004D32] hover:bg-[#00845A] text-white font-bold cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              {row.status === 'PENDING' ? 'Review' : 'Details'}
                            </button>

                            {deleteConfirmRow === row.id ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleQuickDelete(row.id)}
                                  className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white font-bold cursor-pointer"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteConfirmRow(null)}
                                  className="px-2 py-1.5 rounded-lg bg-slate-100 text-slate-600 font-semibold cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setDeleteConfirmRow(row.id)}
                                className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                                title="Delete registration"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: ANALYTICS */}
      {activeTab === 'analytics' && <AnalyticsPanel />}

      {/* TAB 3: SCAN HISTORY & REPORTS */}
      {activeTab === 'scans' && (
        <div className="bg-white rounded-3xl border border-emerald-900/10 shadow-sm overflow-hidden animate-fade-up">
          <div className="p-5 border-b border-slate-100 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                {['ALL', 'SUCCESS', 'INVALID', 'LIMIT_REACHED'].map((resType) => (
                  <button
                    key={resType}
                    type="button"
                    onClick={() => setScanResultFilter(resType)}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold cursor-pointer ${
                      scanResultFilter === resType
                        ? 'bg-[#004D32] text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-emerald-50'
                    }`}
                  >
                    {resType}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    api.downloadScanReport(
                      { result: scanResultFilter, search: scanSearch, dateFrom, dateTo },
                      'csv'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#DDF8EC] hover:bg-emerald-200 text-[#004D32] text-xs font-extrabold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export CSV
                </button>
                <button
                  type="button"
                  onClick={() =>
                    api.downloadScanReport(
                      { result: scanResultFilter, search: scanSearch, dateFrom, dateTo },
                      'xlsx'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#00845A] hover:bg-[#004D32] text-white text-xs font-extrabold cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Export Excel (.xlsx)
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={scanSearch}
                  onChange={(e) => setScanSearch(e.target.value)}
                  placeholder="Search by Reg No or student name..."
                  className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2 text-xs"
                />
              </div>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                title="From Date"
              />
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                title="To Date"
              />
            </div>
          </div>

          {scansLoading ? (
            <div className="p-10 text-center text-sm text-slate-500">Loading scan logs...</div>
          ) : scans.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No scan attempts match the selected filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F4FAF7] text-slate-500 font-bold uppercase tracking-wider">
                  <tr>
                    <th className="px-3 py-3">Date &amp; Time</th>
                    <th className="px-3 py-3">Reg ID</th>
                    <th className="px-3 py-3">Student</th>
                    <th className="px-3 py-3">QR Ref</th>
                    <th className="px-3 py-3">Scanner Staff</th>
                    <th className="px-3 py-3">Device</th>
                    <th className="px-3 py-3">Result</th>
                    <th className="px-3 py-3">Scan #</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {scans.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/60">
                      <td className="px-3 py-3 whitespace-nowrap text-slate-600">
                        {new Date(s.scanned_at).toLocaleString()}
                      </td>
                      <td className="px-3 py-3 font-mono font-bold text-[#004D32]">
                        {s.registration_code || '—'}
                      </td>
                      <td className="px-3 py-3 font-semibold text-[#172033]">
                        {s.student_name || 'Unregistered QR'}
                      </td>
                      <td
                        className="px-3 py-3 font-mono text-[11px] text-slate-500 max-w-[125px] truncate"
                        title={s.qr_token_ref}
                      >
                        {s.qr_token_ref}
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-semibold">{s.scanner_username || '—'}</div>
                        <div className="text-[11px] text-slate-400">{s.counter_name || ''}</div>
                      </td>
                      <td
                        className="px-3 py-3 max-w-[130px] truncate text-slate-500"
                        title={s.device_info || ''}
                      >
                        {s.device_info || '—'}
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${
                            s.scan_result === 'SUCCESS'
                              ? 'bg-[#DDF8EC] text-[#004D32]'
                              : 'bg-red-100 text-red-700'
                          }`}
                        >
                          {s.scan_result}
                        </span>
                      </td>
                      <td className="px-3 py-3 font-bold whitespace-nowrap">
                        {s.scan_number ? `${s.scan_number}/3` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: FEST ACCESS HISTORY */}
      {activeTab === 'fest-access' && <FestAccessHistoryPanel />}

      {/* TAB 5: SCANNER STAFF */}
      {activeTab === 'scanners' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 animate-fade-up">
          <form
            onSubmit={handleCreateScanner}
            className="bg-white rounded-3xl border border-emerald-900/10 p-6 shadow-sm space-y-4 self-start"
          >
            <h2 className="text-base font-extrabold text-[#172033]">
              Add Food Counter / Gate Scanner Staff
            </h2>
            {scannerFeedback && (
              <div className="p-3 rounded-xl bg-[#DDF8EC] text-[#004D32] text-xs font-bold">
                {scannerFeedback}
              </div>
            )}
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Full Name</label>
              <input
                type="text"
                required
                value={newScanner.fullName}
                onChange={(e) => setNewScanner({ ...newScanner, fullName: e.target.value })}
                placeholder="e.g. Amit Kumar"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Username</label>
              <input
                type="text"
                required
                value={newScanner.username}
                onChange={(e) => setNewScanner({ ...newScanner, username: e.target.value })}
                placeholder="e.g. counter2"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Email</label>
              <input
                type="email"
                required
                value={newScanner.email}
                onChange={(e) => setNewScanner({ ...newScanner, email: e.target.value })}
                placeholder="counter2@festpass.edu"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                Counter / Gate Location
              </label>
              <input
                type="text"
                required
                value={newScanner.counterName}
                onChange={(e) => setNewScanner({ ...newScanner, counterName: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Assigned Zone</label>
              <select
                value={newScanner.gateZone}
                onChange={(e) => setNewScanner({ ...newScanner, gateZone: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              >
                <option value="ALL_ZONES">All Zones (Food + Entry Gate)</option>
                <option value="FOOD_COURT">Food Court Only</option>
                <option value="ENTRY_GATE">Entry Gate Only</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                Password (min 8 chars)
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={newScanner.password}
                onChange={(e) => setNewScanner({ ...newScanner, password: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[#00845A] hover:bg-[#004D32] text-white text-xs font-bold cursor-pointer"
            >
              Create Scanner Account
            </button>
          </form>

          <div className="lg:col-span-2 bg-white rounded-3xl border border-emerald-900/10 shadow-sm overflow-hidden">
            <div className="p-5 border-b border-slate-100 font-extrabold text-sm text-[#172033]">
              Authorized Food Counter &amp; Gate Operators
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F4FAF7] text-slate-500 font-bold">
                  <tr>
                    <th className="px-4 py-3">Staff</th>
                    <th className="px-4 py-3">Username</th>
                    <th className="px-4 py-3">Counter &amp; Zone</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {scanners.map((sc) => (
                    <tr key={sc.id}>
                      <td className="px-4 py-3">
                        <div className="font-bold text-[#172033]">{sc.full_name}</div>
                        <div className="text-[11px] text-slate-500">{sc.email}</div>
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold">{sc.username}</td>
                      <td className="px-4 py-3">
                        <div className="font-semibold">{sc.counter_name}</div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          {sc.gate_zone || 'ALL_ZONES'}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                            sc.is_active
                              ? 'bg-[#DDF8EC] text-[#004D32]'
                              : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {sc.is_active ? 'ACTIVE' : 'DISABLED'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => toggleScannerActive(sc)}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 font-bold cursor-pointer"
                        >
                          {sc.is_active ? 'Disable' : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: GOOGLE SHEET SYNC */}
      {activeTab === 'google-sheet' && (
        <GoogleSheetSyncPanel onSyncCompleted={loadRegistrations} />
      )}

      {/* TAB 7: EMAIL SETTINGS */}
      {activeTab === 'email-settings' && <EmailSettingsPanel />}

      {/* TAB 8: ADMIN AUDIT LOGS */}
      {activeTab === 'audit' && (
        <div className="bg-white rounded-3xl border border-emerald-900/10 shadow-sm overflow-hidden animate-fade-up">
          <div className="p-5 border-b border-slate-100 font-extrabold text-sm text-[#172033]">
            Admin Security Audit Trail
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F4FAF7] text-slate-500 font-bold">
                <tr>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Admin</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Target</th>
                  <th className="px-4 py-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-500">
                      {new Date(log.created_at).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 font-semibold">{log.admin_email}</td>
                    <td className="px-4 py-3 font-mono font-bold text-[#004D32]">{log.action}</td>
                    <td className="px-4 py-3 font-mono">{log.target_id || '—'}</td>
                    <td className="px-4 py-3 text-slate-500 max-w-md truncate">
                      {JSON.stringify(log.details)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Detail Modal */}
      {selectedRegId && (
        <RegistrationDetailModal
          registrationId={selectedRegId}
          onClose={() => setSelectedRegId(null)}
          onChanged={loadRegistrations}
        />
      )}
    </div>
  );
}
