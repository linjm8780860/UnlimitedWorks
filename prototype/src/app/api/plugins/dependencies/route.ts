import { NextResponse } from 'next/server';
import {
  PLUGIN_DEPENDENCY_REQUIREMENTS,
} from '@/features/plugins/plugin-dependencies';
import { checkPluginDependencyStatus } from '@/lib/plugin-dependency-health.server';

export async function GET() {
  const results = await Promise.all(
    Object.keys(PLUGIN_DEPENDENCY_REQUIREMENTS).map(
      checkPluginDependencyStatus,
    ),
  );
  return NextResponse.json({
    results: results.filter((result) => result !== undefined),
  });
}
