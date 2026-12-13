import React, { useState } from 'react';
import { Plus, AlertTriangle, ChevronDown, ChevronUp, Info } from 'lucide-react';
import { useTranslation } from '../contexts/LanguageContext';
import Toggle from '../components/ui/Toggle';
import { LabResult, PersonalModelState, EKFDiagnostics, CalibrationModel, CalibrationMode } from '../../logic';

interface LabViewProps {
  labResults: LabResult[];
  personalModel: PersonalModelState | null;
  lastDiagnostics: EKFDiagnostics | null;
  applyE2LearningToCPA: boolean;
  onSetApplyE2LearningToCPA: (enabled: boolean) => void;
  applyCPAInhibitionToE2: boolean;
  onSetApplyCPAInhibitionToE2: (enabled: boolean) => void;
  calibrationModel: CalibrationModel;
  onSetCalibrationModel: (model: CalibrationModel) => void;
  calibrationMode: CalibrationMode;
  onSetCalibrationMode: (mode: CalibrationMode) => void;
  onAddLabResult: () => void;
  onEditLabResult: (result: LabResult) => void;
  onClearLabResults: () => void;
}

const StatRow: React.FC<{ label: string; value: React.ReactNode; hint?: string }> = ({ label, value, hint }) => (
  <div className="flex items-start justify-between gap-2 py-2 border-b last:border-0" style={{ borderColor: 'color-mix(in srgb, var(--md-on-tertiary-container) 12%, transparent)' }}>
    <div className="min-w-0">
      <span className="text-xs font-medium" style={{ color: 'var(--md-on-tertiary-container)' }}>{label}</span>
      {hint && <p className="text-[11px] mt-0.5 opacity-75 leading-tight" style={{ color: 'var(--md-on-tertiary-container)' }}>{hint}</p>}
    </div>
    <div className="text-xs font-bold shrink-0 font-mono" style={{ color: 'var(--md-on-tertiary-container)' }}>{value}</div>
  </div>
);

