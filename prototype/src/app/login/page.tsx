import type { Metadata } from 'next';
import { LoginForm } from './login-form';

export const metadata: Metadata = {
  title: '登录 | Unlimited Works',
  description: '使用 BizyAir 账号登录 Unlimited Works',
};

function safeNextPath(value: string | string[] | undefined) {
  const next = Array.isArray(value) ? value[0] : value;
  return next?.startsWith('/') && !next.startsWith('//') ? next : '/';
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const nextPath = safeNextPath(params.next);

  return (
    <main className="relative grid min-h-screen overflow-hidden bg-[#08090b] text-white lg:grid-cols-[1.05fr_.95fr]">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_22%_25%,rgba(16,185,129,.13),transparent_30%),radial-gradient(circle_at_78%_65%,rgba(59,130,246,.10),transparent_34%)]" />
      <section className="relative hidden min-h-screen overflow-hidden border-r border-white/[.06] lg:block">
        <div className="absolute inset-0 bg-[linear-gradient(135deg,#0c1310_0%,#070809_58%,#101114_100%)]" />
        <div className="absolute inset-0 opacity-35 [background-image:radial-gradient(circle,rgba(255,255,255,.13)_1px,transparent_1px)] [background-size:28px_28px]" />
        <div className="relative flex h-full flex-col justify-between p-14">
          <div className="flex items-center gap-3">
            <img src="/logo_dark.ico" alt="" className="size-9" />
            <span className="text-sm font-semibold tracking-wide">
              Unlimited Works
            </span>
          </div>
          <div className="max-w-[560px] pb-14">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/[.07] px-3 py-1.5 text-[10px] font-medium text-emerald-300">
              BizyAir account connection
            </div>
            <h1 className="text-[42px] font-semibold leading-[1.08] tracking-[-.03em]">
              One account for models,
              <br />
              balance and canvas.
            </h1>
            <p className="mt-5 max-w-[460px] text-sm leading-7 text-zinc-400">
              登录后直接使用 BizyAir 的模型、账户余额和任务服务。模型调用由
              BizyAir 计费，Unlimited Works 只负责创作与工作流体验。
            </p>
          </div>
        </div>
      </section>

      <section className="relative flex min-h-screen items-center justify-center px-6 py-12">
        <div className="w-full max-w-[430px]">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <img src="/logo_dark.ico" alt="" className="size-8" />
            <span className="text-sm font-semibold">Unlimited Works</span>
          </div>
          <h2 className="text-2xl font-semibold tracking-tight">
            登录 Unlimited Works
          </h2>
          <p className="mt-2 text-sm leading-6 text-zinc-500">
            账号、余额和模型额度由 BizyAir 提供。
          </p>
          <div className="mt-8">
            <LoginForm nextPath={nextPath} />
          </div>
          <p className="mt-8 text-center text-[10px] leading-5 text-zinc-600">
            登录即表示你同意 BizyAir 的服务条款与隐私政策。
          </p>
        </div>
      </section>
    </main>
  );
}
