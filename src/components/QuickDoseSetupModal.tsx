import React, { useState, useMemo } from 'react';
import { Plus, Trash2, ChevronRight } from 'lucide-react';
import Modal from './ui/Modal';
import DoseFormModal from './DoseFormModal';
import { useTranslation } from '../contexts/LanguageContext';
import { useAppData } from '../contexts/AppDataContext';
import { getRouteIcon } from '../utils/helpers';
import { getAllGelProducts } from '../utils/doseForm';
import { prefillWeightKG } from '../utils/weight';
import { DoseEvent, Ester, ExtraKey, Route as RouteEnum, isAntiandrogen } from '../../logic';
import {
    QuickDosePreset,
    formatIntervalLabel,
    formatPresetDoseText,
} from '../utils/quickDosePresets';

interface QuickDoseSetupModalProps {
    isOpen: boolean;
    onClose: () => void;
    presets: QuickDosePreset[];
    onChangePresets: (next: QuickDosePreset[]) => void;
}

const QuickDoseSetupModal: React.FC<QuickDoseSetupModalProps> = ({
    isOpen,
    onClose,
    presets,
    onChangePresets,
}) => {
    const { t, lang } = useTranslation();
    const { events, gelProducts } = useAppData();
    const isZh = lang === 'zh' || lang === 'zh-TW';

    const [editingPresetId, setEditingPresetId] = useState<string | null>(null);
    const [isEditorOpen, setIsEditorOpen] = useState(false);
    const [draftIntervalHours, setDraftIntervalHours] = useState<number | undefined>(24);

    const allGels = useMemo(() => getAllGelProducts(gelProducts), [gelProducts]);

    const getPresetTitle = (preset: QuickDosePreset): string => {
        if (preset.route === RouteEnum.patchRemove) return t('route.patchRemove');
        if (preset.route === RouteEnum.gel && preset.extras?.[ExtraKey.gelProductId] !== undefined) {
            const gp = allGels.find(p => p.id === preset.extras[ExtraKey.gelProductId]);
            if (gp) return gp.name || t(gp.nameKey);
        }
        return t(`ester.${preset.ester}`);
    };

    const editingEventAdapter = useMemo<DoseEvent | null>(() => {
        if (!editingPresetId) return null;
        const found = presets.find(p => p.id === editingPresetId);
        if (!found) return null;
        return {
            id: found.id,
            timeH: Date.now() / 3600000,
            route: found.route,
            ester: found.ester,
            doseMG: found.doseMG,
            weightKG: found.weightKG ?? prefillWeightKG(events),
            extras: { ...(found.extras || {}) },
        };
    }, [editingPresetId, presets, events]);

    const handleOpenAdd = () => {
        setEditingPresetId(null);
        setDraftIntervalHours(24);
        setIsEditorOpen(true);
    };

    const handleOpenEdit = (preset: QuickDosePreset) => {
        setEditingPresetId(preset.id);
        setDraftIntervalHours(preset.intervalHours);
        setIsEditorOpen(true);
    };

    const handleSaveFromDoseForm = (savedEvent: DoseEvent) => {
        const nextItem: QuickDosePreset = {
            id: editingPresetId ?? savedEvent.id,
            route: savedEvent.route,
            ester: savedEvent.ester,
            doseMG: savedEvent.doseMG,
            weightKG: savedEvent.weightKG,
            extras: { ...(savedEvent.extras || {}) },
            intervalHours: draftIntervalHours,
        };
        if (editingPresetId) {
            onChangePresets(presets.map(p => (p.id === editingPresetId ? nextItem : p)));
        } else {
            onChangePresets([...presets, nextItem]);
        }
        setIsEditorOpen(false);
        setEditingPresetId(null);
    };

    const handleDeletePreset = (id: string) => {
        onChangePresets(presets.filter(p => p.id !== id));
        if (editingPresetId === id) {
            setIsEditorOpen(false);
            setEditingPresetId(null);
        }
    };

    return (
        <>
            <Modal
                isOpen={isOpen && !isEditorOpen}
                onClose={onClose}
                title={isZh ? '记药设置 · 快捷药物管理' : 'Quick Dose Setup'}
                footer={
                    <div className="flex items-center justify-between gap-3">
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-5 h-10 rounded-full text-xs font-bold transition active:scale-95"
                            style={{
                                background: 'var(--md-surface-container-high)',
                                color: 'var(--md-on-surface-variant)',
                            }}
                        >
                            {isZh ? '完成' : 'Done'}
                        </button>
                        <button
                            type="button"
                            onClick={handleOpenAdd}
                            className="inline-flex items-center justify-center gap-1.5 px-5 h-10 rounded-full text-xs font-bold transition active:scale-95"
                            style={{
                                background: 'var(--md-primary)',
                                color: 'var(--md-on-primary)',
                            }}
                        >
                            <Plus size={15} strokeWidth={2.5} />
                            <span>{isZh ? '添加快捷药物' : 'Add Quick Dose'}</span>
                        </button>
                    </div>
                }
            >
                <div className="space-y-3 py-1">
                    <p className="text-xs leading-relaxed" style={{ color: 'var(--md-on-surface-variant)' }}>
                        {isZh
                            ? '配置放入概览页「快速记药」栏的常用药物（如每 2 天一次的 CPA、每 24 小时一次的凝胶）。点击条目可调整该药物的具体给药信息与周期。'
                            : 'Configure your regular medications shown in the Quick Dose card on Overview. Tap any item to adjust its dose details and interval.'}
                    </p>

                    {presets.length === 0 ? (
                        <div
                            className="rounded-[24px] py-10 px-4 text-center space-y-2"
                            style={{ background: 'var(--md-surface-container-low)' }}
                        >
                            <p className="text-sm font-medium" style={{ color: 'var(--md-on-surface-variant)' }}>
                                {isZh ? '暂未添加快捷药物' : 'No quick-dose medications configured yet'}
                            </p>
                            <p className="text-xs" style={{ color: 'var(--md-outline)' }}>
                                {isZh ? '点击下方「+ 添加快捷药物」加入常用方案' : 'Tap "+ Add Quick Dose" below to add one'}
                            </p>
                        </div>
                    ) : (
                        <div
                            className="rounded-[24px] p-3 space-y-2"
                            style={{ background: 'var(--md-surface-container-low)' }}
                        >
                            {presets.map(preset => {
                                const iconBg =
                                    preset.route === RouteEnum.injection ? 'var(--md-primary-container)' :
                                    isAntiandrogen(preset.ester) ? 'var(--md-tertiary-container)' :
                                    'var(--md-secondary-container)';
                                const iconFg =
                                    preset.route === RouteEnum.injection ? 'var(--md-on-primary-container)' :
                                    isAntiandrogen(preset.ester) ? 'var(--md-on-tertiary-container)' :
                                    'var(--md-on-secondary-container)';
                                const doseText = formatPresetDoseText(preset);
                                const e2EquivText =
                                    preset.ester !== Ester.E2 && !isAntiandrogen(preset.ester) && preset.route !== RouteEnum.patchRemove && !preset.extras?.[ExtraKey.releaseRateUGPerDay]
                                        ? ` (${isZh ? '等效 E2' : 'E2 eq.'} ${parseFloat(preset.doseMG.toFixed(2))} mg)`
                                        : '';
                                const intervalLbl = formatIntervalLabel(preset.intervalHours, isZh);

                                return (
                                    <div
                                        key={preset.id}
                                        className="rounded-[18px] px-3 py-2.5 flex items-center gap-3 transition"
                                        style={{ background: 'var(--md-surface-container-lowest)' }}
                                    >
                                        <button
                                            type="button"
                                            onClick={() => handleOpenEdit(preset)}
                                            className="flex-1 min-w-0 flex items-center gap-3 text-left active:scale-[0.99] transition"
                                        >
                                            <div
                                                className="w-10 h-10 rounded-[14px] flex items-center justify-center shrink-0"
                                                style={{ background: iconBg, color: iconFg }}
                                            >
                                                {getRouteIcon(preset.route)}
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <p className="text-sm font-bold truncate" style={{ color: 'var(--md-on-surface)' }}>
                                                    {getPresetTitle(preset)}
                                                </p>
                                                <p className="text-xs truncate mt-0.5" style={{ color: 'var(--md-on-surface-variant)' }}>
                                                    {doseText ? `${doseText}${e2EquivText} · ` : ''}
                                                    {t(`route.${preset.route}`)}
                                                    {intervalLbl ? ` · ${intervalLbl}` : ''}
                                                </p>
                                            </div>
                                            <ChevronRight size={16} className="shrink-0" style={{ color: 'var(--md-primary)' }} />
                                        </button>

                                        <button
                                            type="button"
                                            onClick={() => handleDeletePreset(preset.id)}
                                            aria-label={t('btn.delete') || 'Delete'}
                                            className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition active:scale-90"
                                            style={{
                                                background: 'var(--md-error-container)',
                                                color: 'var(--md-on-error-container)',
                                            }}
                                        >
                                            <Trash2 size={14} />
                                        </button>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            </Modal>

            <DoseFormModal
                isOpen={isEditorOpen}
                onClose={() => {
                    setIsEditorOpen(false);
                    setEditingPresetId(null);
                }}
                eventToEdit={editingEventAdapter}
                onSave={handleSaveFromDoseForm}
                onDelete={editingPresetId ? handleDeletePreset : undefined}
                presetMode={true}
                presetIntervalHours={draftIntervalHours}
                onPresetIntervalChange={setDraftIntervalHours}
            />
        </>
    );
};

export default QuickDoseSetupModal;
