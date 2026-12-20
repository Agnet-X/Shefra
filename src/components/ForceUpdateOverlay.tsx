import { Download, RefreshCw } from 'lucide-react';
import type { Language } from '../../shared/gameTypes.ts';
import type { UpdateCheckResult } from '../lib/updateChecker.ts';

interface ForceUpdateOverlayProps {
  lang: Language;
  info: UpdateCheckResult;
  checking: boolean;
  onDownload: () => void;
  onRecheck: () => void;
}

export function ForceUpdateOverlay({
  lang,
  info,
  checking,
  onDownload,
  onRecheck,
}: ForceUpdateOverlayProps) {
  const isAr = lang === 'ar';
  const note = isAr ? info.notesAr : info.notesEn;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-5 bg-[#0B1120]/95 backdrop-blur-sm text-white"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md rounded-3xl bg-slate-900 border border-slate-700/80 p-7 text-center shadow-2xl space-y-5">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-blue-600/20 border border-blue-500/40 text-blue-400 mx-auto">
          <Download className="w-8 h-8" />
        </div>

        <div className="space-y-2">
          <h1 className="font-display text-2xl font-extrabold">
            {isAr ? 'يوجد تحديث جديد مطلوب' : 'Update Required'}
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed">
            {isAr
              ? 'لازم تحدّث لعبة شفرة لآخر إصدار عشان تقدر تلعب مع باقي اللاعبين المحدّثين.'
              : 'Please update Shefra to the latest version to play with updated players.'}
          </p>
        </div>

        <div className="flex items-center justify-center gap-3 py-2.5 px-4 rounded-xl bg-slate-800/80 border border-slate-700 text-xs font-code tabular-nums">
          <span className="text-slate-400">v{info.currentVersion}</span>
          <span className="text-slate-500">→</span>
          <span className="text-emerald-400 font-bold">v{info.latestVersion}</span>
        </div>

        {note && (
          <p className="text-xs text-slate-400 leading-relaxed bg-slate-800/50 rounded-xl p-3 border border-slate-800">
            {note}
          </p>
        )}

        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            onClick={onDownload}
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-display font-bold text-base transition-colors cursor-pointer"
          >
            <Download className="w-5 h-5" />
            <span>
              {info.platform === 'android'
                ? isAr
                  ? 'تحميل التحديث (APK)'
                  : 'Download Update (APK)'
                : isAr
                ? 'تحميل التحديث (EXE)'
                : 'Download Update (EXE)'}
            </span>
          </button>

          <button
            type="button"
            disabled={checking}
            onClick={onRecheck}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-bold transition-colors cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
            <span>{isAr ? 'تحقّق مرة أخرى' : 'Check again'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
