import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { EmptyState } from '@/src/components/ui/Primitives';
import { formatCompactNumber, formatDateShort } from '@/src/lib/utils';
import type { Channel, ChannelSnapshot, Video } from '@/src/types/models';

export function ChannelAnalyticsTab({
  channel,
  videos,
  snapshots,
}: {
  channel: Channel;
  videos: Video[];
  snapshots: ChannelSnapshot[];
}) {
  const [metric, setMetric] = useState<'subscribers' | 'totalViews'>('subscribers');

  const withMetrics = useMemo(
    () =>
      videos
        .filter((v) => v.performance && v.performance.views >= 0)
        .sort((a, b) => (b.performance?.views || 0) - (a.performance?.views || 0)),
    [videos]
  );

  const top = withMetrics[0];
  const bottom = withMetrics.length > 1 ? withMetrics[withMetrics.length - 1] : undefined;

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Channel growth
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              From recorded snapshots ({snapshots.length})
            </p>
          </div>
          <div className="flex items-center p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/70">
            <button
              type="button"
              onClick={() => setMetric('subscribers')}
              className={`px-3 py-1 text-xs font-medium rounded-md ${metric === 'subscribers' ? 'bg-white dark:bg-[#13161C] shadow-sm text-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-400'}`}
            >
              Subscribers
            </button>
            <button
              type="button"
              onClick={() => setMetric('totalViews')}
              className={`px-3 py-1 text-xs font-medium rounded-md ${metric === 'totalViews' ? 'bg-white dark:bg-[#13161C] shadow-sm text-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-400'}`}
            >
              Total views
            </button>
          </div>
        </div>

        {metric === 'subscribers' && channel.hiddenSubscriberCount ? (
          <EmptyState
            title="Hidden"
            description="Subscriber count is hidden on YouTube for this channel."
          />
        ) : snapshots.length < 2 ? (
          <EmptyState
            title="Not enough snapshot data"
            description="At least two snapshots are required to render the growth trend line."
          />
        ) : (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={snapshots}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} stroke="#94a3b8" />
                <YAxis
                  tick={{ fontSize: 11 }}
                  stroke="#94a3b8"
                  tickFormatter={(v) => formatCompactNumber(Number(v))}
                />
                <Tooltip
                  formatter={(v) => formatCompactNumber(Number(v))}
                  contentStyle={{
                    backgroundColor: '#13161C',
                    border: '1px solid #334155',
                    borderRadius: 8,
                    color: '#f1f5f9',
                    fontSize: 12,
                  }}
                />
                <Line
                  type="monotone"
                  dataKey={metric}
                  stroke={channel.color}
                  strokeWidth={2.5}
                  dot={{ r: 3 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {top && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-4">
            <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">Top performer</p>
            <Link to={`/video/${top.id}`} className="mt-1 block font-display text-sm font-semibold hover:text-blue-600 truncate">
              {top.title}
            </Link>
            <p className="mt-1 font-mono tabular-nums text-xs text-slate-500">
              {formatCompactNumber(top.performance?.views || 0)} views · CTR {top.performance?.ctr || 0}%
            </p>
          </div>
          {bottom && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-4">
              <p className="text-xs text-slate-500 font-medium">Needs review</p>
              <Link to={`/video/${bottom.id}`} className="mt-1 block font-display text-sm font-semibold hover:text-blue-600 truncate">
                {bottom.title}
              </Link>
              <p className="mt-1 font-mono tabular-nums text-xs text-slate-500">
                {formatCompactNumber(bottom.performance?.views || 0)} views · CTR {bottom.performance?.ctr || 0}%
              </p>
            </div>
          )}
        </div>
      )}

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
            <tr>
              <th className="text-left font-medium px-4 py-2.5">Video</th>
              <th className="text-left font-medium px-4 py-2.5">Stage</th>
              <th className="text-left font-medium px-4 py-2.5">Published</th>
              <th className="text-right font-medium px-4 py-2.5">Views</th>
              <th className="text-right font-medium px-4 py-2.5">Likes</th>
              <th className="text-right font-medium px-4 py-2.5">CTR</th>
              <th className="text-right font-medium px-4 py-2.5">AVD</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {videos.map((v) => (
              <tr key={v.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <td className="px-4 py-2.5 max-w-xs truncate">
                  <Link to={`/video/${v.id}`} className="font-medium hover:text-blue-600">
                    {v.title}
                  </Link>
                </td>
                <td className="px-4 py-2.5 text-xs text-slate-500 whitespace-nowrap">{v.stage}</td>
                <td className="px-4 py-2.5 text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
                  {formatDateShort(v.publishedAt)}
                </td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                  {v.performance ? formatCompactNumber(v.performance.views) : '—'}
                </td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                  {v.performance ? formatCompactNumber(v.performance.likes) : '—'}
                </td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                  {v.performance ? `${v.performance.ctr}%` : '—'}
                </td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                  {v.performance?.avgViewDuration || '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
