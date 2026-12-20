import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  Copy,
  DollarSign,
  ExternalLink,
  Handshake,
  Link2,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { EmptyState, ErrorBanner, LoadingRows, Modal } from '@/src/components/ui/Primitives';
import { useStudio } from '@/src/contexts/StudioContext';
import { channelNoteRepo } from '@/src/data/repositories';
import { cn, formatDateShort, isValidSafeUrl } from '@/src/lib/utils';
import type { Channel, ChannelNote, Video } from '@/src/types/models';

const SPONSOR_TAG = 'sponsor-deal';
const AFFILIATE_TAG = 'affiliate-link';

export type SponsorStatus =
  | 'lead'
  | 'negotiating'
  | 'confirmed'
  | 'filmed'
  | 'published'
  | 'paid';

const SPONSOR_STATUSES: { value: SponsorStatus; label: string; color: string }[] = [
  { value: 'lead', label: 'Lead', color: 'text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800' },
  { value: 'negotiating', label: 'Negotiating', color: 'text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40' },
  { value: 'confirmed', label: 'Confirmed', color: 'text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40' },
  { value: 'filmed', label: 'Filmed', color: 'text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/40' },
  { value: 'published', label: 'Published', color: 'text-cyan-700 dark:text-cyan-300 bg-cyan-50 dark:bg-cyan-950/40' },
  { value: 'paid', label: 'Paid', color: 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40' },
];

interface SponsorDeal {
  noteId: string;
  brand: string;
  status: SponsorStatus;
  amount: number;
  currency: string;
  videoId: string | null;
  dueDate: string;
  contactEmail: string;
  deliverables: string;
  trackingUrl: string;
  notes: string;
}

interface AffiliateLink {
  noteId: string;
  label: string;
  url: string;
  code: string;
  commission: string;
  notes: string;
}

function parseSponsorNote(note: ChannelNote): SponsorDeal | null {
  if (!note.tags?.includes(SPONSOR_TAG)) return null;
  try {
    const p = JSON.parse(note.body) as Partial<SponsorDeal> & { kind?: string };
    if (p.kind !== 'sponsor_deal' || !p.brand) return null;
    const validStatus = SPONSOR_STATUSES.some((s) => s.value === p.status)
      ? (p.status as SponsorStatus)
      : 'lead';
    return {
      noteId: note.id,
      brand: String(p.brand).slice(0, 120),
      status: validStatus,
      amount: typeof p.amount === 'number' && Number.isFinite(p.amount) ? p.amount : 0,
      currency: typeof p.currency === 'string' && p.currency.trim() ? p.currency.trim() : 'USD',
      videoId: note.videoId || null,
      dueDate: typeof p.dueDate === 'string' ? p.dueDate : '',
      contactEmail: typeof p.contactEmail === 'string' ? p.contactEmail : '',
      deliverables: typeof p.deliverables === 'string' ? p.deliverables : '',
      trackingUrl: typeof p.trackingUrl === 'string' ? p.trackingUrl : '',
      notes: typeof p.notes === 'string' ? p.notes : '',
    };
  } catch {
    return null;
  }
}

function parseAffiliateNote(note: ChannelNote): AffiliateLink | null {
  if (!note.tags?.includes(AFFILIATE_TAG)) return null;
  try {
    const p = JSON.parse(note.body) as Partial<AffiliateLink> & { kind?: string };
    if (p.kind !== 'affiliate_link' || !p.label || !p.url) return null;
    return {
      noteId: note.id,
      label: String(p.label).slice(0, 120),
      url: String(p.url),
      code: typeof p.code === 'string' ? p.code : '',
      commission: typeof p.commission === 'string' ? p.commission : '',
      notes: typeof p.notes === 'string' ? p.notes : '',
    };
  } catch {
    return null;
  }
}

function formatMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toLocaleString()}`;
  }
}

export function ChannelSponsorsTab({
  channel,
  channelVideos,
}: {
  channel: Channel;
  channelVideos: Video[];
}) {
  const { notify } = useStudio();
  const [deals, setDeals] = useState<SponsorDeal[]>([]);
  const [affiliates, setAffiliates] = useState<AffiliateLink[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [section, setSection] = useState<'deals' | 'affiliates'>('deals');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Deal modal
  const [dealModalOpen, setDealModalOpen] = useState(false);
  const [editingDeal, setEditingDeal] = useState<SponsorDeal | null>(null);
  const [brand, setBrand] = useState('');
  const [status, setStatus] = useState<SponsorStatus>('lead');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [videoId, setVideoId] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [deliverables, setDeliverables] = useState('');
  const [trackingUrl, setTrackingUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Affiliate modal
  const [affModalOpen, setAffModalOpen] = useState(false);
  const [editingAff, setEditingAff] = useState<AffiliateLink | null>(null);
  const [affLabel, setAffLabel] = useState('');
  const [affUrl, setAffUrl] = useState('');
  const [affCode, setAffCode] = useState('');
  const [affCommission, setAffCommission] = useState('');
  const [affNotes, setAffNotes] = useState('');

  const videoMap = useMemo(() => new Map(channelVideos.map((v) => [v.id, v])), [channelVideos]);

  async function loadAll() {
    setLoading(true);
    setError(null);
    try {
      const rows = await channelNoteRepo.listByChannel(channel.id);
      setDeals(rows.map(parseSponsorNote).filter((d): d is SponsorDeal => Boolean(d)));
      setAffiliates(rows.map(parseAffiliateNote).filter((a): a is AffiliateLink => Boolean(a)));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load sponsors and affiliate links.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, [channel.id]);

  const totals = useMemo(() => {
    let paid = 0;
    let committed = 0;
    let pipeline = 0;
    for (const d of deals) {
      if (d.status === 'paid') paid += d.amount;
      else if (d.status === 'confirmed' || d.status === 'filmed' || d.status === 'published') committed += d.amount;
      else pipeline += d.amount;
    }
    const primaryCurrency = deals[0]?.currency || 'USD';
    return { paid, committed, pipeline, currency: primaryCurrency };
  }, [deals]);

  function openNewDeal() {
    setEditingDeal(null);
    setBrand('');
    setStatus('lead');
    setAmount('');
    setCurrency(deals[0]?.currency || 'USD');
    setVideoId('');
    setDueDate('');
    setContactEmail('');
    setDeliverables('');
    setTrackingUrl('');
    setNotes('');
    setDealModalOpen(true);
  }

  function openEditDeal(d: SponsorDeal) {
    setEditingDeal(d);
    setBrand(d.brand);
    setStatus(d.status);
    setAmount(d.amount > 0 ? String(d.amount) : '');
    setCurrency(d.currency);
    setVideoId(d.videoId || '');
    setDueDate(d.dueDate);
    setContactEmail(d.contactEmail);
    setDeliverables(d.deliverables);
    setTrackingUrl(d.trackingUrl);
    setNotes(d.notes);
    setDealModalOpen(true);
  }

  async function handleSaveDeal(e: FormEvent) {
    e.preventDefault();
    if (!brand.trim() || saving) return;
    if (trackingUrl.trim() && !isValidSafeUrl(trackingUrl.trim())) {
      notify('Tracking URL must start with https:// or http://.', 'error');
      return;
    }
    const parsedAmount = Math.max(0, Number(amount) || 0);
    const body = JSON.stringify({
      kind: 'sponsor_deal',
      brand: brand.trim(),
      status,
      amount: parsedAmount,
      currency: currency.trim().toUpperCase() || 'USD',
      dueDate: dueDate.trim(),
      contactEmail: contactEmail.trim(),
      deliverables: deliverables.trim(),
      trackingUrl: trackingUrl.trim(),
      notes: notes.trim(),
    }).slice(0, 29500);

    setSaving(true);
    try {
      if (editingDeal) {
        await channelNoteRepo.update(editingDeal.noteId, {
          title: `Sponsor: ${brand.trim()}`.slice(0, 200),
          videoId: videoId || null,
          body,
        });
        notify('Sponsor deal updated.', 'success');
      } else {
        await channelNoteRepo.create({
          channelId: channel.id,
          videoId: videoId || null,
          title: `Sponsor: ${brand.trim()}`.slice(0, 200),
          body,
          tags: [SPONSOR_TAG],
          source: 'sponsor',
        });
        notify('Sponsor deal added.', 'success');
      }
      setDealModalOpen(false);
      await loadAll();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed to save deal.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteDeal(deal: SponsorDeal) {
    try {
      await channelNoteRepo.remove(deal.noteId);
      setDeals((prev) => prev.filter((d) => d.noteId !== deal.noteId));
      notify('Sponsor deal removed.', 'success');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed to remove deal.', 'error');
    }
  }

  function openNewAffiliate() {
    setEditingAff(null);
    setAffLabel('');
    setAffUrl('');
    setAffCode('');
    setAffCommission('');
    setAffNotes('');
    setAffModalOpen(true);
  }

  function openEditAffiliate(a: AffiliateLink) {
    setEditingAff(a);
    setAffLabel(a.label);
    setAffUrl(a.url);
    setAffCode(a.code);
    setAffCommission(a.commission);
    setAffNotes(a.notes);
    setAffModalOpen(true);
  }

  async function handleSaveAffiliate(e: FormEvent) {
    e.preventDefault();
    if (!affLabel.trim() || !affUrl.trim() || saving) return;
    if (!isValidSafeUrl(affUrl.trim())) {
      notify('Affiliate URL must start with https:// or http://.', 'error');
      return;
    }
    const body = JSON.stringify({
      kind: 'affiliate_link',
      label: affLabel.trim(),
      url: affUrl.trim(),
      code: affCode.trim(),
      commission: affCommission.trim(),
      notes: affNotes.trim(),
    }).slice(0, 29500);

    setSaving(true);
    try {
      if (editingAff) {
        await channelNoteRepo.update(editingAff.noteId, {
          title: `Affiliate: ${affLabel.trim()}`.slice(0, 200),
          body,
        });
        notify('Affiliate link updated.', 'success');
      } else {
        await channelNoteRepo.create({
          channelId: channel.id,
          videoId: null,
          title: `Affiliate: ${affLabel.trim()}`.slice(0, 200),
          body,
          tags: [AFFILIATE_TAG],
          source: 'sponsor',
        });
        notify('Affiliate link added.', 'success');
      }
      setAffModalOpen(false);
      await loadAll();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed to save affiliate link.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteAffiliate(aff: AffiliateLink) {
    try {
      await channelNoteRepo.remove(aff.noteId);
      setAffiliates((prev) => prev.filter((a) => a.noteId !== aff.noteId));
      notify('Affiliate link deleted.', 'success');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed to delete affiliate link.', 'error');
    }
  }

  async function copyValue(text: string, id: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      notify(`Copied ${label}.`, 'success');
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    } catch {
      notify('Could not copy to clipboard.', 'error');
    }
  }

  if (loading) return <LoadingRows count={4} />;

  return (
    <div className="space-y-5 max-w-5xl">
      {error && <ErrorBanner message={error} onRetry={() => void loadAll()} />}

      {/* Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-4">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Paid</span>
          <p className="mt-1 font-display text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
            {formatMoney(totals.paid, totals.currency)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-4">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Confirmed / in progress
          </span>
          <p className="mt-1 font-display text-2xl font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
            {formatMoney(totals.committed, totals.currency)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-4">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Pipeline (leads &amp; negotiating)
          </span>
          <p className="mt-1 font-display text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {formatMoney(totals.pipeline, totals.currency)}
          </p>
        </div>
      </div>

      {/* Sub-tabs & action */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-0.5">
          <button
            type="button"
            onClick={() => setSection('deals')}
            className={cn(
              'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors',
              section === 'deals'
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            )}
          >
            <Handshake className="w-3.5 h-3.5" />
            Brand deals ({deals.length})
          </button>
          <button
            type="button"
            onClick={() => setSection('affiliates')}
            className={cn(
              'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors',
              section === 'affiliates'
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            )}
          >
            <Link2 className="w-3.5 h-3.5" />
            Affiliate links ({affiliates.length})
          </button>
        </div>

        <button
          type="button"
          onClick={section === 'deals' ? openNewDeal : openNewAffiliate}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-blue-600 text-white hover:bg-blue-700"
        >
          <Plus className="w-3.5 h-3.5" />
          {section === 'deals' ? 'Add sponsor deal' : 'Add affiliate link'}
        </button>
      </div>

      {/* Deals list */}
      {section === 'deals' ? (
        deals.length === 0 ? (
          <EmptyState
            title="No brand deals yet"
            description="Track sponsors, payouts, deliverables, and linked videos for this channel."
            actionLabel="Add sponsor deal"
            onAction={openNewDeal}
          />
        ) : (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] divide-y divide-slate-100 dark:divide-slate-800/80 overflow-hidden">
            {deals.map((deal) => {
              const statusMeta = SPONSOR_STATUSES.find((s) => s.value === deal.status) || SPONSOR_STATUSES[0];
              const linkedVid = deal.videoId ? videoMap.get(deal.videoId) : undefined;
              return (
                <div
                  key={deal.noteId}
                  className="p-4 flex flex-wrap items-start justify-between gap-4 hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition-colors"
                >
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {deal.brand}
                      </h4>
                      <span className={cn('px-2 py-0.5 rounded text-[11px] font-medium', statusMeta.color)}>
                        {statusMeta.label}
                      </span>
                      {deal.dueDate && (
                        <span className="text-[11px] font-mono text-slate-500">
                          Due {formatDateShort(deal.dueDate)}
                        </span>
                      )}
                    </div>
                    {deal.deliverables && (
                      <p className="text-xs text-slate-600 dark:text-slate-300">{deal.deliverables}</p>
                    )}
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                      {linkedVid && (
                        <Link
                          to={`/channel/${channel.id}/ideas/${linkedVid.id}`}
                          className="text-blue-600 dark:text-blue-400 hover:underline truncate max-w-[240px]"
                        >
                          {linkedVid.title}
                        </Link>
                      )}
                      {deal.contactEmail && <span>{deal.contactEmail}</span>}
                      {isValidSafeUrl(deal.trackingUrl) && (
                        <a
                          href={deal.trackingUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                        >
                          Tracking link <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {formatMoney(deal.amount, deal.currency)}
                    </span>
                    <button
                      type="button"
                      onClick={() => openEditDeal(deal)}
                      aria-label={`Edit ${deal.brand}`}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteDeal(deal)}
                      aria-label={`Delete ${deal.brand}`}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : affiliates.length === 0 ? (
        <EmptyState
          title="No affiliate links yet"
          description="Save reusable affiliate URLs, promo codes, and commission rates for quick pasting into video descriptions."
          actionLabel="Add affiliate link"
          onAction={openNewAffiliate}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {affiliates.map((aff) => (
            <div
              key={aff.noteId}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-4 flex flex-col justify-between gap-3"
            >
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {aff.label}
                  </h4>
                  {aff.commission && (
                    <span className="inline-flex items-center gap-0.5 text-[11px] font-mono text-emerald-600 dark:text-emerald-400 shrink-0">
                      <DollarSign className="w-3 h-3" />
                      {aff.commission}
                    </span>
                  )}
                </div>
                <p className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                  {aff.url}
                </p>
                {aff.code && (
                  <p className="text-xs text-slate-700 dark:text-slate-300">
                    Promo code: <span className="font-mono font-semibold">{aff.code}</span>
                  </p>
                )}
                {aff.notes && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">{aff.notes}</p>
                )}
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void copyValue(aff.url, `url_${aff.noteId}`, 'affiliate link')}
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    {copiedId === `url_${aff.noteId}` ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    Copy link
                  </button>
                  {aff.code && (
                    <button
                      type="button"
                      onClick={() => void copyValue(aff.code, `code_${aff.noteId}`, 'promo code')}
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:underline"
                    >
                      {copiedId === `code_${aff.noteId}` ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      Copy code
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openEditAffiliate(aff)}
                    aria-label={`Edit ${aff.label}`}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteAffiliate(aff)}
                    aria-label={`Delete ${aff.label}`}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Sponsor Modal */}
      <Modal
        open={dealModalOpen}
        title={editingDeal ? 'Edit sponsor deal' : 'Add sponsor deal'}
        onClose={() => !saving && setDealModalOpen(false)}
        maxWidth="max-w-lg"
      >
        <form onSubmit={(e) => void handleSaveDeal(e)} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Brand name</label>
              <input
                type="text"
                required
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="e.g. NordVPN"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as SponsorStatus)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
              >
                {SPONSOR_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Amount</label>
              <input
                type="number"
                min={0}
                step="1"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="1500"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Currency</label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm font-mono"
              >
                <option value="USD">USD</option>
                <option value="INR">INR</option>
                <option value="EUR">EUR</option>
                <option value="GBP">GBP</option>
              </select>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <label className="block text-xs font-medium mb-1">Due date</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Linked video (optional)</label>
            <select
              value={videoId}
              onChange={(e) => setVideoId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
            >
              <option value="">Not linked yet</option>
              {channelVideos.slice(0, 100).map((v) => (
                <option key={v.id} value={v.id}>
                  {v.title}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Deliverables</label>
            <input
              type="text"
              value={deliverables}
              onChange={(e) => setDeliverables(e.target.value)}
              placeholder="e.g. 60s mid-roll integration + pinned comment"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Contact email</label>
              <input
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                placeholder="deals@brand.com"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Tracking / brief URL</label>
              <input
                type="url"
                value={trackingUrl}
                onChange={(e) => setTrackingUrl(e.target.value)}
                placeholder="https://..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Notes</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Approval dates, talking points, payment terms…"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => setDealModalOpen(false)}
              className="px-4 py-2 text-sm rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {saving ? 'Saving…' : 'Save deal'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Affiliate Modal */}
      <Modal
        open={affModalOpen}
        title={editingAff ? 'Edit affiliate link' : 'Add affiliate link'}
        onClose={() => !saving && setAffModalOpen(false)}
        maxWidth="max-w-lg"
      >
        <form onSubmit={(e) => void handleSaveAffiliate(e)} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium mb-1">Product / program name</label>
            <input
              type="text"
              required
              value={affLabel}
              onChange={(e) => setAffLabel(e.target.value)}
              placeholder="e.g. Epidemic Sound"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Affiliate URL</label>
            <input
              type="url"
              required
              value={affUrl}
              onChange={(e) => setAffUrl(e.target.value)}
              placeholder="https://..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Promo code (optional)</label>
              <input
                type="text"
                value={affCode}
                onChange={(e) => setAffCode(e.target.value)}
                placeholder="STUDIO10"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Commission rate</label>
              <input
                type="text"
                value={affCommission}
                onChange={(e) => setAffCommission(e.target.value)}
                placeholder="e.g. 20% recurring"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Notes</label>
            <textarea
              rows={2}
              value={affNotes}
              onChange={(e) => setAffNotes(e.target.value)}
              placeholder="Disclosure reminder, payout threshold…"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => setAffModalOpen(false)}
              className="px-4 py-2 text-sm rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {saving ? 'Saving…' : 'Save link'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
