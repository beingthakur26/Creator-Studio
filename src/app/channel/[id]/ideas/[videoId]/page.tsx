import { IdeaWorkspaceClient } from '@/components/ideas/IdeaWorkspaceClient';

export default async function IdeaDetailPage({
  params,
}: {
  params: Promise<{ id: string; videoId: string }>;
}) {
  const { id, videoId } = await params;
  return <IdeaWorkspaceClient channelId={id} videoId={videoId} />;
}
