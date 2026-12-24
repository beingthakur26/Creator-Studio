export interface DevChannelFixture {
  id: string;
  name: string;
  handle: string;
  niche: string;
  color: string;
  avatarInitials: string;
}

export interface DevQuickNavItem {
  id: string;
  label: string;
  description: string;
  href: string;
  category: 'quick' | 'channel' | 'idea';
  channelColor?: string;
}

export const INITIAL_CHANNEL_FIXTURES: DevChannelFixture[] = [
  {
    id: 'ch_mindbuilt',
    name: 'Mind Built',
    handle: '@mindbuilt29',
    niche: 'Psychology & Systems',
    color: '#0D9DA4',
    avatarInitials: 'MB',
  },
  {
    id: 'ch_kuroframe',
    name: 'KuroFrame',
    handle: '@kuroframe',
    niche: 'Visual Storytelling',
    color: '#6E6AE8',
    avatarInitials: 'KF',
  },
  {
    id: 'ch_companyeq',
    name: 'Company Equation',
    handle: '@companyequation',
    niche: 'Business & Strategy',
    color: '#D19052',
    avatarInitials: 'CE',
  },
  {
    id: 'ch_buildnotes',
    name: 'Build Notes',
    handle: '@buildnotes',
    niche: 'Engineering & Craft',
    color: '#16A34A',
    avatarInitials: 'BN',
  },
];

export const DEV_QUICK_NAV_ITEMS: DevQuickNavItem[] = [
  {
    id: 'nav-channels',
    label: 'Channels',
    description: 'Browse your connected channels',
    href: '/',
    category: 'quick',
  },
  {
    id: 'nav-ideas',
    label: 'Ideas',
    description: 'Find a content idea',
    href: '/channel/ch_mindbuilt/ideas',
    category: 'quick',
  },
  {
    id: 'nav-settings',
    label: 'Settings',
    description: 'Manage workspace preferences',
    href: '/settings',
    category: 'quick',
  },
];

export const DEV_IDEA_FIXTURES: DevQuickNavItem[] = [
  {
    id: 'idea-1',
    label: 'Why Deep Work Systems Fail Without Friction Design',
    description: 'Mind Built · Script draft',
    href: '/channel/ch_mindbuilt/ideas/vid_deep_work',
    category: 'idea',
    channelColor: '#0D9DA4',
  },
  {
    id: 'idea-2',
    label: 'How Minimalist Framing Controls Viewer Attention',
    description: 'KuroFrame · In Progress',
    href: '/channel/ch_kuroframe/ideas/vid_framing',
    category: 'idea',
    channelColor: '#6E6AE8',
  },
  {
    id: 'idea-3',
    label: 'The Unit Economics Behind Solo Media Companies',
    description: 'Company Equation · Planned',
    href: '/channel/ch_companyeq/ideas/vid_unit_econ',
    category: 'idea',
    channelColor: '#D19052',
  },
];
