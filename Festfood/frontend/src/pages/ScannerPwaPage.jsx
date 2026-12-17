import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  Camera,
  CameraOff,
  Flashlight,
  CheckCircle2,
  XCircle,
  AlertOctagon,
  RotateCcw,
  Utensils,
  History,
  Keyboard,
  Settings,
  Wifi,
  ShieldCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { api, getApiBase, getStoredUser, setCustomApiBase } from '../lib/api';

const QR_READER_ELEMENT_ID = 'festpass-qr-reader';

function playScanTone(kind = 'success') {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (kind === 'success') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(784, ctx.currentTime);
      osc.frequency.setValueAtTime(1046, ctx.currentTime + 0.08);
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
      osc.start();
      osc.stop(ctx.currentTime + 0.25);
    } else {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(220, ctx.currentTime);
      osc.frequency.setValueAtTime(160, ctx.currentTime + 0.12);
      gain.gain.setValueAtTime(0.1, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3);
      osc.start();
      osc.stop(ctx.currentTime + 0.3);
    }
  } catch {
    // Ignore audio context restriction errors
  }
}

export default function ScannerPwaPage() {
  const user = getStoredUser();
  const scannerRef = useRef(null);
  const processingRef = useRef(false);

  const [scanMode, setScanMode] = useState(
    user?.gateZone === 'ENTRY_GATE' ? 'fest-access' : 'food'
  ); // 'food' | 'fest-access'
  const [soundEnabled, setSoundEnabled] = useState(true);

  const [scanning, setScanning] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);

  const [scanResult, setScanResult] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [manualToken, setManualToken] = useState('');
  const [showManualInput, setShowManualInput] = useState(false);
  const [recentFoodScans, setRecentFoodScans] = useState([]);
  const [recentFestLogs, setRecentFestLogs] = useState([]);

  const [showServerSettings, setShowServerSettings] = useState(false);
  const [serverUrlInput, setServerUrlInput] = useState(getApiBase());
  const [checkingServer, setCheckingServer] = useState(false);
  const [serverStatus, setServerStatus] = useState(null);

  const loadHistory = async () => {
    try {
      const [foodRes, festRes] = await Promise.all([
        api.getScannerHistory(),
        api.getScannerFestAccessHistory(),
      ]);
      setRecentFoodScans(foodRes.items || []);
      setRecentFestLogs(festRes.items || []);
    } catch {
      // Non-fatal
    }
  };

  useEffect(() => {
    loadHistory();
    return () => {
      if (scannerRef.current) {
        scannerRef.current
          .stop()
          .then(() => scannerRef.current?.clear())
          .catch(() => {});
      }
    };
  }, []);

  const detectTorchCapability = () => {
    try {
      const container = document.getElementById(QR_READER_ELEMENT_ID);
      const video = container?.querySelector('video');
      const track = video?.srcObject?.getVideoTracks?.()[0];
      const capabilities = track?.getCapabilities?.();
      setTorchSupported(Boolean(capabilities && 'torch' in capabilities));
    } catch {
      setTorchSupported(false);
    }
  };

  const stopScanner = async () => {
    setTorchOn(false);
    setTorchSupported(false);
    if (scannerRef.current) {
      try {
        await scannerRef.current.stop();
        scannerRef.current.clear();
      } catch {
        // Already stopped
      }
      scannerRef.current = null;
    }
    setScanning(false);
  };

  const getDeviceLabel = () =>
    `${navigator.platform || 'Android'} · ${user?.counterName || 'Scanner App'}`;

  const processQrPayload = async (rawToken) => {
    if (processingRef.current || !rawToken) return;
    processingRef.current = true;
    setSubmitting(true);

    await stopScanner();

    const cleanedToken = String(rawToken).trim();
    const deviceInfo = getDeviceLabel();

    try {
      let res;
      if (scanMode === 'fest-access') {
        res = await api.inspectFestAccessQr({
          qrToken: cleanedToken,
          deviceInfo,
        });
      } else {
        const idempotencyKey =
          typeof crypto !== 'undefined' && crypto.randomUUID
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random()}`;

        res = await api.scanFoodQr({
          qrToken: cleanedToken,
          deviceInfo,
          idempotencyKey,
        });
      }

      if (soundEnabled) {
        playScanTone(
          res.outcome === 'SUCCESS' ||
            res.outcome === 'READY_FOR_ACCESS' ||
            res.outcome === 'ACCESS_GRANTED'
            ? 'success'
            : 'error'
        );
      }

      setScanResult(res);
      loadHistory();
    } catch (err) {
      if (soundEnabled) playScanTone('error');
      if (err.isNetworkError) {
        setScanResult({
          outcome: 'NETWORK_ERROR',
          message: 'SERVER UNREACHABLE',
          reason: err.message || 'Check your internet connection and Server API URL.',
        });
      } else if (err.status === 401) {
        setScanResult({
          outcome: 'SESSION_EXPIRED',
          message: 'SESSION EXPIRED',
          reason: 'Please sign out and log in again to continue scanning.',
        });
      } else {
        setScanResult({
          outcome: 'INVALID',
          message: 'INVALID QR CODE',
          reason: err.message || 'Verification request failed.',
        });
      }
    } finally {
      setSubmitting(false);
      processingRef.current = false;
    }
  };

  const handleGrantFestAccess = async () => {
    if (!scanResult?.qrToken) return;
    setSubmitting(true);
    try {
      const res = await api.grantFestAccessQr({
        qrToken: scanResult.qrToken,
        deviceInfo: getDeviceLabel(),
      });
      if (soundEnabled) {
        playScanTone(res.outcome === 'ACCESS_GRANTED' ? 'success' : 'error');
      }
      setScanResult(res);
      loadHistory();
    } catch (err) {
      if (soundEnabled) playScanTone('error');
      setScanResult({
        outcome: 'INVALID',
        message: 'ACCESS GRANT FAILED',
        reason: err.message || 'Could not grant Fest Access.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const startScanner = async () => {
    setCameraError('');
    setScanResult(null);
    processingRef.current = false;

    const qrConfig = {
      fps: 10,
      qrbox: { width: 240, height: 240 },
      aspectRatio: 1.0,
    };

    try {
      await stopScanner();
      const html5Qr = new Html5Qrcode(QR_READER_ELEMENT_ID);
      scannerRef.current = html5Qr;

      try {
        await html5Qr.start(
          { facingMode: 'environment' },
          qrConfig,
          (decodedText) => {
            processQrPayload(decodedText);
          },
          () => {}
        );
      } catch (primaryErr) {
        const isPermissionDenied =
          primaryErr?.message?.includes('Permission') || primaryErr?.name === 'NotAllowedError';
        if (isPermissionDenied) {
          throw primaryErr;
        }

        const cameras = await Html5Qrcode.getCameras();
        if (!cameras || cameras.length === 0) {
          throw primaryErr;
        }
        const preferred =
          cameras.find((c) => /back|rear|environment/i.test(c.label || '')) ||
          cameras[cameras.length - 1];

        await html5Qr.start(
          preferred.id,
          qrConfig,
          (decodedText) => {
            processQrPayload(decodedText);
          },
          () => {}
        );
      }

      setScanning(true);
      setTimeout(detectTorchCapability, 400);
    } catch (err) {
      setScanning(false);
      setCameraError(
        err?.message?.includes('Permission') || err?.name === 'NotAllowedError'
          ? 'Camera permission denied. Please enable camera access in app/browser settings and retry.'
          : 'Could not start rear camera. Check camera permissions or use HTTPS/Android APK.'
      );
    }
  };

  const toggleTorch = async () => {
    try {
      const container = document.getElementById(QR_READER_ELEMENT_ID);
      const video = container?.querySelector('video');
      const track = video?.srcObject?.getVideoTracks?.()[0];
      if (!track) return;
      const nextState = !torchOn;
      await track.applyConstraints({ advanced: [{ torch: nextState }] });
      setTorchOn(nextState);
    } catch {
      setTorchSupported(false);
    }
  };

  const handleManualSubmit = (e) => {
    e.preventDefault();
    if (!manualToken.trim()) return;
    processQrPayload(manualToken);
    setManualToken('');
  };

  const handleSaveServerUrl = (e) => {
    e.preventDefault();
    setCustomApiBase(serverUrlInput);
    const active = getApiBase();
    setServerUrlInput(active);
    setServerStatus({
      ok: true,
      message: `Saved active backend URL: ${active || window.location.origin}`,
    });
  };

  const handleResetServerUrl = () => {
    setCustomApiBase('');
    const active = getApiBase();
    setServerUrlInput(active);
    setServerStatus({
      ok: true,
      message: `Reset to default server URL: ${active || window.location.origin}`,
    });
  };

  const handleTestConnection = async () => {
    setCheckingServer(true);
    setServerStatus(null);
    setCustomApiBase(serverUrlInput);
    const active = getApiBase();
    setServerUrlInput(active);
    try {
      const res = await api.checkHealth();
      setServerStatus({
        ok: true,
        message: `Connected to ${res?.service || 'FestPass Backend'} at ${active || window.location.origin}`,
      });
      loadHistory();
    } catch (err) {
      setServerStatus({
        ok: false,
        message: err.message || 'Unable to connect to backend server.',
      });
    } finally {
      setCheckingServer(false);
    }
  };

  const isSuccessResult =
    scanResult?.outcome === 'SUCCESS' || scanResult?.outcome === 'ACCESS_GRANTED';
  const isReadyForAccess = scanResult?.outcome === 'READY_FOR_ACCESS';
  const isLimitOrAlready =
    scanResult?.outcome === 'LIMIT_REACHED' || scanResult?.outcome === 'ALREADY_ACCESSED';
  const isConnectionIssue =
    scanResult?.outcome === 'NETWORK_ERROR' || scanResult?.outcome === 'SESSION_EXPIRED';

  return (
    <div className="max-w-lg mx-auto px-4 py-5 space-y-4">
      {/* Staff Banner */}
      <div
        className={`rounded-3xl p-5 text-white shadow-lg transition-colors ${
          scanMode === 'fest-access'
            ? 'bg-gradient-to-br from-[#0F172A] to-[#4338CA]'
            : 'bg-gradient-to-br from-[#004D32] to-[#00845A]'
        }`}
      >
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-emerald-200 font-bold">
              {scanMode === 'fest-access'
                ? 'Entry Gate Check-In · 1 Fest Access'
                : 'Food Counter Scanner · Max 3 Scans / Pass'}
            </div>
            <h1 className="text-xl font-extrabold mt-0.5">
              {user?.counterName || 'FestPass Scanner'}
            </h1>
            <p className="text-xs text-white/85 mt-0.5">
              Operator: <strong>{user?.fullName}</strong> ({user?.username})
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSoundEnabled((v) => !v)}
              className="w-10 h-10 rounded-2xl bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
              title={soundEnabled ? 'Mute scan sound' : 'Enable scan sound'}
            >
              {soundEnabled ? (
                <Volume2 className="w-5 h-5 text-white" />
              ) : (
                <VolumeX className="w-5 h-5 text-white/70" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setShowServerSettings((v) => !v)}
              className="w-10 h-10 rounded-2xl bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
              title="Backend Server URL Settings"
            >
              <Settings className="w-5 h-5 text-white" />
            </button>
          </div>
        </div>

        {/* Mode Switcher */}
        <div className="mt-4 grid grid-cols-2 gap-2 p-1 rounded-2xl bg-black/20">
          <button
            type="button"
            onClick={() => {
              setScanMode('food');
              setScanResult(null);
            }}
            className={`flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-extrabold cursor-pointer transition ${
              scanMode === 'food'
                ? 'bg-white text-[#004D32] shadow-sm'
                : 'text-white/80 hover:text-white'
            }`}
          >
            <Utensils className="w-3.5 h-3.5" />
            Food Counter (3x)
          </button>
          <button
            type="button"
            onClick={() => {
              setScanMode('fest-access');
              setScanResult(null);
            }}
            className={`flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-extrabold cursor-pointer transition ${
              scanMode === 'fest-access'
                ? 'bg-white text-[#0F172A] shadow-sm'
                : 'text-white/80 hover:text-white'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Fest Entry Gate (1x)
          </button>
        </div>
      </div>

      {/* Server URL Configuration for APK */}
      {showServerSettings && (
        <form
          onSubmit={handleSaveServerUrl}
          className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <label className="block text-xs font-bold text-[#172033]">
              Backend Server URL
            </label>
            <button
              type="button"
              onClick={handleResetServerUrl}
              className="text-[11px] font-semibold text-[#00845A] hover:underline cursor-pointer"
            >
              Reset to Default
            </button>
          </div>
          <div className="flex gap-2">
            <input
              type="url"
              value={serverUrlInput}
              onChange={(e) => setServerUrlInput(e.target.value)}
              placeholder="https://your-festpass-api.com"
              className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[#0F172A] text-white text-xs font-bold cursor-pointer"
            >
              Save
            </button>
          </div>
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={checkingServer}
              onClick={handleTestConnection}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 disabled:opacity-60 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              <Wifi className="w-3.5 h-3.5 text-[#00845A]" />
              {checkingServer ? 'Testing...' : 'Test Connection'}
            </button>
            <span className="text-[11px] font-mono text-slate-400 truncate max-w-[180px]">
              {getApiBase() || 'Same Origin'}
            </span>
          </div>
          {serverStatus && (
            <div
              className={`rounded-xl px-3 py-2 text-xs font-medium ${
                serverStatus.ok
                  ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border border-red-200 text-red-800'
              }`}
            >
              {serverStatus.message}
            </div>
          )}
        </form>
      )}

      {/* Scan Result Overlay Card */}
      {scanResult && (
        <div
          className={`rounded-3xl p-6 text-white shadow-2xl transition-all animate-fade-up ${
            isSuccessResult
              ? 'bg-gradient-to-br from-[#004D32] to-[#00845A]'
              : isReadyForAccess
              ? 'bg-gradient-to-br from-[#0F172A] to-[#4338CA]'
              : isLimitOrAlready || isConnectionIssue
              ? 'bg-gradient-to-br from-amber-600 to-orange-600'
              : 'bg-gradient-to-br from-rose-700 to-red-600'
          }`}
        >
          <div className="flex flex-col items-center text-center">
            {isSuccessResult || isReadyForAccess ? (
              <div className="w-16 h-16 rounded-full bg-white/20 flex items-center justify-center mb-3">
                <CheckCircle2 className="w-10 h-10 text-[#DDF8EC]" />
              </div>
            ) : isLimitOrAlready || isConnectionIssue ? (
              <div className="w-16 h-16 rounded-full bg-white/20 flex items-center justify-center mb-3">
                <AlertOctagon className="w-10 h-10 text-white" />
              </div>
            ) : (
              <div className="w-16 h-16 rounded-full bg-white/20 flex items-center justify-center mb-3">
                <XCircle className="w-10 h-10 text-white" />
              </div>
            )}

            <h2 className="text-2xl font-extrabold tracking-tight">{scanResult.message}</h2>
            {scanResult.reason && (
              <p className="text-sm opacity-95 mt-1">{scanResult.reason}</p>
            )}

            {scanResult.student && (
              <div className="w-full mt-5 rounded-2xl bg-black/25 border border-white/20 p-4 text-left space-y-2 text-sm">
                <div className="flex justify-between gap-2">
                  <span className="opacity-75">Student:</span>
                  <strong className="text-right">{scanResult.student.fullName}</strong>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="opacity-75">Registration ID:</span>
                  <strong className="font-mono">{scanResult.student.registrationCode}</strong>
                </div>
                {scanResult.student.course && (
                  <div className="flex justify-between gap-2">
                    <span className="opacity-75">Course:</span>
                    <strong className="text-right">{scanResult.student.course}</strong>
                  </div>
                )}
                <div className="flex justify-between gap-2">
                  <span className="opacity-75">College:</span>
                  <strong className="text-right">{scanResult.student.collegeName}</strong>
                </div>

                {scanResult.outcome === 'SUCCESS' && (
                  <>
                    <div className="h-[1px] bg-white/20 my-2" />
                    <div className="flex justify-between items-center">
                      <span className="opacity-80">Scan Number:</span>
                      <span className="px-3 py-1 rounded-full bg-white text-[#004D32] font-extrabold text-xs">
                        {scanResult.scanNumber} / {scanResult.maxScans}
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="opacity-80">Remaining Scans:</span>
                      <strong className="text-[#DDF8EC]">
                        {scanResult.remainingScans}{' '}
                        {scanResult.remainingScans === 1 ? 'scan' : 'scans'} remaining
                      </strong>
                    </div>
                  </>
                )}
              </div>
            )}

            {isReadyForAccess && (
              <button
                type="button"
                disabled={submitting}
                onClick={handleGrantFestAccess}
                className="mt-4 w-full py-3.5 rounded-2xl bg-amber-300 hover:bg-amber-200 text-[#0F172A] font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" />
                {submitting ? 'Granting Entry...' : 'Confirm & Grant 1 Fest Access'}
              </button>
            )}

            {scanResult.outcome === 'NETWORK_ERROR' && (
              <button
                type="button"
                onClick={() => setShowServerSettings(true)}
                className="mt-4 w-full py-2.5 rounded-xl bg-white/20 hover:bg-white/30 text-white text-xs font-bold cursor-pointer"
              >
                Open Server URL Settings
              </button>
            )}

            <button
              type="button"
              onClick={startScanner}
              className="mt-3 w-full py-3.5 rounded-2xl bg-white text-[#172033] hover:bg-emerald-50 font-extrabold text-sm flex items-center justify-center gap-2 shadow-md cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Scan Next Pass
            </button>
          </div>
        </div>
      )}

      {/* Camera Scanner Container */}
      {!scanResult && (
        <div className="bg-white rounded-3xl border border-emerald-900/10 shadow-lg p-5 space-y-4">
          {cameraError && (
            <div className="rounded-2xl bg-red-50 border border-red-200 p-3.5 text-xs font-medium text-red-800">
              {cameraError}
            </div>
          )}

          <div className="relative rounded-2xl overflow-hidden bg-slate-950 min-h-[290px] flex items-center justify-center">
            <div id={QR_READER_ELEMENT_ID} className="w-full" />
            {!scanning && !submitting && (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center text-white">
                <div className="w-14 h-14 rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center mb-3">
                  <Camera className="w-7 h-7 text-[#DDF8EC]" />
                </div>
                <div className="text-sm font-bold">
                  {scanMode === 'fest-access'
                    ? 'Ready for Fest Gate Entry Scan'
                    : 'Ready to Scan Food Pass QR'}
                </div>
                <p className="text-xs text-slate-300 mt-1 max-w-xs">
                  Tap Start Scanning below to open your rear camera and scan the student&apos;s
                  FestPass QR code.
                </p>
              </div>
            )}
            {submitting && (
              <div className="absolute inset-0 bg-slate-950/80 flex flex-col items-center justify-center text-white">
                <div className="w-10 h-10 rounded-full border-4 border-emerald-200 border-t-[#00845A] animate-spin" />
                <span className="mt-3 text-xs font-bold">Verifying with MongoDB server...</span>
              </div>
            )}
          </div>

          <div className="flex gap-2.5">
            {!scanning ? (
              <button
                type="button"
                onClick={startScanner}
                className={`flex-1 py-3.5 rounded-2xl text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-md cursor-pointer ${
                  scanMode === 'fest-access'
                    ? 'bg-[#4338CA] hover:bg-[#0F172A]'
                    : 'bg-[#00845A] hover:bg-[#004D32]'
                }`}
              >
                <Camera className="w-4 h-4" />
                Start Scanning
              </button>
            ) : (
              <button
                type="button"
                onClick={stopScanner}
                className="flex-1 py-3.5 rounded-2xl bg-red-600 hover:bg-red-700 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-md cursor-pointer"
              >
                <CameraOff className="w-4 h-4" />
                Stop Scanner
              </button>
            )}

            {scanning && torchSupported && (
              <button
                type="button"
                onClick={toggleTorch}
                className={`px-4 py-3.5 rounded-2xl border font-bold text-xs flex items-center gap-1.5 cursor-pointer ${
                  torchOn
                    ? 'bg-amber-400 border-amber-500 text-slate-950'
                    : 'bg-slate-100 border-slate-200 text-slate-700'
                }`}
              >
                <Flashlight className="w-4 h-4" />
                {torchOn ? 'Flash On' : 'Flash'}
              </button>
            )}
          </div>

          {/* Manual / USB Scanner Input */}
          <div className="pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setShowManualInput((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-[#004D32] cursor-pointer"
            >
              <Keyboard className="w-3.5 h-3.5" />
              {showManualInput ? 'Hide USB / Manual QR Input' : 'Use USB Scanner / Manual Token'}
            </button>

            {showManualInput && (
              <form onSubmit={handleManualSubmit} className="mt-3 flex gap-2">
                <input
                  type="text"
                  value={manualToken}
                  onChange={(e) => setManualToken(e.target.value)}
                  placeholder="Paste or scan QR token (FPQR1_...)"
                  className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#004D32] text-white text-xs font-bold cursor-pointer"
                >
                  Verify
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Recent Activity */}
      <div className="bg-white rounded-3xl border border-emerald-900/10 p-5 shadow-xs">
        <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5 mb-3">
          <History className="w-3.5 h-3.5" />
          {scanMode === 'fest-access'
            ? 'Recent Fest Entry Gate Scans'
            : 'Recent Food Counter Scans'}
        </h3>

        {scanMode === 'fest-access' ? (
          recentFestLogs.length === 0 ? (
            <p className="text-xs text-slate-500">No gate entry scans recorded on this account yet.</p>
          ) : (
            <div className="space-y-2">
              {recentFestLogs.slice(0, 8).map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#EEF2FF]/60 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-[#172033] truncate">
                      {item.student_name || 'Unknown QR'}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono">
                      {item.registration_code || 'INVALID'} &middot;{' '}
                      {new Date(item.accessed_at).toLocaleTimeString()}
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold shrink-0 ${
                      item.access_result === 'ACCESS_GRANTED'
                        ? 'bg-[#DDF8EC] text-[#004D32]'
                        : item.access_result === 'ALREADY_ACCESSED'
                        ? 'bg-amber-100 text-amber-900'
                        : 'bg-red-100 text-red-700'
                    }`}
                  >
                    {item.access_result === 'ACCESS_GRANTED' ? 'GRANTED' : item.access_result}
                  </span>
                </div>
              ))}
            </div>
          )
        ) : recentFoodScans.length === 0 ? (
          <p className="text-xs text-slate-500">No food scans recorded on this account yet.</p>
        ) : (
          <div className="space-y-2">
            {recentFoodScans.slice(0, 8).map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#F4FAF7] text-xs"
              >
                <div className="min-w-0">
                  <div className="font-bold text-[#172033] truncate">
                    {item.student_name || 'Unknown QR'}
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono">
                    {item.registration_code || 'INVALID'} &middot;{' '}
                    {new Date(item.scanned_at).toLocaleTimeString()}
                  </div>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold shrink-0 ${
                    item.scan_result === 'SUCCESS'
                      ? 'bg-[#DDF8EC] text-[#004D32]'
                      : 'bg-red-100 text-red-700'
                  }`}
                >
                  {item.scan_result === 'SUCCESS' ? `${item.scan_number}/3` : item.scan_result}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
