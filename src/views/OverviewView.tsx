import React, { useMemo, useState, useRef, useLayoutEffect, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Plus } from 'lucide-react';
import { v4 as uuidv4 } from 'uuid';
import { useTranslation } from '../contexts/LanguageContext';
import { useTheme } from '../contexts/ThemeContext';
import { useAuth } from '../contexts/AuthContext';
import { useCloudSync } from '../contexts/CloudSyncContext';
import { useAppData } from '../contexts/AppDataContext';
import ResultChart from '../components/ResultChart';
import ShareImageModal from '../components/ShareImageModal';
import QuickDoseSetupModal from '../components/QuickDoseSetupModal';
import { formatDate, getRouteIcon } from '../utils/helpers';
import { getAllGelProducts } from '../utils/doseForm';
import { prefillWeightKG } from '../utils/weight';
import {
  QuickDosePreset,
  readQuickDosePresets,
  writeQuickDosePresets,
  formatPresetDoseText,
  formatIntervalLabel,
} from '../utils/quickDosePresets';
import { DoseEvent, SimulationResult, LabResult, Route, Ester, ExtraKey, SL_TIER_ORDER, interpolateConcentration_E2, interpolateCompoundConcentration, isAntiandrogen, pickPrimaryAntiandrogen, ANTIANDROGENS, formatAntiandrogenConc, convertToPgMl, PERSONAL_E2_CEILING_PGML } from '../../logic';

/** Convert hex color string to "r,g,b" for use in rgba() */
function hexToRgb(hex: string): string {
  const h = hex.replace('#', '');
  const n = parseInt(h, 16);
  return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
}

/**
 * Auto-fit font size, measured against the actually-rendered DOM (not a
 * canvas) so the natural width always matches the displayed glyph metrics —
 * canvas measurement diverges from CSS font-stack rendering across devices
 * and tripped the home page after route remounts. The hook returns refs for
 * both the visible container and an invisible measuring sibling that the
 * consumer renders at `maxPx`. Re-runs on:
 *  - mount (initial sync layout phase)
 *  - the next two animation frames (post-CSS-animation settling)
 *  - 100ms and 300ms after mount (defensive, covers the 250ms fadeSlideIn)
 *  - `document.fonts.ready` (font swap)
 *  - ResizeObserver on the container, the measuring element, AND the
 *    documentElement (orientation / viewport changes)
 *  - `window.resize` and `orientationchange` events
 */
