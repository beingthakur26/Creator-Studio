import type { ReactNode } from 'react';
import { ChannelWorkspaceShell } from '@/components/channel/ChannelWorkspaceShell';

export default async function ChannelWorkspaceLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ChannelWorkspaceShell channelId={id}>{children}</ChannelWorkspaceShell>;
}
