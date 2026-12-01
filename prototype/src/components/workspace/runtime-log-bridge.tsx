'use client';

import { useEffect } from 'react';
import { recordRuntimeLog } from '@/features/settings/runtime-log-store';

export function RuntimeLogBridge() {
  useEffect(() => {
    const onError = (event: ErrorEvent) => {
      recordRuntimeLog('ERROR', 'window', event.message, {
        filename: event.filename,
        line: event.lineno,
        column: event.colno,
      });
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;
      recordRuntimeLog(
        'ERROR',
        'promise',
        reason instanceof Error ? reason.message : String(reason),
        reason instanceof Error ? { stack: reason.stack } : undefined,
      );
    };
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, []);

  return null;
}
