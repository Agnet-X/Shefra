import { CheckCircle2, ExternalLink, Loader2 } from 'lucide-react';
import { useState } from 'react';
import type { Language } from '../../shared/gameTypes.ts';
import { signInWithGoogleForBrowserBridge } from '../lib/firebase.ts';

interface DesktopAuthBridgeProps {
  lang: Language;
  mode: 'desktop' | 'mobile';
  port?: number;
  state: string;
}

export function DesktopAuthBridge({ lang, mode, port, state }: DesktopAuthBridgeProps) {
  const isAr = lang === 'ar';
  const [status, setStatus] = useState<'idle' | 'working' | 'done' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = useState('');
  const [mobileReturnUrl, setMobileReturnUrl] = useState('');

  const handleLogin = async () => {
    setStatus('working');
    setErrorMsg('');
    try {
      const creds = await signInWithGoogleForBrowserBridge();

      if (mode === 'mobile') {
        const params = new URLSearchParams({
          state,
          idToken: creds.idToken,
        });
        if (creds.accessToken) {
          params.set('accessToken', creds.accessToken);
        }
        const deepLink = `shefra://auth?${params.toString()}`;
        setMobileReturnUrl(deepLink);
        setStatus('done');
        window.location.href = deepLink;
        return;
      }

      if (!port) {
        throw new Error('Missing loopback port');
      }

      const res = await fetch(`http://127.0.0.1:${port}/callback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          state,
          idToken: creds.idToken,
          accessToken: creds.accessToken,
        }),
      });
      if (!res.ok) {
        throw new Error('Callback rejected');
      }
      setStatus('done');
      setTimeout(() => {
        try {
          window.close();
        } catch {
          // ignore if browser blocks auto-close
        }
      }, 1200);
    } catch {
      setStatus('error');
      setErrorMsg(
        isAr
          ? 'تعذر إرسال تسجيل الدخول إلى تطبيق شفرة. تأكد إن التطبيق مفتوح وجرّب مرة تانية.'
          : 'Could not send sign-in back to the Shefra app. Make sure the app is open and try again.'
      );
    }
  };

  return (
    <main className="min-h-screen flex items-center justify-center p-6 bg-[#F3F1EC] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-7 shadow-xl text-center space-y-5">
        <div className="inline-flex items-center justify-center gap-2 font-display text-2xl font-extrabold">
          <span className="inline-block w-3.5 h-3.5 rotate-45 bg-red-700 rounded-[3px]" />
          <span>{isAr ? 'شفرة' : 'Shefra'}</span>
          <span className="inline-block w-3.5 h-3.5 bg-blue-700 rounded-full" />
        </div>

        {status === 'done' ? (
          <div className="space-y-4 py-2">
            <CheckCircle2 className="w-14 h-14 text-emerald-600 mx-auto" />
            <h1 className="font-display text-xl font-bold">
              {isAr ? 'تم تسجيل الدخول بنجاح!' : 'Signed in successfully!'}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              {mode === 'mobile'
                ? isAr
                  ? 'لو التطبيق مفتحش تلقائي، اضغط الزر بالأسفل للعودة إلى شفرة.'
                  : 'If the app did not open automatically, tap below to return to Shefra.'
                : isAr
                ? 'يمكنك الآن إغلاق هذه الصفحة والعودة إلى برنامج شفرة على سطح المكتب.'
                : 'You can close this tab and return to the Shefra desktop app.'}
            </p>
            {mode === 'mobile' && mobileReturnUrl && (
              <a
                href={mobileReturnUrl}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white font-display font-bold text-base transition-colors"
              >
                {isAr ? 'العودة إلى تطبيق شفرة' : 'Return to Shefra app'}
              </a>
            )}
          </div>
        ) : (
          <>
            <div className="space-y-2">
              <h1 className="font-display text-xl font-bold">
                {isAr ? 'تسجيل الدخول لتطبيق شفرة' : 'Sign in to Shefra App'}
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                {isAr
                  ? 'اضغط الزر بالأسفل لاختيار حساب جوجل من المتصفح والعودة تلقائياً إلى التطبيق.'
                  : 'Click below to pick a Google account in your browser and return automatically to the app.'}
              </p>
            </div>

            <button
              type="button"
              disabled={status === 'working'}
              onClick={handleLogin}
              className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3.5 rounded-2xl bg-slate-900 dark:bg-white hover:bg-slate-800 dark:hover:bg-slate-100 text-white dark:text-slate-900 font-display font-bold text-base transition-colors cursor-pointer disabled:opacity-60"
            >
              {status === 'working' ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <ExternalLink className="w-5 h-5" />
              )}
              <span>
                {status === 'working'
                  ? isAr
                    ? 'جاري تسجيل الدخول...'
                    : 'Signing in...'
                  : isAr
                  ? 'اختيار حساب جوجل'
                  : 'Choose Google account'}
              </span>
            </button>

            {status === 'error' && errorMsg && (
              <p className="text-xs font-semibold text-rose-600 dark:text-rose-400 leading-relaxed">
                {errorMsg}
              </p>
            )}
          </>
        )}
      </div>
    </main>
  );
}