function useAutoFitFontSize(
  text: string,
  maxPx: number,
  minPx: number,
  fitRatio: number = 0.88,
): {
  containerRef: React.RefObject<HTMLDivElement>;
  measureRef: React.RefObject<HTMLSpanElement>;
  fontSize: number;
  letterSpacing: number;
} {
  const containerRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLSpanElement>(null);
  const [sizing, setSizing] = useState<{ fontSize: number; letterSpacing: number }>(
    { fontSize: minPx, letterSpacing: 0 },
  );

  useLayoutEffect(() => {
    const el = containerRef.current;
    const m = measureRef.current;
    if (!el || !m) return;

    const apply = (next: { fontSize: number; letterSpacing: number }) => {
      setSizing(prev => (
        prev.fontSize === next.fontSize && Math.abs(prev.letterSpacing - next.letterSpacing) < 0.01
          ? prev
          : next
      ));
    };

    let rafPending = false;

    const measureNow = () => {
      rafPending = false;
      const containerWidth = Math.floor(el.getBoundingClientRect().width);
      const naturalWidth = Math.ceil(
        Math.max(m.scrollWidth, m.offsetWidth, m.getBoundingClientRect().width),
      );
      // Skip until both the container and the hidden measuring sibling have
      // valid sizes — otherwise we'd clobber a previous good measurement
      // mid-route-transition with a transient 0.
      if (containerWidth <= 0 || naturalWidth <= 0 || text.length === 0) return;
      if (naturalWidth <= containerWidth) {
        apply({ fontSize: maxPx, letterSpacing: 0 });
        return;
      }
      const availableWidth = Math.max(1, (containerWidth - 2) * fitRatio);
      const scaled = Math.floor(maxPx * (availableWidth / naturalWidth) * 0.98);
      if (scaled >= minPx) {
        apply({ fontSize: scaled, letterSpacing: 0 });
        return;
      }
      // Below minPx: clamp font and tighten letter-spacing across the gaps.
      // Monospace width scales linearly with font size, so we can derive the
      // width at minPx directly from the maxPx measurement.
      const widthAtMin = naturalWidth * (minPx / maxPx);
      const overshoot = widthAtMin - availableWidth;
      const gaps = Math.max(1, text.length - 1);
      const tightening = overshoot > 0 ? -(overshoot / gaps) - 0.1 : 0;
      apply({ fontSize: minPx, letterSpacing: tightening });
    };

    const rafIds: number[] = [];

    const measure = () => {
      if (rafPending) return;
      rafPending = true;
      rafIds.push(requestAnimationFrame(measureNow));
    };

    const cleanups: Array<() => void> = [];

    measureNow();

    rafIds.push(requestAnimationFrame(() => {
      measureNow();
      rafIds.push(requestAnimationFrame(measureNow));
    }));
    cleanups.push(() => rafIds.forEach(cancelAnimationFrame));

    const timeouts = [50, 100, 250, 300, 600, 1000].map(delay => setTimeout(measure, delay));
    cleanups.push(() => timeouts.forEach(clearTimeout));

    const fonts = (document as Document & { fonts?: { ready?: Promise<unknown> } }).fonts;
    if (fonts?.ready) {
      let alive = true;
      fonts.ready.then(() => { if (alive) measure(); }).catch(() => { /* ignore */ });
      cleanups.push(() => { alive = false; });
    }

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      ro.observe(m);
      if (el.parentElement) ro.observe(el.parentElement);
      cleanups.push(() => ro.disconnect());
      const docRo = new ResizeObserver(measure);
      docRo.observe(document.documentElement);
      cleanups.push(() => docRo.disconnect());
    }

    const onResize = () => measure();
    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('orientationchange', onResize, { passive: true });
    window.visualViewport?.addEventListener('resize', onResize, { passive: true });
    window.visualViewport?.addEventListener('scroll', onResize, { passive: true });
    window.addEventListener('pageshow', onResize);
    document.addEventListener('animationend', onResize, true);
    document.addEventListener('transitionend', onResize, true);
    document.addEventListener('visibilitychange', onResize);
    cleanups.push(() => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      window.visualViewport?.removeEventListener('resize', onResize);
      window.visualViewport?.removeEventListener('scroll', onResize);
      window.removeEventListener('pageshow', onResize);
      document.removeEventListener('animationend', onResize, true);
      document.removeEventListener('transitionend', onResize, true);
      document.removeEventListener('visibilitychange', onResize);
    });

    return () => cleanups.forEach((fn) => fn());
  }, [text, maxPx, minPx, fitRatio]);

  return {
    containerRef,
    measureRef,
    fontSize: sizing.fontSize,
    letterSpacing: sizing.letterSpacing,
  };
}

interface SimCI {
    timeH: number[];
    e2Adjusted: number[];
    ci95Low: number[];
    ci95High: number[];
    ci68Low: number[];
    ci68High: number[];
    antiandrogen: Partial<Record<string, { adjusted: number[]; ci95Low: number[]; ci95High: number[] }>>;
}

interface OverviewViewProps {
  events: DoseEvent[];
  labResults: LabResult[];
  simulation: SimulationResult | null;
  currentTime: Date;
  simCI?: SimCI | null;
  baselineE2PGmL?: number | null;
  onAddEvent: () => void;
  onEditEvent: (event: DoseEvent) => void;
}

function interpAt(timeH: number[], values: number[], h: number): number {
  if (!timeH.length || !values.length) return 0;
  if (h <= timeH[0]) return values[0];
  if (h >= timeH[timeH.length - 1]) return values[values.length - 1];
  let lo = 0, hi = timeH.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (timeH[mid] <= h) lo = mid; else hi = mid;
  }
  const frac = (timeH[hi] - timeH[lo]) > 0
    ? (h - timeH[lo]) / (timeH[hi] - timeH[lo])
    : 0;
  const v = values[lo] + frac * (values[hi] - values[lo]);
  return isFinite(v) ? v : 0;
}

