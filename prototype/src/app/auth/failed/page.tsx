import Link from 'next/link';

export default async function AuthFailedPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const raw = params.message;
  const message = Array.isArray(raw) ? raw[0] : raw;

  return (
    <main className="grid min-h-screen place-items-center bg-[#08090b] px-6 text-white">
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#111214] p-7 text-center">
        <h1 className="text-lg font-semibold">BizyAir 登录失败</h1>
        <p className="mt-3 text-sm leading-6 text-zinc-400">
          {message || '登录请求未能完成，请重新尝试。'}
        </p>
        <Link
          href="/login"
          className="mt-6 inline-flex h-10 items-center justify-center rounded-full bg-emerald-500 px-5 text-sm font-semibold text-zinc-950"
        >
          返回登录
        </Link>
      </div>
    </main>
  );
}
