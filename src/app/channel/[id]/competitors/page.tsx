import { CompetitorListClient } from '@/components/competitors/CompetitorListClient';

export default async function ChannelCompetitorsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <CompetitorListClient channelId={id} />;
}