const OverviewView: React.FC<OverviewViewProps> = ({
  events,
  labResults,
  simulation,
  currentTime,
  simCI,
  baselineE2PGmL,
  onAddEvent,
  onEditEvent,
}) => {
  const navigate = useNavigate();
  const { t, lang } = useTranslation();
  const { isDark } = useTheme();
  const { isAuthenticated } = useAuth();
  const { isSyncing, syncError } = useCloudSync();
  const { setEvents, gelProducts } = useAppData();
  const [shareImageOpen, setShareImageOpen] = useState(false);
  const [quickSetupOpen, setQuickSetupOpen] = useState(false);
  const [quickPresets, setQuickPresets] = useState<QuickDosePreset[]>(() => readQuickDosePresets(events));
  const [justLoggedId, setJustLoggedId] = useState<string | null>(null);

  // Seed quick presets once if user had none stored when events finish loading
  useEffect(() => {
    if (localStorage.getItem('hrt-quick-dose-presets') === null && events.length > 0 && quickPresets.length === 0) {
      setQuickPresets(readQuickDosePresets(events));
    }
  }, [events, quickPresets.length]);

  const handleUpdateQuickPresets = (next: QuickDosePreset[]) => {
    setQuickPresets(next);
    writeQuickDosePresets(next);
  };
  const h = currentTime.getTime() / 3600000;

  const hasPersonalModel = !!simCI && simCI.e2Adjusted.length > 0;
  const hasDoseHistory = events.length > 0;

  // The "primary" anti-androgen shown in the headline / side tile = the most
  // recently dosed one (CPA and BICA are clinical alternatives).
  const primaryAA = useMemo<Ester | null>(
    () => pickPrimaryAntiandrogen(events, h),
    [events, h]
  );
  const primaryAASpec = primaryAA ? ANTIANDROGENS[primaryAA]! : null;
  const aaCI = (primaryAA && simCI) ? simCI.antiandrogen[primaryAA] : undefined;
  const hasPersonalAaModel = !!aaCI && aaCI.adjusted.length === (simCI?.timeH.length ?? -1) && aaCI.adjusted.length > 0;

  const rawLevel = useMemo(() => {
    if (!simulation) return 0;
    const drugE2 = interpolateConcentration_E2(simulation, h) || 0;
    const shift = (!hasPersonalModel && baselineE2PGmL && baselineE2PGmL > 0)
      ? baselineE2PGmL
      : 0;
    return drugE2 + shift;
  }, [simulation, h, hasPersonalModel, baselineE2PGmL]);

  const baselineLevel = useMemo(() => {
    if (!hasDoseHistory && labResults.length > 0) {
      const latest = [...labResults].sort((a, b) => b.timeH - a.timeH)[0];
      const v = convertToPgMl(latest.concValue, latest.unit);
      return Number.isFinite(v) && v > 0 ? v : null;
    }
    if (hasDoseHistory && !hasPersonalModel && baselineE2PGmL && baselineE2PGmL > 0) {
      return baselineE2PGmL;
    }
    return null;
  }, [hasDoseHistory, hasPersonalModel, baselineE2PGmL, labResults]);

  // F13: the personal estimate is a {value, capped} structure, not a nullable
  // number. At the model ceiling (5000) the value is REAL but bounded — the
  // headline must stay sourced from the personal curve (rendered as ≥ ceiling)
  // instead of silently swapping in the raw population value while the CI band
  // keeps showing personal-model intervals.
  const personalLevel = useMemo(() => {
    if (!hasPersonalModel) return null;
    const v = interpAt(simCI!.timeH, simCI!.e2Adjusted, h);
    if (!Number.isFinite(v) || v <= 0) return null; // 无法估计 → fall back below
    return v >= PERSONAL_E2_CEILING_PGML ? { value: v, capped: true as const } : { value: v, capped: false as const };
  }, [hasPersonalModel, simCI, h]);

  const personalCapped = personalLevel?.capped ?? false;
  const currentLevel = personalLevel
    ? personalLevel.value
    : (rawLevel || baselineLevel || 0);

  const currentCI = useMemo(() => {
    if (!hasPersonalModel) return null;
    const lo = interpAt(simCI!.timeH, simCI!.ci95Low, h);
    const hi = interpAt(simCI!.timeH, simCI!.ci95High, h);
    if (lo > 0 && hi > 0 && hi > lo) return { lo, hi };
    return null;
  }, [hasPersonalModel, simCI, h]);

  // Anti-androgen current level (native ng/mL) for the primary compound.
  const rawAA = useMemo(() => {
    if (!simulation || !primaryAA) return 0;
    return interpolateCompoundConcentration(simulation, primaryAA, h) || 0;
  }, [simulation, primaryAA, h]);

  const personalAA = useMemo(() => {
    if (!hasPersonalAaModel || !aaCI || !primaryAASpec) return null;
    const v = interpAt(simCI!.timeH, aaCI.adjusted, h);
    return (v > 0 && v <= primaryAASpec.ciMaxNative) ? v : null;
  }, [hasPersonalAaModel, aaCI, primaryAASpec, simCI, h]);

  const currentAA = personalAA ?? rawAA;
  const E2_DOSE_MAX_FONT_PX = 24;

  const currentAACI = useMemo(() => {
    if (!hasPersonalAaModel || !aaCI) return null;
    if (aaCI.ci95Low.length !== simCI!.timeH.length || aaCI.ci95High.length !== simCI!.timeH.length) {
      return null;
    }
    const lo = interpAt(simCI!.timeH, aaCI.ci95Low, h);
    const hi = interpAt(simCI!.timeH, aaCI.ci95High, h);
    if (lo > 0 && hi > 0 && hi > lo) return { lo, hi };
    return null;
  }, [hasPersonalAaModel, aaCI, simCI, h]);

  const currentCI68 = useMemo(() => {
    if (!hasPersonalModel) return null;
    if (!simCI!.ci68Low?.length || simCI!.ci68Low.length !== simCI!.timeH.length) return null;
    const lo = interpAt(simCI!.timeH, simCI!.ci68Low, h);
    const hi = interpAt(simCI!.timeH, simCI!.ci68High, h);
    if (lo > 0 && hi > 0 && hi > lo) return { lo, hi };
    return null;
  }, [hasPersonalModel, simCI, h]);

  // Latest anti-androgen dose (any route, ester ∈ {CPA, BICA}). Skips events
  // scheduled in the future so a batch-imported plan or a manually post-dated
  // entry doesn't pretend to be "the last dose" on the homepage.
  const lastAntiandrogenDose = useMemo<DoseEvent | null>(() => {
    let latest: DoseEvent | null = null;
    for (const ev of events) {
      if (!isAntiandrogen(ev.ester)) continue;
      if (ev.timeH > h) continue;
      if (!latest || ev.timeH > latest.timeH) latest = ev;
    }
    return latest;
  }, [events, h]);

  // Latest estradiol dose (injection / sublingual / gel / patch apply / oral).
  // Filtered by COMPOUND, not route (F08): oral estradiol is still estradiol,
  // and excluding the whole oral route made users with only oral records see
  // "no recent dose" despite having taken one. Anti-androgens (CPA/BICA) are
  // excluded because they are not estradiol. Patch-remove events are excluded
  // because they represent removal, not an administration the user would think
  // of as "the last dose". Future events are also excluded (see lastCPADose).
  const lastE2Dose = useMemo<DoseEvent | null>(() => {
    let latest: DoseEvent | null = null;
    for (const ev of events) {
      if (isAntiandrogen(ev.ester)) continue;
      if (ev.route === Route.patchRemove) continue;
      if (ev.timeH > h) continue;
      if (!latest || ev.timeH > latest.timeH) latest = ev;
    }
    return latest;
  }, [events, h]);

  // Pre-format the E2 dose display string. Font size is computed dynamically
  // via useAutoFitFontSize below so the dose + ester abbreviation stays on a
  // single line regardless of breakpoint or string length.
  const lastE2DoseStr = useMemo<string>(() => {
    if (!lastE2Dose) return '';
    const rate = lastE2Dose.extras?.[ExtraKey.releaseRateUGPerDay];
    if (lastE2Dose.route === Route.patchApply && rate) {
      return `${rate} µg/d`;
    }
    const digits = lastE2Dose.doseMG >= 10 ? 1 : 2;
    if (lastE2Dose.ester === Ester.E2) return `${lastE2Dose.doseMG.toFixed(digits)} mg`;
    return `${lastE2Dose.doseMG.toFixed(digits)} mg ${t(`ester.${lastE2Dose.ester}`)}`;
  }, [lastE2Dose, t]);

  // Auto-fit the dose font to whatever container width is currently available.
  // Keep it visually balanced instead of forcing it to fill the card.
  const { containerRef: e2DoseRef, measureRef: e2MeasureRef, fontSize: e2DoseFontSize, letterSpacing: e2DoseLetterSpacing } = useAutoFitFontSize(
    lastE2DoseStr,
    E2_DOSE_MAX_FONT_PX,
    12,
    0.86,
  );

  // Relative-time formatter ("3h 前", "2d ago"). Falls back to absolute date
  // when older than ~30 days so old-record context stays readable.
  const formatTimeAgo = (eventTimeH: number): string => {
    const nowMs = currentTime.getTime();
    const evMs = eventTimeH * 3600000;
    const diffMin = Math.max(0, (nowMs - evMs) / 60000);
    if (diffMin < 1) return t('overview.just_now');
    if (diffMin < 60) return t('overview.min_ago').replace('{n}', String(Math.floor(diffMin)));
    const diffH = diffMin / 60;
    if (diffH < 24) return t('overview.hour_ago').replace('{n}', String(Math.floor(diffH)));
    const diffD = diffH / 24;
    if (diffD < 30) {
      // Keep hour precision past the one-day mark so "2d" reads as "2d 5h"
      // instead of silently dropping the remaining hours. Fall back to the
      // plain day form on an exact day boundary to avoid a dangling "0h".
      const days = Math.floor(diffH / 24);
      const hours = Math.floor(diffH % 24);
      if (hours === 0) return t('overview.day_ago').replace('{n}', String(days));
      return t('overview.day_hour_ago').replace('{d}', String(days)).replace('{h}', String(hours));
    }
    const d = new Date(evMs);
    return d.toLocaleDateString(lang === 'zh' ? 'zh-CN' : lang === 'zh-TW' ? 'zh-TW' : lang === 'ja' ? 'ja-JP' : 'en-US',
      { month: 'short', day: 'numeric' });
  };

  const getLevelStatus = (conc: number) => {
    if (conc > 300) return { label: 'status.level.high', color: 'var(--accent-600)', bg: 'var(--accent-50)', border: 'var(--accent-200)' };
    if (conc >= 100 && conc <= 200) return { label: 'status.level.mtf', color: isDark ? '#34d399' : '#059669', bg: isDark ? 'rgba(5,150,105,0.15)' : '#ecfdf5', border: isDark ? 'rgba(5,150,105,0.3)' : '#a7f3d0' };
    if (conc >= 70 && conc <= 300) return { label: 'status.level.luteal', color: isDark ? '#60a5fa' : '#2563eb', bg: isDark ? 'rgba(37,99,235,0.15)' : '#eff6ff', border: isDark ? 'rgba(37,99,235,0.3)' : '#bfdbfe' };
    if (conc >= 30 && conc < 70) return { label: 'status.level.follicular', color: isDark ? '#818cf8' : '#4f46e5', bg: isDark ? 'rgba(79,70,229,0.15)' : '#eef2ff', border: isDark ? 'rgba(79,70,229,0.3)' : '#c7d2fe' };
    if (conc >= 8 && conc < 30) return { label: 'status.level.male', color: 'var(--text-secondary)', bg: 'var(--bg-card-hover)', border: 'var(--border-primary)' };
    return { label: 'status.level.low', color: isDark ? '#fbbf24' : '#d97706', bg: isDark ? 'rgba(217,119,6,0.15)' : '#fffbeb', border: isDark ? 'rgba(217,119,6,0.3)' : '#fde68a' };
  };

  const currentStatus = useMemo(() => {
    if (currentLevel > 0) return getLevelStatus(currentLevel);
    return null;
  }, [currentLevel, isDark]);

  // Format a stored dose (mg) for display: show the exact value the user
  // entered instead of rounding it. Trailing zeros are stripped so 12.5 → "12.5",
  // 25 → "25", 6.25 → "6.25". Capped at 3 decimals to drop floating-point noise,
  // matching the precision the dose editor persists (DoseFormModal uses toFixed(3)).
  const formatDoseMG = (mg: number): string => `${parseFloat(mg.toFixed(3))}`;

  const formatHeadlineE2 = (v: number) => v.toFixed(1);
  // Format an anti-androgen value for the headline, auto-scaling ng/mL → µg/mL.
  const formatHeadlineAA = (ngml: number, spec: typeof primaryAASpec) => {
    if (!spec) return { value: '--', unit: 'ng/mL' };
    const { value, unit } = formatAntiandrogenConc(ngml, spec);
    const text = value >= 100 ? value.toFixed(0) : value >= 10 ? value.toFixed(1) : value.toFixed(2);
    return { value: text, unit };
  };

  const isZh = lang === 'zh' || lang === 'zh-TW';
  const allGels = useMemo(() => getAllGelProducts(gelProducts), [gelProducts]);

  const handleQuickLogPreset = (preset: QuickDosePreset) => {
    const newEvent: DoseEvent = {
      id: uuidv4(),
      timeH: Date.now() / 3600000,
      route: preset.route,
      ester: preset.ester,
      doseMG: preset.doseMG,
      weightKG: preset.weightKG ?? prefillWeightKG(events),
      extras: { ...(preset.extras || {}) },
    };
    setEvents(prev => [...prev, newEvent]);
    setJustLoggedId(preset.id);
    setTimeout(() => {
      setJustLoggedId(curr => (curr === preset.id ? null : curr));
    }, 1800);
  };

  const findLastMatchingDose = (preset: QuickDosePreset): DoseEvent | null => {
    let best: DoseEvent | null = null;
    for (const ev of events) {
      if (ev.route === preset.route && ev.ester === preset.ester) {
        if (!best || ev.timeH > best.timeH) best = ev;
      }
    }
    return best;
  };

  const weekdayLabel = useMemo(() => {
    try {
      const locale = lang === 'zh' ? 'zh-CN' : lang === 'zh-TW' ? 'zh-TW' : lang === 'ja' ? 'ja-JP' : 'en-US';
      return currentTime.toLocaleDateString(locale, { weekday: 'short' });
    } catch {
      return '';
    }
  }, [currentTime, lang]);

  const aaLabel = primaryAA ?? 'CPA';
  const aaHeadline = formatHeadlineAA(currentAA, primaryAASpec);

  // Sync status capsule next to "HRT Tracker"
  const syncBadge = useMemo(() => {
    if (!isAuthenticated) {
      return {
        label: isZh ? '未同步 · 本地' : 'Local Only',
        bg: 'var(--md-surface-container-high)',
        fg: 'var(--md-on-surface-variant)',
        pulse: false,
      };
    }
    if (syncError) {
      return {
        label: isZh ? '同步异常' : 'Sync Error',
        bg: 'var(--md-error-container)',
        fg: 'var(--md-on-error-container)',
        pulse: false,
      };
    }
    if (isSyncing) {
      return {
        label: t('account.syncing') || (isZh ? '同步中…' : 'Syncing…'),
        bg: 'var(--md-tertiary-container)',
        fg: 'var(--md-on-tertiary-container)',
        pulse: true,
      };
    }
    return {
      label: t('account.synced') || (isZh ? '已同步' : 'Synced'),
      bg: 'var(--md-tertiary-container)',
      fg: 'var(--md-on-tertiary-container)',
      pulse: false,
    };
  }, [isAuthenticated, syncError, isSyncing, isZh, t]);

  return (
    <>
      <header className="relative w-full min-w-0 overflow-x-hidden px-4 lg:px-8 pt-4 lg:pt-6 pb-3 space-y-3.5 max-w-5xl mx-auto">
        {/* Top App Bar (Mobile & Portrait Windows < 1024px) */}
        <div className="flex lg:hidden items-center justify-between gap-2 px-0.5">
          <div>
            <h1 className="text-[22px] font-bold tracking-tight leading-tight" style={{ color: 'var(--md-on-surface)' }}>
              HRT Tracker
            </h1>
            <p className="text-xs mt-0.5" style={{ color: 'var(--md-on-surface-variant)' }}>
              {formatDate(currentTime, lang)} {weekdayLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate(isAuthenticated ? '/profile' : '/login')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold shrink-0 transition active:scale-95"
            style={{
              background: syncBadge.bg,
              color: syncBadge.fg,
            }}
          >
            {syncBadge.pulse && (
              <span className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: syncBadge.fg }} />
            )}
            <span>{syncBadge.label}</span>
          </button>
        </div>

        {/* Desktop 2-column / Mobile stacked: Hero + Quick Dose */}
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-3.5 items-stretch min-w-0">
          {/* Hero E2 Concentration Card (MD3 Primary Container) */}
          <div
            className="min-w-0 w-full lg:col-span-3 rounded-[28px] p-5 flex flex-col justify-between gap-3"
            style={{
              background: 'var(--md-primary-container)',
              color: 'var(--md-on-primary-container)',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-medium" style={{ color: 'var(--md-on-primary-container)' }}>
                {t('status.estimate')}
              </span>
              {hasPersonalModel && (
                <span className="text-[11px] font-bold opacity-85">
                  {t('chart.personal_model')}
                  {currentCI ? ` · 95% CI ${currentCI.lo.toFixed(0)}–${currentCI.hi.toFixed(0)}` : ''}
                </span>
              )}
            </div>

            <div className="flex items-baseline gap-2">
              {currentLevel > 0 ? (
                <>
                  <span className="text-[44px] lg:text-[52px] font-bold font-mono leading-none tracking-tight">
                    {personalCapped && <span className="opacity-70">≥</span>}
                    {formatHeadlineE2(currentLevel)}
                  </span>
                  <span className="text-base font-medium opacity-85">pg/mL</span>
                </>
              ) : (
                <>
                  <span className="text-[44px] lg:text-[52px] font-bold font-mono leading-none tracking-tight opacity-60">
                    --
                  </span>
                  <span className="text-base font-medium opacity-70">pg/mL</span>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {currentStatus ? (
                <span
                  className="inline-flex items-center px-3 py-1 rounded-full text-[11px] font-medium"
                  style={{
                    background: 'var(--md-surface-container-lowest)',
                    color: 'var(--md-on-surface)',
                  }}
                >
                  {t(currentStatus.label)}
                </span>
              ) : (
                <span
                  className="inline-flex items-center px-3 py-1 rounded-full text-[11px] font-medium"
                  style={{
                    background: 'var(--md-surface-container-lowest)',
                    color: 'var(--md-on-surface-variant)',
                  }}
                >
                  {t('timeline.empty')}
                </span>
              )}

              <span
                className="inline-flex items-center px-3 py-1 rounded-full text-[11px] font-medium"
                style={{
                  background: 'var(--md-tertiary-container)',
                  color: 'var(--md-on-tertiary-container)',
                }}
              >
                {currentAA > 0 ? `${aaLabel} ${aaHeadline.value} ${aaHeadline.unit}` : `${aaLabel} --`}
              </span>
            </div>
          </div>

          {/* Quick Dose Card (快速记药 — Multi-preset one-tap logging + separate 记药设置) */}
          <div
            className="min-w-0 w-full lg:col-span-2 rounded-[24px] p-4 flex flex-col justify-between gap-3.5"
            style={{ background: 'var(--md-surface-container-low)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[18px] font-bold tracking-tight" style={{ color: 'var(--md-on-surface)' }}>
                {isZh ? '快速记药' : 'Quick Dose'}
              </h2>
              <button
                type="button"
                onClick={() => setQuickSetupOpen(true)}
                className="px-4 py-1.5 rounded-full text-xs font-bold transition-all active:scale-95"
                style={{
                  background: 'var(--md-primary-container)',
                  color: 'var(--md-on-primary-container)',
                }}
              >
                {isZh ? '记药设置' : 'Setup'}
              </button>
            </div>

            {quickPresets.length === 0 ? (
              <div className="flex items-center justify-between gap-3 py-1">
                <div className="min-w-0">
                  <p className="text-sm font-bold truncate" style={{ color: 'var(--md-on-surface)' }}>
                    {isZh ? '暂未配置快捷用药' : 'No quick doses configured'}
                  </p>
                  <p className="text-xs truncate mt-0.5" style={{ color: 'var(--md-on-surface-variant)' }}>
                    {isZh ? '点击「记药设置」放入日常服用的药物' : 'Tap Setup to add your routine meds'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setQuickSetupOpen(true)}
                  className="shrink-0 px-3.5 py-2 rounded-2xl text-xs font-bold inline-flex items-center gap-1 transition active:scale-95"
                  style={{
                    background: 'var(--md-tertiary-container)',
                    color: 'var(--md-on-tertiary-container)',
                  }}
                >
                  <Plus size={14} strokeWidth={2.5} />
                  <span>{isZh ? '配置' : 'Add'}</span>
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {quickPresets.map(preset => {
                  const iconBg =
                    preset.route === Route.injection ? 'var(--md-primary-container)' :
                    isAntiandrogen(preset.ester) ? 'var(--md-tertiary-container)' :
                    'var(--md-secondary-container)';
                  const iconFg =
                    preset.route === Route.injection ? 'var(--md-on-primary-container)' :
                    isAntiandrogen(preset.ester) ? 'var(--md-on-tertiary-container)' :
                    'var(--md-on-secondary-container)';
                  const title =
                    preset.route === Route.patchRemove ? t('route.patchRemove') :
                    (preset.route === Route.gel && preset.extras?.[ExtraKey.gelProductId] !== undefined
                      ? (() => {
                          const gp = allGels.find(p => p.id === preset.extras[ExtraKey.gelProductId]);
                          return gp ? (gp.name || t(gp.nameKey)) : t(`ester.${preset.ester}`);
                        })()
                      : t(`ester.${preset.ester}`));
                  const doseText = formatPresetDoseText(preset);
                  const lastMatch = findLastMatchingDose(preset);
                  const intervalLbl = formatIntervalLabel(preset.intervalHours, isZh);
                  const timeOrCycle = lastMatch
                    ? formatTimeAgo(lastMatch.timeH)
                    : (intervalLbl || (isZh ? '尚未记录' : 'Not logged yet'));
                  const isLogged = justLoggedId === preset.id;

                  return (
                    <div key={preset.id} className="flex items-center gap-3">
                      <div
                        className="w-11 h-11 rounded-[14px] flex items-center justify-center shrink-0"
                        style={{ background: iconBg, color: iconFg }}
                      >
                        {getRouteIcon(preset.route)}
                      </div>

                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-bold truncate" style={{ color: 'var(--md-on-surface)' }}>
                          {title}
                        </p>
                        <p className="text-xs truncate mt-0.5" style={{ color: 'var(--md-on-surface-variant)' }}>
                          {doseText ? `${doseText} · ` : ''}
                          {t(`route.${preset.route}`)}
                          {` · ${timeOrCycle}`}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleQuickLogPreset(preset)}
                        className="shrink-0 px-4 py-2.5 rounded-2xl text-sm font-bold transition-all active:scale-95 inline-flex items-center gap-1"
                        style={{
                          background: 'var(--md-tertiary-container)',
                          color: 'var(--md-on-tertiary-container)',
                        }}
                      >
                        {isLogged ? (
                          <>
                            <Check size={15} strokeWidth={2.5} />
                            <span>{isZh ? '已记' : 'Done'}</span>
                          </>
                        ) : (
                          <span>{isZh ? '记药' : 'Log'}</span>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="w-full min-w-0 overflow-x-hidden px-4 lg:px-8 pb-6 max-w-5xl mx-auto"
        style={{ background: 'var(--md-surface)', overscrollBehaviorX: 'none' }}>
        <ResultChart
          sim={simulation}
          events={events}
          onPointClick={onEditEvent}
          labResults={labResults}
          simCI={simCI}
          baselineE2PGmL={baselineE2PGmL}
          nowH={h}
          onShareImage={() => setShareImageOpen(true)}
        />
      </main>

      <ShareImageModal
        isOpen={shareImageOpen}
        onClose={() => setShareImageOpen(false)}
        events={events}
        labResults={labResults}
        simulation={simulation}
        simCI={simCI}
        baselineE2PGmL={baselineE2PGmL}
      />

      <QuickDoseSetupModal
        isOpen={quickSetupOpen}
        onClose={() => setQuickSetupOpen(false)}
        presets={quickPresets}
        onChangePresets={handleUpdateQuickPresets}
      />
    </>
  );
};

export default OverviewView;
