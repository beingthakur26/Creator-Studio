import { ChannelImportClient } from '@/components/notion/ChannelImportClient';

export default async function ChannelImportPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ChannelImportClient channelId={id} />;
}
