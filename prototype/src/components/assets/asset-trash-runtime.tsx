'use client';

import { useEffect, useRef } from 'react';
import { useAssetStore } from '@/features/assets/asset-store';
import { useSettingsStore } from '@/features/settings/settings-store';
import { useShellStore } from '@/features/app-shell/shell-store';
import { recordRuntimeLog } from '@/features/settings/runtime-log-store';

export function AssetTrashRuntime() {
  const hydrateAssets = useAssetStore((state) => state.hydrateAssets);
  const removeAsset = useAssetStore((state) => state.removeAsset);
  const retentionDays = useSettingsStore((state) => state.trashRetentionDays);
  const pushToast = useShellStore((state) => state.pushToast);
  const lastRetentionRef = useRef<number | null>(null);

  useEffect(() => {
    if (retentionDays <= 0 || lastRetentionRef.current === retentionDays) {
      return;
    }
    lastRetentionRef.current = retentionDays;
    void hydrateAssets()
      .then(async () => {
        const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
        const stale = useAssetStore
          .getState()
          .assets.filter(
            (asset) => asset.trashedAt && asset.trashedAt < cutoff,
          );
        for (const asset of stale) {
          await removeAsset(asset.id);
        }
        if (stale.length === 0) return;
        recordRuntimeLog(
          'INFO',
          'asset-trash',
          'Purged expired trashed assets',
          { count: stale.length, retentionDays },
        );
        pushToast(
          `已自动清理 ${stale.length} 个超过 ${retentionDays} 天的回收站资产。`,
          'default',
          '回收站保留策略',
        );
      })
      .catch((error) =>
        recordRuntimeLog(
          'ERROR',
          'asset-trash',
          error instanceof Error ? error.message : String(error),
        ),
      );
  }, [hydrateAssets, pushToast, removeAsset, retentionDays]);

  return null;
}
