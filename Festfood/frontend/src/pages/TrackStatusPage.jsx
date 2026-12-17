import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  SearchCheck,
  Clock,
  CheckCircle2,
  XCircle,
  Utensils,
  ShieldCheck,
  AlertCircle,
  UserPlus,
} from 'lucide-react';
import { api } from '../lib/api';

export default function TrackStatusPage() {
  const [registrationCode, setRegistrationCode] = useState('');
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  const handleTrack = async (e) => {
    e.preventDefault();
    setError('');
    setResult(null);
    setLoading(true);
    try {
      const data = await api.trackRegistration({
        registrationCode: registrationCode.trim().toUpperCase(),
        email: email.trim().toLowerCase(),
      });
      setResult(data);
    } catch (err) {
      setError(err.message || 'Could not find a matching registration.');
    } finally {
      setLoading(false);
    }
  };

  const statusBadge = (status) => {
    if (status === 'APPROVED') return 'bg-[#DDF8EC] text-[#004D32] border-emerald-300';
    if (status === 'REJECTED') return 'bg-red-50 text-red-700 border-red-200';
    return 'bg-amber-50 text-amber-900 border-amber-200';
  };

  return (
    <div className="min-h-[85vh] pb-16">
      <section className="bg-gradient-to-br from-[#0F172A] via-[#004D32] to-[#00845A] text-white py-10 px-4">
        <div className="max-w-3xl mx-auto text-center">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 text-xs font-bold text-emerald-100 mb-3">
            <SearchCheck className="w-3.5 h-3.5" />
            Live Registration &amp; Meal Balance Lookup
          </div>
          <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight">
            Track Your FestPass Status
          </h1>
          <p className="text-xs sm:text-sm text-emerald-100/90 mt-2 max-w-xl mx-auto">
            Enter your Registration ID and registered Email Address to check coordinator approval
            status, gate entry check-in, and remaining food counter scans.
          </p>
        </div>
      </section>

      <main className="max-w-2xl mx-auto px-4 -mt-6 relative z-10 space-y-6">
        <form
          onSubmit={handleTrack}
          className="bg-white rounded-3xl shadow-xl border border-emerald-900/10 p-6 sm:p-7 space-y-4"
        >
          {error && (
            <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 flex items-center gap-2.5 text-xs font-semibold text-red-800">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-[#172033] mb-1.5">
                Registration ID
              </label>
              <input
                type="text"
                required
                value={registrationCode}
                onChange={(e) => setRegistrationCode(e.target.value.toUpperCase())}
                placeholder="e.g. 7X9K2M4P8Q"
                className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-mono uppercase placeholder:normal-case focus:outline-none focus:border-[#00845A] focus:ring-3 focus:ring-[#DDF8EC]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#172033] mb-1.5">
                Registered Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="student@example.com"
                className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm focus:outline-none focus:border-[#00845A] focus:ring-3 focus:ring-[#DDF8EC]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#00845A] hover:bg-[#004D32] disabled:opacity-60 text-white text-sm font-extrabold shadow-md cursor-pointer transition"
            >
              <SearchCheck className="w-4 h-4" />
              {loading ? 'Checking MongoDB...' : 'Check Registration Status'}
            </button>

            <Link
              to="/register"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#00845A] hover:underline"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Not registered yet? Apply here
            </Link>
          </div>
        </form>

        {result && (
          <div className="bg-white rounded-3xl shadow-xl border border-emerald-900/10 p-6 sm:p-7 space-y-5 animate-fade-up">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
              <div>
                <div className="text-xs font-semibold text-slate-500">Registration ID</div>
                <div className="text-xl font-extrabold font-mono text-[#004D32]">
                  {result.registrationCode}
                </div>
              </div>

              <span
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border text-xs font-extrabold ${statusBadge(
                  result.status
                )}`}
              >
                {result.status === 'APPROVED' ? (
                  <CheckCircle2 className="w-4 h-4" />
                ) : result.status === 'REJECTED' ? (
                  <XCircle className="w-4 h-4" />
                ) : (
                  <Clock className="w-4 h-4" />
                )}
                {result.status}
              </span>
            </div>

            {result.status === 'PENDING' && (
              <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 text-xs text-amber-950">
                <strong>Queued for Verification:</strong> Our coordinators are reviewing your
                details. Once approved, your FestPass verification link will be emailed to you.
              </div>
            )}

            {result.status === 'REJECTED' && (
              <div className="rounded-2xl bg-red-50 border border-red-200 p-4 text-xs text-red-900">
                <strong>Registration Not Approved:</strong>{' '}
                {result.rejectionReason || 'No reason provided. Please contact the fest helpdesk.'}
              </div>
            )}

            {result.status === 'APPROVED' && result.passSummary && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="rounded-2xl bg-[#F4FAF7] border border-emerald-200 p-4">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#004D32]">
                    <Utensils className="w-4 h-4 text-[#00845A]" />
                    Food Collection Balance
                  </div>
                  <div className="text-2xl font-extrabold text-[#172033] mt-1.5">
                    {result.passSummary.remainingScans} / {result.passSummary.maxScans}
                    <span className="text-xs font-semibold text-slate-500 ml-1.5">remaining</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-emerald-100 mt-2.5 overflow-hidden">
                    <div
                      className="h-full bg-[#00845A] rounded-full transition-all"
                      style={{
                        width: `${Math.min(
                          (result.passSummary.scanCount / Math.max(result.passSummary.maxScans, 1)) *
                            100,
                          100
                        )}%`,
                      }}
                    />
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1.5">
                    QR Status: <strong>{result.passSummary.qrStatus}</strong>
                  </div>
                </div>

                <div className="rounded-2xl bg-[#EEF2FF]/70 border border-indigo-200 p-4">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#1E1B4B]">
                    <ShieldCheck className="w-4 h-4 text-[#4338CA]" />
                    Fest Gate Access (1x)
                  </div>
                  <div className="text-lg font-extrabold text-[#0F172A] mt-2">
                    {result.passSummary.festAccessGranted ? 'ACCESS GRANTED' : 'AVAILABLE (1/1)'}
                  </div>
                  <div className="text-[11px] text-slate-600 mt-1">
                    {result.passSummary.festAccessGranted && result.passSummary.festAccessAt
                      ? `Checked in at ${new Date(result.passSummary.festAccessAt).toLocaleString()}`
                      : 'Show your FestPass QR at the main entry gate.'}
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1">
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
                <div className="text-slate-400 font-semibold">Student</div>
                <div className="font-bold text-[#172033] mt-0.5">{result.student.fullName}</div>
              </div>
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
                <div className="text-slate-400 font-semibold">Course &amp; Roll No.</div>
                <div className="font-bold text-[#172033] mt-0.5">
                  {result.student.course} ({result.student.yearOfStudy}) &middot;{' '}
                  {result.student.rollNumber}
                </div>
              </div>
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100 sm:col-span-2">
                <div className="text-slate-400 font-semibold">College &amp; Department</div>
                <div className="font-bold text-[#172033] mt-0.5">
                  {result.student.collegeName} &mdash; {result.student.department}
                </div>
              </div>
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100 sm:col-span-2">
                <div className="text-slate-400 font-semibold mb-1.5">Registered Events</div>
                <div className="flex flex-wrap gap-1.5">
                  {(result.student.events || []).map((ev) => (
                    <span
                      key={ev}
                      className="px-2.5 py-0.5 rounded-full bg-[#DDF8EC] text-[#004D32] font-bold text-[11px]"
                    >
                      {ev}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
