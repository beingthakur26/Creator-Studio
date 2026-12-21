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
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  IconButton,
  Input,
  LoadingRows,
  Modal,
  Select,
  Tabs,
  Textarea,
  type BadgeVariant,
} from '@/src/components/ui/Primitives';
import { useStudio } from '@/src/contexts/StudioContext';
import { channelNoteRepo } from '@/src/data/repositories';
import { formatDateShort, isValidSafeUrl } from '@/src/lib/utils';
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

const SPONSOR_STATUSES: { value: SponsorStatus; label: string; variant: BadgeVariant }[] = [
  { value: 'lead', label: 'Lead', variant: 'default' },
  { value: 'negotiating', label: 'Negotiating', variant: 'warning' },
  { value: 'confirmed', label: 'Confirmed', variant: 'info' },
  { value: 'filmed', label: 'Filmed', variant: 'info' },
  { value: 'published', label: 'Published', variant: 'accent' },
  { value: 'paid', label: 'Paid', variant: 'success' },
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
      setError(
        err instanceof Error ? err.message : 'Failed to load sponsors and affiliate links.'
      );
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
      else if (d.status === 'confirmed' || d.status === 'filmed' || d.status === 'published')
        committed += d.amount;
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
        <Card padding="sm">
          <span className="text-[11px] font-medium text-fg-secondary">Paid</span>
          <p className="mt-1 font-display text-2xl font-semibold font-mono tabular-nums text-success-text">
            {formatMoney(totals.paid, totals.currency)}
          </p>
        </Card>
        <Card padding="sm">
          <span className="text-[11px] font-medium text-fg-secondary">
            Confirmed / in progress
          </span>
          <p className="mt-1 font-display text-2xl font-semibold font-mono tabular-nums text-info-text">
            {formatMoney(totals.committed, totals.currency)}
          </p>
        </Card>
        <Card padding="sm">
          <span className="text-[11px] font-medium text-fg-secondary">
            Pipeline (leads &amp; negotiating)
          </span>
          <p className="mt-1 font-display text-2xl font-semibold font-mono tabular-nums text-fg">
            {formatMoney(totals.pipeline, totals.currency)}
          </p>
        </Card>
      </div>

      {/* Sub-tabs & action */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs<'deals' | 'affiliates'>
          variant="segmented"
          ariaLabel="Sponsors section"
          value={section}
          onChange={setSection}
          items={[
            {
              value: 'deals',
              label: 'Brand deals',
              count: deals.length,
              icon: <Handshake className="w-3.5 h-3.5" />,
            },
            {
              value: 'affiliates',
              label: 'Affiliate links',
              count: affiliates.length,
              icon: <Link2 className="w-3.5 h-3.5" />,
            },
          ]}
        />

        <Button
          variant="primary"
          size="sm"
          onClick={section === 'deals' ? openNewDeal : openNewAffiliate}
          leftIcon={<Plus className="w-3.5 h-3.5" aria-hidden="true" />}
        >
          {section === 'deals' ? 'Add sponsor deal' : 'Add affiliate link'}
        </Button>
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
          <Card padding="none" className="divide-y divide-line-subtle overflow-hidden">
            {deals.map((deal) => {
              const statusMeta =
                SPONSOR_STATUSES.find((s) => s.value === deal.status) || SPONSOR_STATUSES[0];
              const linkedVid = deal.videoId ? videoMap.get(deal.videoId) : undefined;
              return (
                <div
                  key={deal.noteId}
                  className="p-4 flex flex-wrap items-start justify-between gap-4 hover:bg-surface-hover/50 transition-colors"
                >
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="font-display text-sm font-semibold text-fg">{deal.brand}</h4>
                      <Badge variant={statusMeta.variant} size="sm">
                        {statusMeta.label}
                      </Badge>
                      {deal.dueDate && (
                        <span className="text-[11px] font-mono tabular-nums text-fg-muted">
                          Due {formatDateShort(deal.dueDate)}
                        </span>
                      )}
                    </div>
                    {deal.deliverables && (
                      <p className="text-xs text-fg-secondary leading-relaxed">
                        {deal.deliverables}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-fg-muted">
                      {linkedVid && (
                        <Link
                          to={`/channel/${channel.id}/ideas/${linkedVid.id}`}
                          className="text-info-text hover:underline truncate max-w-[240px]"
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
                          className="inline-flex items-center gap-1 hover:text-fg transition-colors"
                        >
                          Tracking link <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono tabular-nums text-sm font-semibold text-fg mr-1">
                      {formatMoney(deal.amount, deal.currency)}
                    </span>
                    <IconButton
                      label={`Edit ${deal.brand}`}
                      variant="ghost"
                      size="sm"
                      onClick={() => openEditDeal(deal)}
                      icon={<Pencil className="w-3.5 h-3.5" aria-hidden="true" />}
                    />
                    <IconButton
                      label={`Delete ${deal.brand}`}
                      variant="ghost"
                      size="sm"
                      onClick={() => void handleDeleteDeal(deal)}
                      className="hover:text-danger-text hover:bg-danger-soft"
                      icon={<Trash2 className="w-3.5 h-3.5" aria-hidden="true" />}
                    />
                  </div>
                </div>
              );
            })}
          </Card>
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
            <Card key={aff.noteId} padding="sm" className="flex flex-col justify-between gap-3">
              <div className="space-y-1.5 min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <h4 className="font-display text-sm font-semibold text-fg truncate">
                    {aff.label}
                  </h4>
                  {aff.commission && (
                    <Badge
                      variant="success"
                      size="sm"
                      mono
                      icon={<DollarSign className="w-3 h-3" />}
                    >
                      {aff.commission}
                    </Badge>
                  )}
                </div>
                <p className="text-xs font-mono text-fg-secondary truncate">{aff.url}</p>
                {aff.code && (
                  <p className="text-xs text-fg-secondary">
                    Promo code:{' '}
                    <span className="font-mono font-semibold text-fg">{aff.code}</span>
                  </p>
                )}
                {aff.notes && (
                  <p className="text-xs text-fg-muted line-clamp-2 leading-relaxed">{aff.notes}</p>
                )}
              </div>

              <div className="flex items-center justify-between pt-2.5 border-t border-line-subtle gap-2">
                <div className="flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void copyValue(aff.url, `url_${aff.noteId}`, 'affiliate link')}
                    leftIcon={
                      copiedId === `url_${aff.noteId}` ? (
                        <Check className="w-3.5 h-3.5 text-success-text" aria-hidden="true" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      )
                    }
                    className="px-2 text-info-text hover:text-info-text"
                  >
                    Copy link
                  </Button>
                  {aff.code && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void copyValue(aff.code, `code_${aff.noteId}`, 'promo code')}
                      leftIcon={
                        copiedId === `code_${aff.noteId}` ? (
                          <Check className="w-3.5 h-3.5 text-success-text" aria-hidden="true" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        )
                      }
                      className="px-2"
                    >
                      Copy code
                    </Button>
                  )}
                </div>
                <div className="flex items-center gap-0.5 shrink-0">
                  <IconButton
                    label={`Edit ${aff.label}`}
                    variant="ghost"
                    size="sm"
                    onClick={() => openEditAffiliate(aff)}
                    icon={<Pencil className="w-3.5 h-3.5" aria-hidden="true" />}
                  />
                  <IconButton
                    label={`Delete ${aff.label}`}
                    variant="ghost"
                    size="sm"
                    onClick={() => void handleDeleteAffiliate(aff)}
                    className="hover:text-danger-text hover:bg-danger-soft"
                    icon={<Trash2 className="w-3.5 h-3.5" aria-hidden="true" />}
                  />
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Sponsor Modal */}
      <Modal
        open={dealModalOpen}
        title={editingDeal ? 'Edit sponsor deal' : 'Add sponsor deal'}
        onClose={() => !saving && setDealModalOpen(false)}
        maxWidth="max-w-lg"
        footer={
          <>
            <Button
              variant="outline"
              size="md"
              disabled={saving}
              onClick={() => setDealModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" form="channel-sponsor-deal-form" variant="primary" size="md" loading={saving}>
              {saving ? 'Saving…' : 'Save deal'}
            </Button>
          </>
        }
      >
        <form
          id="channel-sponsor-deal-form"
          onSubmit={(e) => void handleSaveDeal(e)}
          className="space-y-3.5"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Brand name"
              type="text"
              required
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              placeholder="e.g. NordVPN"
            />
            <Select
              label="Status"
              value={status}
              onChange={(e) => setStatus(e.target.value as SponsorStatus)}
              options={SPONSOR_STATUSES.map((s) => ({ value: s.value, label: s.label }))}
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <Input
              label="Amount"
              type="number"
              min={0}
              step="1"
              mono
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="1500"
            />
            <Select
              label="Currency"
              mono
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              options={[
                { value: 'USD', label: 'USD' },
                { value: 'INR', label: 'INR' },
                { value: 'EUR', label: 'EUR' },
                { value: 'GBP', label: 'GBP' },
              ]}
            />
            <Input
              label="Due date"
              type="date"
              mono
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              wrapperClassName="col-span-2 sm:col-span-1"
            />
          </div>

          <Select
            label="Linked video (optional)"
            value={videoId}
            onChange={(e) => setVideoId(e.target.value)}
            placeholder="Not linked yet"
            options={channelVideos.slice(0, 100).map((v) => ({
              value: v.id,
              label: v.title,
            }))}
          />

          <Input
            label="Deliverables"
            type="text"
            value={deliverables}
            onChange={(e) => setDeliverables(e.target.value)}
            placeholder="e.g. 60s mid-roll integration + pinned comment"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Contact email"
              type="email"
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              placeholder="deals@brand.com"
            />
            <Input
              label="Tracking / brief URL"
              type="url"
              value={trackingUrl}
              onChange={(e) => setTrackingUrl(e.target.value)}
              placeholder="https://..."
            />
          </div>

          <Textarea
            label="Notes"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Approval dates, talking points, payment terms…"
          />
        </form>
      </Modal>

      {/* Affiliate Modal */}
      <Modal
        open={affModalOpen}
        title={editingAff ? 'Edit affiliate link' : 'Add affiliate link'}
        onClose={() => !saving && setAffModalOpen(false)}
        maxWidth="max-w-lg"
        footer={
          <>
            <Button
              variant="outline"
              size="md"
              disabled={saving}
              onClick={() => setAffModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" form="channel-affiliate-form" variant="primary" size="md" loading={saving}>
              {saving ? 'Saving…' : 'Save link'}
            </Button>
          </>
        }
      >
        <form
          id="channel-affiliate-form"
          onSubmit={(e) => void handleSaveAffiliate(e)}
          className="space-y-3.5"
        >
          <Input
            label="Product / program name"
            type="text"
            required
            value={affLabel}
            onChange={(e) => setAffLabel(e.target.value)}
            placeholder="e.g. Epidemic Sound"
          />
          <Input
            label="Affiliate URL"
            type="url"
            required
            value={affUrl}
            onChange={(e) => setAffUrl(e.target.value)}
            placeholder="https://..."
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Promo code (optional)"
              type="text"
              mono
              value={affCode}
              onChange={(e) => setAffCode(e.target.value)}
              placeholder="STUDIO10"
            />
            <Input
              label="Commission rate"
              type="text"
              value={affCommission}
              onChange={(e) => setAffCommission(e.target.value)}
              placeholder="e.g. 20% recurring"
            />
          </div>
          <Textarea
            label="Notes"
            rows={2}
            value={affNotes}
            onChange={(e) => setAffNotes(e.target.value)}
            placeholder="Disclosure reminder, payout threshold…"
          />
        </form>
      </Modal>
    </div>
  );
}
