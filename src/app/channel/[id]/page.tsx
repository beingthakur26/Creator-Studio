import { ChannelOverviewClient } from '@/components/channel/ChannelOverviewClient';

export default async function ChannelOverviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ChannelOverviewClient channelId={id} />;
}
