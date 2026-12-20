import { X } from 'lucide-react';
import type { Language } from '../../shared/gameTypes.ts';
import { TRANSLATIONS } from '../lib/i18n.ts';

interface RulesModalProps {
  lang: Language;
  open: boolean;
  onClose: () => void;
}

export function RulesModal({ lang, open, onClose }: RulesModalProps) {
  if (!open) return null;
  const t = TRANSLATIONS[lang];
  const isAr = lang === 'ar';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm animate-pop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-2xl max-h-[85vh] overflow-y-auto shefra-scroll rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 flex items-center justify-between px-6 py-4 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800">
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            {isAr ? 'قواعد لعبة شفرة' : 'Shefra Game Rules'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
          <section>
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white mb-2">
              {isAr ? 'توزيع الكروت على اللوحة' : 'Board Composition'}
            </h3>
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-center tabular-nums">
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-xs font-bold text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="py-2.5 px-3">{isAr ? 'الوضع' : 'Mode'}</th>
                    <th className="py-2.5 px-3">{isAr ? 'البادي' : 'First'}</th>
                    <th className="py-2.5 px-3">{isAr ? 'التاني' : 'Other'}</th>
                    <th className="py-2.5 px-3">💣</th>
                    <th className="py-2.5 px-3">🪞</th>
                    <th className="py-2.5 px-3">{isAr ? 'محايد' : 'Neutral'}</th>
                    <th className="py-2.5 px-3">{isAr ? 'المجموع' : 'Total'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  <tr>
                    <td className="py-2.5 px-3 font-semibold">{isAr ? 'عادي 5×5' : 'Normal 5×5'}</td>
                    <td className="py-2.5 px-3">9</td>
                    <td className="py-2.5 px-3">8</td>
                    <td className="py-2.5 px-3">1</td>
                    <td className="py-2.5 px-3">2</td>
                    <td className="py-2.5 px-3">5</td>
                    <td className="py-2.5 px-3 font-bold">25</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-3 font-semibold">{isAr ? 'كبير 7×6' : 'Big 7×6'}</td>
                    <td className="py-2.5 px-3">15</td>
                    <td className="py-2.5 px-3">14</td>
                    <td className="py-2.5 px-3">2</td>
                    <td className="py-2.5 px-3">2</td>
                    <td className="py-2.5 px-3">9</td>
                    <td className="py-2.5 px-3 font-bold">42</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              {isAr ? '💣 القنبلة' : '💣 Bomb Penalty'}
            </h3>
            {isAr ? (
              <ul className="list-disc list-inside space-y-1">
                <li>الوضع العادي (والقنبلة الأولى في الوضع الكبير): ينتهي الدور فوراً، ويختار قائد الفريق الخصم كارتاً من كروت فريقه ليتكشف ويتحسب له خلال 10 ثوانٍ (أو عشوائياً).</li>
                <li>قاعدة الأمان: إذا بقي للخصم كارت واحد فقط، لا يُكشف الكارت ويكتفى بإنهاء الدور.</li>
                <li>القنبلة الثانية في الوضع الكبير: خسارة فورية للفريق الذي فتحها (الحماية لا تحمي منها).</li>
              </ul>
            ) : (
              <ul className="list-disc list-inside space-y-1">
                <li>Normal mode (and 1st bomb in Big mode): turn ends immediately; opponent Spymaster has 10s to pick one of their own unrevealed cards to reveal (random on timeout).</li>
                <li>Safety rule: if the opponent has exactly 1 card left, no card is revealed — turn only ends.</li>
                <li>Big mode 2nd bomb: instant loss for the team that revealed it (Shield does NOT protect).</li>
              </ul>
            )}
          </section>

          <section className="space-y-1.5">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              {isAr ? '🪞 العاكس' : '🪞 Reflector'}
            </h3>
            {isAr ? (
              <ul className="list-disc list-inside space-y-1">
                <li>يستمر الدور، ويتفعّل الانعكاس على التخمين القادم مباشرة.</li>
                <li>يُستبدل مكان العاكس فوراً بكارت مخفي جديد بلون الفريق الخصم (يزداد هدف الخصم +1) وتُحدَّث خريطة القائدين لحظياً.</li>
                <li>إذا كان التخمين القادم كارتاً لفريقك، يُكشف بلون الخصم ويُحسب له وينتهي الدور.</li>
                <li>الحماية تلغي تأثير العاكس وتُستهلك.</li>
              </ul>
            ) : (
              <ul className="list-disc list-inside space-y-1">
                <li>Turn continues and reflection arms for the very next guess.</li>
                <li>The Reflector cell is immediately replaced by a new hidden opponent-colored card (+1 target for opponent); leaders see the highlight instantly.</li>
                <li>If your next guess is your own card, it flips to the opponent color and ends the turn.</li>
                <li>Shield cancels the reflection effect and is consumed (card still swaps).</li>
              </ul>
            )}
          </section>

          <section className="space-y-1.5">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              {isAr ? '🛡️ الحماية' : '🛡️ Shield'}
            </h3>
            {isAr ? (
              <ul className="list-disc list-inside space-y-1">
                <li>تحصل على درع حماية بعد تخمينين صحيحين متتاليين من كروت فريقك في نفس الدور (بحد أقصى درع واحد للفريق).</li>
                <li>تحمي من: كارت الخصم (يبقى محسوباً له لكن دورك يستمر)، المحايد، العاكس، وعقاب القنبلة العادية.</li>
              </ul>
            ) : (
              <ul className="list-disc list-inside space-y-1">
                <li>Earn 1 Shield by making 2 consecutive own-team guesses within the same turn (max 1 stored per team).</li>
                <li>Protects against: opponent card (still counts for them, turn continues), neutral, reflector effect, and normal bomb penalty.</li>
              </ul>
            )}
          </section>

          <section className="space-y-1.5">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              {isAr ? 'قواعد التلميح' : 'Clue Rules'}
            </h3>
            {isAr ? (
              <p>كلمة واحدة + رقم (0–9، تمنحك الرقم + 1 من التخمينات). يُسمح بالإيموجي ككلمة بحد أقصى 3 إيموجي. يُمنع تطابق التلميح مع أي كلمة غير مكشوفة أو احتواؤها (مع توحيد أ/إ/آ ← ا، ة ← ه، ى ← ي وحذف التشكيل).</p>
            ) : (
              <p>One word + number (0–9, granting number + 1 guesses). Emojis count as one word (max 3). Clues cannot equal, contain, or be contained in any unrevealed board word (Arabic diacritics/forms and Latin case are normalized).</p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
