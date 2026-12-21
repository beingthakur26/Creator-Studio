import { useState } from 'react';
import { Download } from 'lucide-react';
import { usePWAInstall } from '@/src/hooks/usePWAInstall';
import { Button, Modal } from './ui/Primitives';

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <Button
        variant={compact ? 'outline' : 'secondary'}
        size={compact ? 'sm' : 'md'}
        fullWidth={compact}
        onClick={() => void install()}
        leftIcon={<Download className="w-3.5 h-3.5" aria-hidden="true" />}
      >
        Install app
      </Button>
    );
  }

  if (isIOS) {
    return (
      <>
        <Button
          variant="outline"
          size="sm"
          fullWidth={compact}
          onClick={() => setShowIOSGuide(true)}
          leftIcon={<Download className="w-3.5 h-3.5" aria-hidden="true" />}
        >
          Install on iOS
        </Button>
        <Modal
          open={showIOSGuide}
          title="Install Channel Studio"
          onClose={() => setShowIOSGuide(false)}
          maxWidth="max-w-sm"
          footer={
            <Button variant="primary" fullWidth onClick={() => setShowIOSGuide(false)}>
              Done
            </Button>
          }
        >
          <p className="text-sm text-fg-secondary leading-relaxed">
            1. Tap the <strong className="font-semibold text-fg">Share</strong> button in Safari.
            <br />
            2. Scroll down and select <strong className="font-semibold text-fg">Add to Home Screen</strong>.
            <br />
            3. Launch Channel Studio straight from your home screen with offline shell support.
          </p>
        </Modal>
      </>
    );
  }

  return null;
}
