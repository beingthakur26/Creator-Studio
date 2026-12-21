import { useState, type FormEvent } from 'react';
import { Save } from 'lucide-react';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Table,
  TableBody,
  TableCell,
  TableEmpty,
  TableHead,
  TableHeader,
  TableRow,
} from '@/src/components/ui/Primitives';
import { activityRepo } from '@/src/data/repositories';
import { useStudio } from '@/src/contexts/StudioContext';
import { formatCompactNumber, formatDateTime } from '@/src/lib/utils';
import type { Video, VideoPerformance } from '@/src/types/models';

export function VideoMetricsTab({
  video,
  onUpdated,
}: {
  video: Video;
  onUpdated: (patch: Partial<Video>) => Promise<void>;
}) {
  const { notify } = useStudio();
  const [views, setViews] = useState(String(video.performance?.views ?? ''));
  const [likes, setLikes] = useState(String(video.performance?.likes ?? ''));
  const [comments, setComments] = useState(String(video.performance?.comments ?? ''));
  const [ctr, setCtr] = useState(String(video.performance?.ctr ?? ''));
  const [avd, setAvd] = useState(video.performance?.avgViewDuration ?? '');
  const [saving, setSaving] = useState(false);

  const history = video.performanceHistory || (video.performance ? [video.performance] : []);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    const entry: VideoPerformance = {
      views: Math.max(0, Number(views) || 0),
      likes: Math.max(0, Number(likes) || 0),
      comments: Math.max(0, Number(comments) || 0),
      ctr: Math.max(0, Number(ctr) || 0),
      avgViewDuration: avd.trim() || '00:00',
      capturedAt: new Date().toISOString(),
    };
    const nextHistory = [entry, ...history].slice(0, 50);
    setSaving(true);
    try {
      await onUpdated({ performance: entry, performanceHistory: nextHistory });
      await activityRepo.log(
        video.id,
        'metric',
        `Logged metrics snapshot (${formatCompactNumber(entry.views)} views)`
      );
      notify('Metrics snapshot saved.', 'success');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <Card padding="md">
        <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
          <CardHeader>
            <CardTitle>Log performance snapshot</CardTitle>
            <CardDescription>
              Manually record views, engagement, CTR, and average view duration snapshots over time.
            </CardDescription>
          </CardHeader>

          <CardContent className="pt-2 space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
              <Input
                label="Views"
                type="number"
                mono
                min={0}
                value={views}
                onChange={(e) => setViews(e.target.value)}
                placeholder="0"
              />
              <Input
                label="Likes"
                type="number"
                mono
                min={0}
                value={likes}
                onChange={(e) => setLikes(e.target.value)}
                placeholder="0"
              />
              <Input
                label="Comments"
                type="number"
                mono
                min={0}
                value={comments}
                onChange={(e) => setComments(e.target.value)}
                placeholder="0"
              />
              <Input
                label="CTR (%)"
                type="number"
                mono
                step="0.1"
                min={0}
                max={100}
                value={ctr}
                onChange={(e) => setCtr(e.target.value)}
                placeholder="0.0"
              />
              <Input
                label="Avg view duration"
                type="text"
                mono
                value={avd}
                onChange={(e) => setAvd(e.target.value)}
                placeholder="08:24"
              />
            </div>

            <div className="flex justify-end">
              <Button
                type="submit"
                variant="primary"
                size="md"
                loading={saving}
                leftIcon={<Save className="w-4 h-4" />}
              >
                {saving ? 'Saving…' : 'Record snapshot'}
              </Button>
            </div>
          </CardContent>
        </form>
      </Card>

      <Card padding="none" className="overflow-hidden">
        <div className="px-4 py-3 border-b border-line-subtle">
          <h4 className="cs-card-title">Snapshot history</h4>
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Captured</TableHead>
              <TableHead align="right">Views</TableHead>
              <TableHead align="right">Likes</TableHead>
              <TableHead align="right">Comments</TableHead>
              <TableHead align="right">CTR</TableHead>
              <TableHead align="right">AVD</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {history.length === 0 ? (
              <TableEmpty colSpan={6}>No metrics recorded yet.</TableEmpty>
            ) : (
              history.map((h, i) => (
                <TableRow key={i}>
                  <TableCell mono className="text-xs text-fg-secondary">
                    {formatDateTime(h.capturedAt)}
                  </TableCell>
                  <TableCell align="right" mono>
                    {formatCompactNumber(h.views)}
                  </TableCell>
                  <TableCell align="right" mono>
                    {formatCompactNumber(h.likes)}
                  </TableCell>
                  <TableCell align="right" mono>
                    {formatCompactNumber(h.comments)}
                  </TableCell>
                  <TableCell align="right" mono>
                    {h.ctr}%
                  </TableCell>
                  <TableCell align="right" mono>
                    {h.avgViewDuration || '—'}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
