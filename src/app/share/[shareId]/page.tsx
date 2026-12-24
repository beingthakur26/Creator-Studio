import { createSupabaseRepositories } from '@/data/supabase/repositories';
import { getSupabasePublicEnv } from '@/lib/supabase/config';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export default async function PublicSharePage({
  params,
}: {
  params: Promise<{ shareId: string }>;
}) {
  const { shareId } = await params;

  if (!getSupabasePublicEnv().configured) {
    return (
      <div className="mx-auto max-w-2xl py-10">
        <div className="rounded-2xl border border-line bg-surface p-6 text-center">
          <h1 className="text-lg font-semibold text-fg">Share unavailable</h1>
          <p className="mt-1 text-sm text-fg-secondary">
            Supabase is not configured on this instance.
          </p>
        </div>
      </div>
    );
  }

  let share = null;
  try {
    const supabase = await createSupabaseServerClient();
    const repos = createSupabaseRepositories(supabase);
    share = await repos.sharedLinks.getPublicShare(shareId);
  } catch {
    share = null;
  }

  if (!share) {
    return (
      <div className="mx-auto max-w-2xl py-10">
        <div className="rounded-2xl border border-line bg-surface p-8 text-center">
          <h1 className="text-lg font-semibold text-fg">Share link expired or revoked</h1>
          <p className="mt-1.5 text-sm text-fg-secondary">
            This read-only link is no longer valid or does not exist.
          </p>
        </div>
      </div>
    );
  }

  return (
    <article className="mx-auto max-w-3xl space-y-6">
      <header className="rounded-2xl border border-line bg-surface p-6">
        <div className="flex flex-wrap items-center gap-2">
          {share.channel_name ? (
            <span className="rounded-lg border border-accent/40 bg-accent-soft px-2.5 py-0.5 text-xs font-medium text-accent">
              {share.channel_name}
            </span>
          ) : null}
          {share.stage ? (
            <span className="rounded-lg border border-line bg-canvas px-2.5 py-0.5 font-mono text-xs text-fg-secondary">
              {share.stage}
            </span>
          ) : null}
          <span className="ml-auto font-mono text-[11px] text-fg-muted">
            Read-only snapshot
          </span>
        </div>

        <h1 className="mt-3 text-2xl font-semibold tracking-tight text-fg">
          {share.title}
        </h1>
        {share.summary ? (
          <p className="mt-2 text-sm leading-relaxed text-fg-secondary">
            {share.summary}
          </p>
        ) : null}
      </header>

      {share.include_script && share.script_body ? (
        <section className="rounded-2xl border border-line bg-surface p-6">
          <h2 className="border-b border-line-subtle pb-3 text-sm font-semibold text-fg">
            Script
          </h2>
          <pre className="mt-4 whitespace-pre-wrap font-sans text-sm leading-relaxed text-fg-secondary">
            {share.script_body}
          </pre>
        </section>
      ) : null}

      {share.include_edit_notes && share.edit_notes ? (
        <section className="rounded-2xl border border-line bg-surface p-6">
          <h2 className="border-b border-line-subtle pb-3 text-sm font-semibold text-fg">
            Edit Notes
          </h2>
          <pre className="mt-4 whitespace-pre-wrap font-sans text-sm leading-relaxed text-fg-secondary">
            {share.edit_notes}
          </pre>
        </section>
      ) : null}
    </article>
  );
}
