import { CompetitorDetailClient } from '@/components/competitors/CompetitorDetailClient';

export default async function CompetitorDetailPage({
  params,
}: {
  params: Promise<{ id: string; competitorId: string }>;
}) {
  const { id, competitorId } = await params;
  return (
    <CompetitorDetailClient channelId={id} competitorId={competitorId} />
  );
}