const formatLabTimestamp = (d: Date): string => {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const LabView: React.FC<LabViewProps> = ({
  labResults,
  personalModel,
  lastDiagnostics,
  applyE2LearningToCPA,
  onSetApplyE2LearningToCPA,
  applyCPAInhibitionToE2,
  onSetApplyCPAInhibitionToE2,
  calibrationModel,
  onSetCalibrationModel,
  calibrationMode,
  onSetCalibrationMode,
  onAddLabResult,
  onEditLabResult,
  onClearLabResults,
}) => {
  const { t, lang } = useTranslation();
  const isZh = lang === 'zh' || lang === 'zh-TW';

  const [detailsExpanded, setDetailsExpanded] = useState(false);
  const [advancedExpanded, setAdvancedExpanded] = useState(false);

  const isEkfsReference = calibrationModel !== 'ekf';
  const hasModel = personalModel !== null && personalModel.observationCount > 0;
  const conv = lastDiagnostics?.convergenceScore ?? 0;
  const convPct = Math.round(conv * 100);

  const convLabel =
    !hasModel || conv < 0.15 ? t('lab.learning_conv_none') :
    conv < 0.6 ? t('lab.learning_conv_partial') :
    t('lab.learning_conv_good');

  const ampFactor = lastDiagnostics?.thetaS ?? (hasModel ? Math.exp(personalModel!.thetaMean[0]) : null);
  const clrFactor = lastDiagnostics?.thetaK ?? (hasModel ? Math.exp(personalModel!.thetaMean[1]) : null);

  const engineOptions: { id: CalibrationModel; label: string }[] = [
    { id: 'ekf', label: 'EKF' },
    { id: 'ou-kalman', label: 'OU-Kalman' },
    { id: 'hybrid-mipd', label: 'Hybrid-MIPD' },
  ];

  const activeEngineDesc =
    calibrationModel === 'ekf' ? t('lab.model_ekf_desc') :
    calibrationModel === 'ou-kalman' ? t('lab.model_ou_desc') :
    t('lab.model_mipd_desc');

  return (
    <div className="relative space-y-4 pt-5 pb-16 px-4 max-w-4xl mx-auto">
      {/* Top App Bar */}
      <div className="flex items-center justify-between gap-3 py-0.5">
        <h2 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--md-on-surface)' }}>
          {isZh ? '化验与校准' : t('lab.title')}
        </h2>
        <button
          type="button"
          onClick={onAddLabResult}
          className="inline-flex items-center justify-center gap-1 px-4 h-9 rounded-full text-xs font-bold whitespace-nowrap transition-all active:scale-95"
          style={{ background: 'var(--md-primary)', color: 'var(--md-on-primary)' }}
        >
          <Plus size={14} strokeWidth={2.5} />
          <span>{isZh ? '记录化验' : t('lab.add_title')}</span>
        </button>
      </div>

      {/* Hero Card: 个体化药代学习 (MD3 Tertiary Container) */}
      <section
        className="rounded-[28px] p-5 space-y-3.5 overflow-hidden"
        style={{
          background: 'var(--md-tertiary-container)',
          color: 'var(--md-on-tertiary-container)',
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-bold tracking-tight">
            {isZh ? '个体化药代学习' : t('lab.learning_title')}
          </h3>
          <button
            type="button"
            onClick={() => setDetailsExpanded(v => !v)}
            className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold transition active:scale-95"
            style={{
              background: 'var(--md-surface-container-lowest)',
              color: 'var(--md-tertiary)',
            }}
          >
            <span>{hasModel ? `${convPct}% ${convLabel}` : convLabel}</span>
            {detailsExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>
        </div>

        {/* Convergence Progress Track */}
        <div
          className="w-full h-2 rounded-full overflow-hidden"
          style={{ background: 'var(--md-surface-container-lowest)' }}
        >
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{
              width: `${hasModel ? Math.max(6, convPct) : 0}%`,
              background: 'var(--md-tertiary)',
            }}
          />
        </div>

        {/* Parameter Pills Row */}
        <div className="flex flex-wrap items-center gap-2">
          <span
            className="inline-flex items-center px-3 py-1.5 rounded-full text-xs font-medium"
            style={{
              background: 'var(--md-surface-container-low)',
              color: 'var(--md-on-surface)',
            }}
          >
            {isZh ? '吸收幅度' : 'Amplitude'} θ_S: {ampFactor !== null ? `${ampFactor.toFixed(2)}×` : '--'}
          </span>
          <span
            className="inline-flex items-center px-3 py-1.5 rounded-full text-xs font-medium"
            style={{
              background: 'var(--md-surface-container-low)',
              color: 'var(--md-on-surface)',
            }}
          >
            {isZh ? '清除速率' : 'Clearance'} θ_K: {clrFactor !== null ? `${clrFactor.toFixed(2)}×` : '--'}
          </span>
        </div>

        {/* Expandable Full Diagnostics Drawer (preserves 100% of original EKF diagnostics) */}
        {detailsExpanded && (
          <div
            className="pt-3 border-t space-y-2"
            style={{ borderColor: 'color-mix(in srgb, var(--md-on-tertiary-container) 15%, transparent)' }}
          >
            {isEkfsReference && (
              <div
                className="flex items-start gap-2 rounded-2xl px-3 py-2 text-[11px]"
                style={{ background: 'var(--md-surface-container-lowest)', color: 'var(--md-on-surface-variant)' }}
              >
                <Info size={14} className="shrink-0 mt-0.5" style={{ color: 'var(--md-tertiary)' }} />
                <p className="leading-relaxed">{t('lab.learning.ekf_reference')}</p>
              </div>
            )}

            <p className="text-xs opacity-80 leading-relaxed">{t('lab.learning_desc')}</p>

            {hasModel && (
              <div>
                {lastDiagnostics?.isOutlier && (
                  <div
                    className="flex items-start gap-2 rounded-2xl px-3 py-2 mb-2 text-xs"
                    style={{ background: 'var(--md-error-container)', color: 'var(--md-on-error-container)' }}
                  >
                    <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                    <p>{t('lab.learning_outlier')}</p>
                  </div>
                )}
                <StatRow
                  label={t('lab.learning_obs')}
                  value={`${personalModel!.observationCount}`}
                />
                {lastDiagnostics && (
                  <>
                    <StatRow
                      label={t('lab.learning_nis')}
                      value={`${lastDiagnostics.NIS.toFixed(2)}${lastDiagnostics.isOutlier ? ' ⚠' : ' ✓'}`}
                      hint={t('lab.learning_nis_hint')}
                    />
                    <StatRow
                      label={t('lab.learning_pred')}
                      value={`${lastDiagnostics.predictedPGmL.toFixed(1)} pg/mL`}
                      hint={t('lab.learning_pred_hint')}
                    />
                    <StatRow
                      label={t('lab.learning_obs_val')}
                      value={`${lastDiagnostics.observedPGmL.toFixed(1)} pg/mL`}
                      hint={t('lab.learning_obs_val_hint')}
                    />
                    <StatRow
                      label={t('lab.learning_ci95')}
                      value={`${lastDiagnostics.ci95Low.toFixed(0)} – ${lastDiagnostics.ci95High.toFixed(0)} pg/mL`}
                      hint={t('lab.learning_ci95_hint')}
                    />
                    <StatRow
                      label={t('lab.learning_residual')}
                      value={`${lastDiagnostics.residualLog > 0 ? '+' : ''}${lastDiagnostics.residualLog.toFixed(3)}`}
                      hint={t('lab.learning_residual_hint')}
                    />
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Calibration Engine Card */}
      <section
        className="rounded-[24px] p-4 space-y-3"
        style={{ background: 'var(--md-surface-container-low)' }}
      >
        <div className="flex items-center justify-between gap-2 px-0.5">
          <h3 className="text-sm font-bold" style={{ color: 'var(--md-on-surface)' }}>
            {isZh ? '校准引擎' : t('lab.model_selector')}
          </h3>
          <button
            type="button"
            onClick={() => setAdvancedExpanded(v => !v)}
            className="inline-flex items-center gap-1 text-xs font-bold transition"
            style={{ color: 'var(--md-primary)' }}
          >
            <span>{isZh ? '高级选项' : 'Options'}</span>
            {advancedExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>

        {/* 3-Segment Pill Switcher: EKF | OU-Kalman | Hybrid-MIPD */}
        <div
          className="grid grid-cols-3 gap-1 p-1 rounded-full"
          style={{ background: 'var(--md-surface-container-high)' }}
        >
          {engineOptions.map(opt => {
            const active = calibrationModel === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onSetCalibrationModel(opt.id)}
                className="h-8 px-2 rounded-full text-xs font-bold truncate transition-all active:scale-95"
                style={active ? {
                  background: 'var(--md-primary)',
                  color: 'var(--md-on-primary)',
                } : {
                  color: 'var(--md-on-surface-variant)',
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {/* Expandable Advanced Calibration Controls (Temporal Mode + CPA Coupling Switches) */}
        {advancedExpanded && (
          <div className="space-y-2.5 pt-1">
            <p className="text-xs px-1 leading-relaxed" style={{ color: 'var(--md-on-surface-variant)' }}>
              {activeEngineDesc}
            </p>

            {/* Causal vs Retrospective Mode */}
            <div
              className="rounded-[18px] p-3.5 space-y-2"
              style={{ background: 'var(--md-surface-container-lowest)' }}
            >
              <p className="text-xs font-bold" style={{ color: 'var(--md-on-surface)' }}>
                {t('lab.mode_selector')}
              </p>
              <div
                className="grid grid-cols-2 gap-1 p-1 rounded-full"
                style={{ background: 'var(--md-surface-container-high)' }}
              >
                <button
                  type="button"
                  onClick={() => onSetCalibrationMode('causal')}
                  className="h-8 px-2 rounded-full text-xs font-bold truncate transition"
                  style={calibrationMode === 'causal'
                    ? { background: 'var(--md-primary)', color: 'var(--md-on-primary)' }
                    : { color: 'var(--md-on-surface-variant)' }}
                >
                  {t('lab.mode_causal_label')}
                </button>
                <button
                  type="button"
                  onClick={() => onSetCalibrationMode('retrospective')}
                  className="h-8 px-2 rounded-full text-xs font-bold truncate transition"
                  style={calibrationMode === 'retrospective'
                    ? { background: 'var(--md-primary)', color: 'var(--md-on-primary)' }
                    : { color: 'var(--md-on-surface-variant)' }}
                >
                  {t('lab.mode_retrospective_label')}
                </button>
              </div>
            </div>

            {/* CPA Adherence Switch */}
            <div
              className="rounded-[18px] p-3.5 flex items-center justify-between gap-3"
              style={{ background: 'var(--md-surface-container-lowest)' }}
            >
              <div className="min-w-0">
                <p className="text-xs font-bold" style={{ color: 'var(--md-on-surface)' }}>
                  {t('lab.learning_apply_cpa')}
                </p>
                <p className="text-[11px] mt-0.5 leading-snug" style={{ color: 'var(--md-on-surface-variant)' }}>
                  {t('lab.learning_apply_cpa_desc')}
                </p>
              </div>
              <Toggle checked={applyE2LearningToCPA} onChange={onSetApplyE2LearningToCPA} />
            </div>

            {/* CPA -> E2 Clearance Inhibition Switch */}
            <div
              className="rounded-[18px] p-3.5 flex items-center justify-between gap-3"
              style={{ background: 'var(--md-surface-container-lowest)' }}
            >
              <div className="min-w-0">
                <p className="text-xs font-bold" style={{ color: 'var(--md-on-surface)' }}>
                  {t('lab.apply_cpa_inhibition')}
                </p>
                <p className="text-[11px] mt-0.5 leading-snug" style={{ color: 'var(--md-on-surface-variant)' }}>
                  {t('lab.apply_cpa_inhibition_desc')}
                </p>
              </div>
              <Toggle checked={applyCPAInhibitionToE2} onChange={onSetApplyCPAInhibitionToE2} />
            </div>
          </div>
        )}
      </section>

      {/* Historical Lab Results Card */}
      <section
        className="rounded-[24px] p-3.5 space-y-2.5"
        style={{ background: 'var(--md-surface-container-low)' }}
      >
        <div className="flex items-center justify-between px-1">
          <h3 className="text-sm font-bold" style={{ color: 'var(--md-on-surface)' }}>
            {isZh ? `历史化验单 (${labResults.length})` : `${t('lab.title')} (${labResults.length})`}
          </h3>
          {labResults.length > 0 && (
            <button
              type="button"
              onClick={onClearLabResults}
              className="text-xs font-bold transition active:scale-95"
              style={{ color: 'var(--md-error)' }}
            >
              {t('lab.clear_all')}
            </button>
          )}
        </div>

        {labResults.length === 0 ? (
          <div
            className="text-center py-10 rounded-[18px]"
            style={{
              background: 'var(--md-surface-container-lowest)',
              color: 'var(--md-on-surface-variant)',
            }}
          >
            <p className="text-xs">{t('lab.empty')}</p>
          </div>
        ) : (
          <div className="space-y-2">
            {labResults
              .slice()
              .sort((a, b) => b.timeH - a.timeH)
              .map(res => {
                const d = new Date(res.timeH * 3600000);
                return (
                  <button
                    key={res.id}
                    type="button"
                    onClick={() => onEditLabResult(res)}
                    className="w-full text-left px-3.5 py-3 rounded-[18px] flex items-center justify-between gap-3 cursor-pointer transition-all active:scale-[0.985]"
                    style={{ background: 'var(--md-surface-container-lowest)' }}
                  >
                    <div className="flex-1 min-w-0">
                      <div className="font-bold text-[17px] leading-tight truncate" style={{ color: 'var(--md-primary)' }}>
                        {res.concValue} {res.unit}
                      </div>
                      <div className="text-xs truncate mt-1" style={{ color: 'var(--md-on-surface-variant)' }}>
                        {formatLabTimestamp(d)} · {isZh ? '雌二醇 (E2)' : 'Estradiol (E2)'}
                      </div>
                    </div>
                    <span
                      className="px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0"
                      style={{
                        background: 'var(--md-primary-container)',
                        color: 'var(--md-on-primary-container)',
                      }}
                    >
                      {isZh ? '已校准' : 'Calibrated'}
                    </span>
                  </button>
                );
              })}
          </div>
        )}
      </section>
    </div>
  );
};

export default LabView;
