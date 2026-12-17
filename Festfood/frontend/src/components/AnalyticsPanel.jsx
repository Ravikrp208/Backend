import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  TrendingUp,
  Award,
  Building2,
  ScanLine,
  RefreshCw,
  Layers,
  Utensils,
} from 'lucide-react';
import { api } from '../lib/api';

export default function AnalyticsPanel() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadAnalytics = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getAdminAnalytics();
      setData(res);
    } catch (err) {
      setError(err.message || 'Failed to load analytics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAnalytics();
  }, []);

  if (loading) {
    return (
      <div className="bg-white rounded-3xl border border-emerald-900/10 p-12 text-center text-sm text-slate-500">
        Computing MongoDB aggregation analytics...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-white rounded-3xl border border-red-200 p-8 text-center text-sm text-red-600">
        {error || 'No analytics data available.'}
      </div>
    );
  }

  const maxFunnel = Math.max(...(data.funnel || []).map((f) => f.count), 1);
  const maxEvent = Math.max(...(data.eventBreakdown || []).map((e) => e.count), 1);
  const maxCollege = Math.max(...(data.collegeBreakdown || []).map((c) => c.count), 1);
  const maxDaily = Math.max(
    ...(data.dailyScanTrend || []).map((d) => d.success + d.blocked),
    1
  );

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-[#172033] flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-[#00845A]" />
            FestPass Live Analytics &amp; Funnel Insights
          </h2>
          <p className="text-xs text-slate-500">
            Real-time MongoDB aggregation metrics across registrations, gate check-ins, and food
            counters.
          </p>
        </div>

        <button
          type="button"
          onClick={loadAnalytics}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-emerald-200 hover:bg-[#DDF8EC] text-xs font-bold text-[#004D32] cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh Analytics
        </button>
      </div>

      {/* Row 1: Conversion Funnel + Meal Usage Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-3xl border border-emerald-900/10 shadow-sm p-6 space-y-4">
          <div className="flex items-center gap-2 text-sm font-extrabold text-[#172033]">
            <TrendingUp className="w-4 h-4 text-[#00845A]" />
            Student Pass Conversion Funnel
          </div>
          <div className="space-y-3.5">
            {(data.funnel || []).map((step, idx) => {
              const pct = Math.round((step.count / maxFunnel) * 100);
              const colors = [
                'bg-[#0F172A]',
                'bg-[#004D32]',
                'bg-[#4338CA]',
                'bg-[#00845A]',
                'bg-amber-500',
              ];
              return (
                <div key={step.stage} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-700">{step.stage}</span>
                    <span className="font-extrabold text-[#172033]">
                      {step.count}{' '}
                      <span className="text-slate-400 font-semibold">({pct}%)</span>
                    </span>
                  </div>
                  <div className="w-full h-3 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        colors[idx % colors.length]
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="bg-white rounded-3xl border border-emerald-900/10 shadow-sm p-6 space-y-4">
          <div className="flex items-center gap-2 text-sm font-extrabold text-[#172033]">
            <Utensils className="w-4 h-4 text-[#00845A]" />
            Meal Quota Usage
          </div>
          <div className="grid grid-cols-2 gap-3">
            {(data.mealUsageDistribution || []).map((bucket) => (
              <div
                key={bucket.label}
                className="rounded-2xl bg-[#F4FAF7] border border-emerald-100 p-3.5"
              >
                <div className="text-2xl font-extrabold text-[#004D32]">{bucket.count}</div>
                <div className="text-[11px] font-bold text-slate-600 mt-0.5">{bucket.label}</div>
              </div>
            ))}
          </div>

          <div className="pt-2 border-t border-slate-100">
            <div className="text-xs font-extrabold text-slate-500 uppercase tracking-wider mb-2">
              Registration Sources
            </div>
            <div className="space-y-2">
              {(data.sourceBreakdown || []).length === 0 ? (
                <div className="text-xs text-slate-400">No registrations yet.</div>
              ) : (
                data.sourceBreakdown.map((src) => (
                  <div
                    key={src.source}
                    className="flex items-center justify-between text-xs px-3 py-2 rounded-xl bg-slate-50"
                  >
                    <span className="font-semibold text-slate-700">{src.source}</span>
                    <span className="font-extrabold text-[#004D32]">{src.count}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Row 2: Event Popularity + Top Colleges */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-3xl border border-emerald-900/10 shadow-sm p-6 space-y-4">
          <div className="flex items-center gap-2 text-sm font-extrabold text-[#172033]">
            <Award className="w-4 h-4 text-[#4338CA]" />
            Event Participation Breakdown
          </div>
          {(data.eventBreakdown || []).length === 0 ? (
            <p className="text-xs text-slate-400">No event participation data yet.</p>
          ) : (
            <div className="space-y-3">
              {data.eventBreakdown.map((item) => (
                <div key={item.event} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-bold text-[#172033]">{item.event}</span>
                    <span className="font-extrabold text-[#4338CA]">{item.count}</span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-indigo-50 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#4338CA] to-[#6366F1]"
                      style={{ width: `${Math.round((item.count / maxEvent) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-3xl border border-emerald-900/10 shadow-sm p-6 space-y-4">
          <div className="flex items-center gap-2 text-sm font-extrabold text-[#172033]">
            <Building2 className="w-4 h-4 text-[#00845A]" />
            Top Participating Colleges
          </div>
          {(data.collegeBreakdown || []).length === 0 ? (
            <p className="text-xs text-slate-400">No college data yet.</p>
          ) : (
            <div className="space-y-3">
              {data.collegeBreakdown.map((c) => (
                <div key={c.college} className="space-y-1">
                  <div className="flex justify-between gap-2 text-xs">
                    <span className="font-bold text-[#172033] truncate">{c.college}</span>
                    <span className="font-extrabold text-[#004D32] shrink-0">
                      {c.count} ({c.approved} approved)
                    </span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-emerald-50 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#00845A]"
                      style={{ width: `${Math.round((c.count / maxCollege) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Row 3: Daily Scan Activity + Counter Staff Leaderboard */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-3xl border border-emerald-900/10 shadow-sm p-6 space-y-4">
          <div className="flex items-center gap-2 text-sm font-extrabold text-[#172033]">
            <Layers className="w-4 h-4 text-[#00845A]" />
            Daily Food Scan Activity
          </div>
          {(data.dailyScanTrend || []).length === 0 ? (
            <p className="text-xs text-slate-400">No scan logs recorded yet.</p>
          ) : (
            <div className="space-y-3">
              {data.dailyScanTrend.map((day) => {
                const total = day.success + day.blocked;
                return (
                  <div key={day.date} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-mono font-bold text-slate-700">{day.date}</span>
                      <span className="font-bold">
                        <span className="text-[#00845A]">{day.success} OK</span>
                        {day.blocked > 0 && (
                          <span className="text-red-600 ml-2">{day.blocked} Blocked</span>
                        )}
                      </span>
                    </div>
                    <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden flex">
                      <div
                        className="h-full bg-[#00845A]"
                        style={{ width: `${(day.success / maxDaily) * 100}%` }}
                      />
                      <div
                        className="h-full bg-red-500"
                        style={{ width: `${(day.blocked / maxDaily) * 100}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="bg-white rounded-3xl border border-emerald-900/10 shadow-sm p-6 space-y-4">
          <div className="flex items-center gap-2 text-sm font-extrabold text-[#172033]">
            <ScanLine className="w-4 h-4 text-[#004D32]" />
            Scanner Staff Performance
          </div>
          {(data.counterLeaderboard || []).length === 0 ? (
            <p className="text-xs text-slate-400">No scanner staff activity yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F4FAF7] text-slate-500 font-bold">
                  <tr>
                    <th className="px-3 py-2">Operator</th>
                    <th className="px-3 py-2">Counter</th>
                    <th className="px-3 py-2 text-right">Verified</th>
                    <th className="px-3 py-2 text-right">Blocked</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.counterLeaderboard.map((staff) => (
                    <tr key={staff.username}>
                      <td className="px-3 py-2.5 font-mono font-bold text-[#004D32]">
                        {staff.username}
                      </td>
                      <td className="px-3 py-2.5 text-slate-600">
                        {staff.counterName || 'Food Counter'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-extrabold text-[#00845A]">
                        {staff.successScans}
                      </td>
                      <td className="px-3 py-2.5 text-right font-bold text-red-600">
                        {staff.invalidScans}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
