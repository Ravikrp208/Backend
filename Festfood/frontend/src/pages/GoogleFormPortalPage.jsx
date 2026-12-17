import React from 'react';
import { Link } from 'react-router-dom';
import {
  ExternalLink,
  Sparkles,
  UserCheck,
  ShieldCheck,
  QrCode,
  Mail,
  UserPlus,
  SearchCheck,
  Utensils,
  Award,
  CheckCircle2,
  ArrowRight,
} from 'lucide-react';
import { FestPassLogoMark } from '../components/FestPassArtwork';
import { FEST_EVENTS } from '../lib/formOptions';

const GOOGLE_FORM_URL =
  import.meta.env.VITE_GOOGLE_FORM_URL ||
  'https://docs.google.com/forms/d/e/1FAIpQLSeKxwfXjiAFn4KV5ZwlM0j8ejdy9F_4IjPoJArxDJu2rLQw7A/viewform';

export default function GoogleFormPortalPage() {
  return (
    <div className="min-h-[88vh] pb-16">
      {/* Hero Banner */}
      <section className="relative overflow-hidden bg-gradient-to-br from-[#0F172A] via-[#004D32] to-[#00845A] text-white">
        <div className="absolute inset-0 pointer-events-none opacity-25">
          <div className="absolute -top-28 -right-20 w-96 h-96 rounded-full bg-emerald-300 blur-3xl" />
          <div className="absolute -bottom-32 -left-20 w-96 h-96 rounded-full bg-amber-300/60 blur-3xl" />
        </div>

        <div className="relative max-w-5xl mx-auto px-4 sm:px-6 py-14 sm:py-16 text-center">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/10 backdrop-blur-md border border-white/15 text-xs font-bold text-amber-200 mb-5">
            <Sparkles className="w-3.5 h-3.5" />
            Dream &middot; Participate &middot; Celebrate &bull; FestPass 2026
          </div>

          <div className="w-16 h-16 rounded-2xl bg-white/15 backdrop-blur-md border border-white/20 flex items-center justify-center mx-auto mb-5 shadow-xl">
            <FestPassLogoMark className="w-9 h-9" color="#FDE68A" />
          </div>

          <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-tight max-w-3xl mx-auto">
            College Fest Official Registration &amp; Digital Food Pass
          </h1>
          <p className="text-sm sm:text-base text-emerald-100/90 mt-4 max-w-2xl mx-auto leading-relaxed">
            Register directly on FestPass or via our official Google Form. Once our fest
            coordinators verify your details, your Digital Student ID Card, 1x Fest Gate Pass, and
            3-Scan Food Collection QR are sent straight to your email.
          </p>

          {/* Primary CTAs */}
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3.5">
            <Link
              to="/register"
              className="inline-flex items-center gap-2.5 px-7 py-3.5 rounded-2xl bg-white text-[#004D32] hover:bg-[#DDF8EC] font-extrabold text-sm sm:text-base shadow-xl transition"
            >
              <UserPlus className="w-4 h-4" />
              Register Directly Online
              <ArrowRight className="w-4 h-4" />
            </Link>

            <a
              href={GOOGLE_FORM_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl bg-white/15 hover:bg-white/25 backdrop-blur-md border border-white/25 text-white font-bold text-sm sm:text-base transition"
            >
              Open Google Form
              <ExternalLink className="w-4 h-4" />
            </a>

            <Link
              to="/track"
              className="inline-flex items-center gap-2 px-5 py-3.5 rounded-2xl bg-amber-400/20 hover:bg-amber-400/30 border border-amber-300/40 text-amber-100 font-bold text-sm transition"
            >
              <SearchCheck className="w-4 h-4" />
              Track Status
            </Link>
          </div>

          {/* Highlight Badges */}
          <div className="mt-9 grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-3xl mx-auto text-left">
            <div className="rounded-2xl bg-white/10 border border-white/15 px-4 py-3 backdrop-blur-xs">
              <div className="text-lg font-extrabold text-amber-200">1x Gate Pass</div>
              <div className="text-[11px] text-emerald-100/85">Verified fest entry check-in</div>
            </div>
            <div className="rounded-2xl bg-white/10 border border-white/15 px-4 py-3 backdrop-blur-xs">
              <div className="text-lg font-extrabold text-emerald-200">3x Food QR</div>
              <div className="text-[11px] text-emerald-100/85">Atomic scan-limit protection</div>
            </div>
            <div className="rounded-2xl bg-white/10 border border-white/15 px-4 py-3 backdrop-blur-xs">
              <div className="text-lg font-extrabold text-white">Digital ID</div>
              <div className="text-[11px] text-emerald-100/85">Print-ready student badge</div>
            </div>
            <div className="rounded-2xl bg-white/10 border border-white/15 px-4 py-3 backdrop-blur-xs">
              <div className="text-lg font-extrabold text-white">Live Sync</div>
              <div className="text-[11px] text-emerald-100/85">Website + Google Sheet</div>
            </div>
          </div>
        </div>
      </section>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 -mt-8 relative z-10 space-y-8">
        {/* 3-Step Pipeline */}
        <div className="bg-white rounded-3xl shadow-xl border border-emerald-900/10 p-6 sm:p-8 grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="rounded-2xl bg-[#F4FAF7] border border-emerald-100 p-5">
            <div className="w-10 h-10 rounded-xl bg-[#DDF8EC] text-[#004D32] flex items-center justify-center mb-3">
              <UserCheck className="w-5 h-5" />
            </div>
            <h2 className="font-extrabold text-sm text-[#172033]">1. Submit Registration</h2>
            <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
              Submit your student profile, college details, photo, and chosen fest events using the{' '}
              <Link to="/register" className="text-[#00845A] font-bold underline">
                Direct Web Form
              </Link>{' '}
              or Google Form.
            </p>
          </div>

          <div className="rounded-2xl bg-[#F4FAF7] border border-emerald-100 p-5">
            <div className="w-10 h-10 rounded-xl bg-[#DDF8EC] text-[#004D32] flex items-center justify-center mb-3">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <h2 className="font-extrabold text-sm text-[#172033]">2. Coordinator Verification</h2>
            <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
              Every submission enters as <strong>PENDING</strong>. Coordinators review your roll
              number and details before issuing an encrypted FestPass QR.
            </p>
          </div>

          <div className="rounded-2xl bg-[#F4FAF7] border border-emerald-100 p-5">
            <div className="w-10 h-10 rounded-xl bg-[#DDF8EC] text-[#004D32] flex items-center justify-center mb-3">
              <div className="flex items-center gap-0.5">
                <Mail className="w-4 h-4" />
                <QrCode className="w-4 h-4" />
              </div>
            </div>
            <h2 className="font-extrabold text-sm text-[#172033]">3. Receive Email &amp; QR Pass</h2>
            <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
              Once approved, click <strong>VIEW MY FESTPASS</strong> in your email to print your
              Digital Student ID Card &amp; scan your 3-meal Food QR.
            </p>
          </div>
        </div>

        {/* Events & Pass Rules */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white rounded-3xl shadow-sm border border-emerald-900/10 p-6 sm:p-7">
            <div className="flex items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#EEF2FF] text-[#4338CA] flex items-center justify-center">
                  <Award className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-[#172033]">
                    Featured Fest Competitions &amp; Events
                  </h2>
                  <p className="text-xs text-slate-500">
                    Individual and Team participation supported across all tracks
                  </p>
                </div>
              </div>
              <Link
                to="/register"
                className="text-xs font-extrabold text-[#00845A] hover:underline shrink-0"
              >
                Join Now &rarr;
              </Link>
            </div>

            <div className="flex flex-wrap gap-2.5 mt-4">
              {FEST_EVENTS.map((ev) => (
                <span
                  key={ev}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F4FAF7] border border-emerald-200/80 text-xs font-bold text-[#004D32]"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#00845A]" />
                  {ev}
                </span>
              ))}
            </div>
          </div>

          <div className="bg-gradient-to-br from-[#0F172A] to-[#1E1B4B] text-white rounded-3xl shadow-sm p-6 sm:p-7 flex flex-col justify-between">
            <div>
              <div className="w-9 h-9 rounded-xl bg-amber-400/20 text-amber-300 flex items-center justify-center mb-3">
                <Utensils className="w-5 h-5" />
              </div>
              <h2 className="text-base font-extrabold text-amber-100">
                Pass Usage Guidelines
              </h2>
              <ul className="mt-3 space-y-2 text-xs text-indigo-100/90 leading-relaxed">
                <li>&bull; Keep your Registration ID safe after submitting.</li>
                <li>&bull; Food QR permits up to <strong>3 verified counter scans</strong>.</li>
                <li>&bull; Gate QR grants <strong>1 verified Fest Entry</strong> check-in.</li>
                <li>&bull; Forged or reused screenshots are automatically blocked.</li>
              </ul>
            </div>

            <Link
              to="/track"
              className="mt-5 w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-amber-300 hover:bg-amber-200 text-[#0F172A] text-xs font-extrabold transition"
            >
              <SearchCheck className="w-4 h-4" />
              Check My Approval Status
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
