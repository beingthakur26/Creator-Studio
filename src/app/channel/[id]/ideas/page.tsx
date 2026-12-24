import { ChannelIdeasClient } from '@/components/ideas/ChannelIdeasClient';

export default async function ChannelIdeasPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ChannelIdeasClient channelId={id} />;
}
