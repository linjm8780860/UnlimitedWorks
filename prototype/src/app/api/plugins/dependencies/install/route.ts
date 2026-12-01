import { NextResponse } from 'next/server';
import {
  createPluginDependencyInstallPlan,
  runPluginDependencyInstall,
} from '@/lib/plugin-dependency-installer.server';
import { checkPluginDependencyStatus } from '@/lib/plugin-dependency-health.server';

function pluginIdFrom(value: string | null) {
  return value?.trim() || '';
}

export async function GET(request: Request) {
  const pluginId = pluginIdFrom(
    new URL(request.url).searchParams.get('pluginId'),
  );
  const status = await checkPluginDependencyStatus(pluginId);
  if (!status) {
    return NextResponse.json({ error: 'Unknown plugin dependency' }, { status: 404 });
  }
  const plan = await createPluginDependencyInstallPlan(pluginId);
  return NextResponse.json({ status, plan });
}

export async function POST(request: Request) {
  let body: { pluginId?: string; autoInstall?: boolean };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  const pluginId = pluginIdFrom(body.pluginId ?? null);
  const before = await checkPluginDependencyStatus(pluginId);
  if (!before) {
    return NextResponse.json({ error: 'Unknown plugin dependency' }, { status: 404 });
  }
  if (before.state === 'ready') {
    return NextResponse.json({
      state: 'ready',
      status: before,
      message: 'Dependencies are already available.',
    });
  }
  const plan = await createPluginDependencyInstallPlan(pluginId);
  if (!plan) {
    return NextResponse.json({ error: 'No installation plan' }, { status: 404 });
  }
  if (!body.autoInstall || !plan.autoInstall) {
    return NextResponse.json({
      state: 'manual',
      status: before,
      plan,
    });
  }
  try {
    const output = await runPluginDependencyInstall(plan);
    const after = await checkPluginDependencyStatus(pluginId);
    return NextResponse.json({
      state: after?.state === 'ready' ? 'ready' : 'failed',
      status: after,
      output,
    });
  } catch (error) {
    return NextResponse.json(
      {
        state: 'failed',
        status: await checkPluginDependencyStatus(pluginId),
        error: error instanceof Error ? error.message : String(error),
      },
      { status: 500 },
    );
  }
}
