import { useState } from 'react';
import { Download } from 'lucide-react';
import { usePWAInstall } from '@/src/hooks/usePWAInstall';
import { Modal } from './ui/Primitives';

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={
          compact
            ? 'flex items-center gap-2 w-full px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap'
            : 'inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap'
        }
      >
        <Download className="w-4 h-4 shrink-0" />
        Install app
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          Install on iOS
        </button>
        <Modal
          open={showIOSGuide}
          title="Install Channel Studio"
          onClose={() => setShowIOSGuide(false)}
          maxWidth="max-w-sm"
        >
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            1. Tap the <strong>Share</strong> button in Safari.
            <br />
            2. Scroll down and select <strong>Add to Home Screen</strong>.
            <br />
            3. Launch Channel Studio straight from your home screen with offline shell support.
          </p>
          <button
            type="button"
            onClick={() => setShowIOSGuide(false)}
            className="mt-5 w-full py-2 text-sm font-medium rounded-lg bg-slate-900 text-white dark:bg-white dark:text-slate-900"
          >
            Done
          </button>
        </Modal>
      </>
    );
  }

  return null;
}
