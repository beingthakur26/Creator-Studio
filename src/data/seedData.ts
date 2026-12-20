import { doc, serverTimestamp } from 'firebase/firestore';
import { EMPTY_CHECKLIST, EMPTY_EDIT_SPECS } from '@/src/lib/constants';
import { db } from '@/src/lib/firebase';
import { createTrackedWriteBatch } from './firestoreDebug';
import { requireUid } from './firestoreHelpers';

function daysFromNow(offset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  d.setHours(14, 0, 0, 0);
  return d.toISOString();
}

function dateStrOffset(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

const DEMO_CHANNELS = [
  {
    id: 'demo_ch_tech',
    name: 'Circuit & Silicon',
    handle: '@circuitandsilicon',
    youtubeChannelId: 'UC_demo_circuit',
    url: 'https://youtube.com/@circuitandsilicon',
    niche: 'Consumer hardware engineering and silicon teardowns',
    language: 'English',
    avatarUrl: '/src/assets/images/channel_avatar_tech_1797684739518.jpg',
    description: 'Deep hardware teardowns, thermal testing, and semiconductor design explained clearly.',
    bible: 'Tone: analytical, calm, evidence-driven. Avoid hype adjectives ("insane", "mind-blowing"). Open with a physical test or die measurement inside 12 seconds. Banned topics: affiliate top-10 lists, rumor leaks without specs. Title style: concrete noun + surprising engineering constraint under 58 chars.',
    uploadsPerWeek: 1,
    uploadDays: ['Thu'],
    color: '#2563EB',
    status: 'active',
    stats: { subscribers: 148200, totalViews: 19450000, videoCount: 64 },
  },
  {
    id: 'demo_ch_finance',
    name: 'Margin & Moat',
    handle: '@marginandmoat',
    youtubeChannelId: 'UC_demo_margin',
    url: 'https://youtube.com/@marginandmoat',
    niche: 'Business model essays and unit economics',
    language: 'English',
    avatarUrl: '/src/assets/images/channel_avatar_finance_1797684742349.jpg',
    description: 'Breaking down how durable companies protect pricing power, distribution, and cash flow.',
    bible: 'Tone: crisp financial journalism. Always cite the financial mechanism before the anecdote. No stock-picking advice or price targets. Title style: "Why [Company] Makes Money From [Unexpected Thing]".',
    uploadsPerWeek: 1,
    uploadDays: ['Sun'],
    color: '#059669',
    status: 'active',
    stats: { subscribers: 92400, totalViews: 11200000, videoCount: 41 },
  },
  {
    id: 'demo_ch_film',
    name: 'Frame by Frame',
    handle: '@framebyframe_lab',
    youtubeChannelId: 'UC_demo_frame',
    url: 'https://youtube.com/@framebyframe_lab',
    niche: 'Cinematography, lighting breakdowns, and editing craft',
    language: 'English',
    avatarUrl: '/src/assets/images/channel_avatar_film_1797684742548.jpg',
    description: 'Practical lens comparisons, lighting diagrams, and documentary color grading lessons.',
    bible: 'Tone: visual craftsman, concise. Show before/after framing in the first 10 seconds. Avoid gear-shaming or brand sponsorships disguised as tests.',
    uploadsPerWeek: 2,
    uploadDays: ['Tue', 'Fri'],
    color: '#D97706',
    status: 'active',
    stats: { subscribers: 61800, totalViews: 7850000, videoCount: 83 },
  },
  {
    id: 'demo_ch_build',
    name: 'Workshop Log',
    handle: '@workshoplog',
    youtubeChannelId: 'UC_demo_workshop',
    url: 'https://youtube.com/@workshoplog',
    niche: 'Precision woodworking, brass tools, and studio desk builds',
    language: 'English',
    avatarUrl: '/src/assets/images/channel_avatar_build_1797684741182.jpg',
    description: 'Quiet, detail-focused build diaries from raw lumber and stock metal to finished studio objects.',
    bible: 'Tone: understated, tactile, measured. Let machine audio breathe between narration blocks. Keep intros under 20 seconds.',
    uploadsPerWeek: 1,
    uploadDays: ['Wed'],
    color: '#EA580C',
    status: 'active',
    stats: { subscribers: 37500, totalViews: 4120000, videoCount: 29 },
  },
  {
    id: 'demo_ch_code',
    name: 'Systems Depth',
    handle: '@systemsdepth',
    youtubeChannelId: 'UC_demo_systems',
    url: 'https://youtube.com/@systemsdepth',
    niche: 'Distributed systems, database internals, and performance engineering',
    language: 'English',
    avatarUrl: '/src/assets/images/channel_avatar_code_1797684742604.jpg',
    description: 'Visual explanations of storage engines, consensus protocols, and real-world latency bugs.',
    bible: 'Tone: senior systems engineer explaining on a whiteboard. Use concrete numbers (p99 ms, bytes, IOPS). Never pad scripts with generic coding bootcamp intros.',
    uploadsPerWeek: 1,
    uploadDays: ['Sat'],
    color: '#7C3AED',
    status: 'planned',
    stats: { subscribers: 12900, totalViews: 680000, videoCount: 11 },
  },
];

export async function loadDemoData(): Promise<{ channels: number; videos: number; competitors: number }> {
  const uid = requireUid();

  // Batch 1: Channels (so getAfter ownership rules pass cleanly for child entities)
  const chBatch = createTrackedWriteBatch(db);
  for (const ch of DEMO_CHANNELS) {
    chBatch.set(doc(db, 'channels', ch.id), {
      ...ch,
      userId: uid,
      isDemo: true,
      lastSyncedAt: new Date().toISOString(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  await chBatch.commit();

  // Batch 2: 15 Videos across all 11 pipeline stages
  const videos = [
    { id: 'demo_v01', channelId: 'demo_ch_tech', title: 'Why Laptop Vapor Chambers Fail Under Tilt', stage: 'Scheduled', priority: 'high', publishAt: daysFromNow(2), stageChangedAt: daysFromNow(-1), batchTag: 'Q4 Thermals', hook: 'Hold this gaming laptop at a 35-degree angle and watch the GPU clock drop 400 MHz.', checklist: { scriptDone: true, thumbnailDone: true, videoFileLinked: true, titleFinal: true, descriptionDone: true, tagsDone: true, uploadScheduled: true } },
    { id: 'demo_v02', channelId: 'demo_ch_tech', title: 'Testing 4 Copper Fin Densities in One Wind Tunnel', stage: 'Editing', priority: 'high', publishAt: daysFromNow(6), stageChangedAt: daysFromNow(-7), batchTag: 'Q4 Thermals', hook: 'More fins do not mean cooler silicon — past 18 FPI, static pressure ruins airflow.', checklist: { ...EMPTY_CHECKLIST, scriptDone: true, thumbnailDone: false, titleFinal: true } },
    { id: 'demo_v03', channelId: 'demo_ch_tech', title: 'Inside a $19 SSD Controller vs Flagship DRAM', stage: 'Idea', priority: 'med', publishAt: '', stageChangedAt: daysFromNow(-2), batchTag: 'Storage', hook: 'Both drives claim 7,000 MB/s on the box. Fill them 80% full and watch what happens.', checklist: { ...EMPTY_CHECKLIST } },
    { id: 'demo_v04', channelId: 'demo_ch_finance', title: 'How Costco Makes 72% of Profit Before You Checkout', stage: 'Published', priority: 'high', publishAt: daysFromNow(-8), publishedAt: daysFromNow(-8), stageChangedAt: daysFromNow(-8), batchTag: 'Retail Moats', hook: 'If Costco stopped marking up groceries altogether, most of its operating income would still remain.', performance: { views: 214500, likes: 11200, comments: 840, ctr: 8.4, avgViewDuration: '09:12', capturedAt: daysFromNow(-1) }, checklist: { scriptDone: true, thumbnailDone: true, videoFileLinked: true, titleFinal: true, descriptionDone: true, tagsDone: true, uploadScheduled: true } },
    { id: 'demo_v05', channelId: 'demo_ch_finance', title: 'The Quiet Economics of Commercial Aircraft Leasing', stage: 'Script Done', priority: 'high', publishAt: daysFromNow(5), stageChangedAt: daysFromNow(-2), batchTag: 'Hidden Infra', hook: 'Airlines rarely own the jets with their logo painted on the tail.', checklist: { ...EMPTY_CHECKLIST, scriptDone: true, titleFinal: true } },
    { id: 'demo_v06', channelId: 'demo_ch_finance', title: 'Why Printer Ink Margins Broke Antitrust Models', stage: 'Researching', priority: 'low', publishAt: '', stageChangedAt: daysFromNow(-6), batchTag: 'Pricing Power', hook: 'A liter of magenta ink costs more than vintage champagne — here is the razor-blade lock-in math.', checklist: { ...EMPTY_CHECKLIST } },
    { id: 'demo_v07', channelId: 'demo_ch_film', title: 'One $40 Diffusion Filter vs Anamorphic Glass', stage: 'Ready', priority: 'high', publishAt: daysFromNow(3), stageChangedAt: daysFromNow(-1), batchTag: 'Lens Lab', hook: 'Can a piece of textured glass fool colorists on a 4K projection wall?', checklist: { ...EMPTY_CHECKLIST, scriptDone: true, thumbnailDone: true, videoFileLinked: true, titleFinal: true, descriptionDone: true } },
    { id: 'demo_v08', channelId: 'demo_ch_film', title: 'Lighting a Tiny Apartment With Just One Bounce', stage: 'Production', priority: 'med', publishAt: daysFromNow(10), stageChangedAt: daysFromNow(-3), batchTag: 'Small Spaces', hook: 'Turn off the key light, point it at the opposite wall, and look at the skin roll-off.', checklist: { ...EMPTY_CHECKLIST, scriptDone: true } },
    { id: 'demo_v09', channelId: 'demo_ch_film', title: 'How J-Cuts Cut Perceived Runtime in Half', stage: 'Analyzed', priority: 'med', publishAt: daysFromNow(-21), publishedAt: daysFromNow(-21), stageChangedAt: daysFromNow(-14), batchTag: 'Editing Craft', hook: 'Mute the audio on this dialogue scene and watch the pacing collapse.', performance: { views: 168900, likes: 9400, comments: 520, ctr: 7.9, avgViewDuration: '07:48', capturedAt: daysFromNow(-5) }, checklist: { scriptDone: true, thumbnailDone: true, videoFileLinked: true, titleFinal: true, descriptionDone: true, tagsDone: true, uploadScheduled: true } },
    { id: 'demo_v10', channelId: 'demo_ch_build', title: 'Building a Silent Under-Desk Server Rack in Walnut', stage: 'Scripting', priority: 'high', publishAt: daysFromNow(4), stageChangedAt: daysFromNow(-6), batchTag: 'Studio Desk', hook: 'Twelve terabytes of RAID storage sitting 40 centimeters from my shotgun mic at 21 dB.', checklist: { ...EMPTY_CHECKLIST } },
    { id: 'demo_v11', channelId: 'demo_ch_build', title: 'Hand-Cut Brass Dovetail Marking Gauge Build', stage: 'Approved', priority: 'med', publishAt: '', stageChangedAt: daysFromNow(-2), batchTag: 'Hand Tools', hook: 'Starting from a $14 bar of C360 brass and an old saw blade.', checklist: { ...EMPTY_CHECKLIST } },
    { id: 'demo_v12', channelId: 'demo_ch_build', title: 'Acoustic Diffuser Skyline Built From Scrap Oak', stage: 'Idea', priority: 'low', publishAt: '', stageChangedAt: daysFromNow(-1), batchTag: 'Studio Desk', hook: 'Testing real RT60 decay times before and after hanging 140 blocks.', checklist: { ...EMPTY_CHECKLIST } },
    { id: 'demo_v13', channelId: 'demo_ch_code', title: 'Why B-Trees Still Beat LSM-Trees for Read Latency', stage: 'Scripting', priority: 'high', publishAt: daysFromNow(12), stageChangedAt: daysFromNow(-3), batchTag: 'Storage Engines', hook: 'Write amplification sounds scary until you measure your actual p99 read tail.', checklist: { ...EMPTY_CHECKLIST } },
    { id: 'demo_v14', channelId: 'demo_ch_code', title: 'Visualizing Raft Split-Brain Recovery in 6 Minutes', stage: 'Scheduled', priority: 'med', publishAt: daysFromNow(1), stageChangedAt: daysFromNow(-1), batchTag: 'Distributed', hook: 'Watch what happens when Node 3 loses its heartbeat for 800 milliseconds.', checklist: { ...EMPTY_CHECKLIST, scriptDone: true, thumbnailDone: false, titleFinal: true, uploadScheduled: true } },
    { id: 'demo_v15', channelId: 'demo_ch_code', title: 'Tracing One HTTP/3 Packet Through Linux eBPF', stage: 'Idea', priority: 'med', publishAt: '', stageChangedAt: daysFromNow(-1), batchTag: 'Networking', hook: 'From browser click to NIC ring buffer in under 300 microseconds.', checklist: { ...EMPTY_CHECKLIST } },
  ];

  const vidBatch = createTrackedWriteBatch(db);
  for (const v of videos) {
    vidBatch.set(doc(db, 'videos', v.id), {
      userId: uid,
      isDemo: true,
      channelId: v.channelId,
      title: v.title,
      titleOptions: [v.title],
      hook: v.hook,
      stage: v.stage,
      stageChangedAt: v.stageChangedAt,
      priority: v.priority,
      publishAt: v.publishAt,
      publishedAt: v.publishedAt || '',
      tags: [],
      description: '',
      editNotes: 'Keep intro fast, cut dead air between sentences, color grade neutral warm.',
      editSpecs: { ...EMPTY_EDIT_SPECS },
      checklist: v.checklist,
      driveLink: '',
      batchTag: v.batchTag,
      notes: '',
      ...(v.performance ? { performance: v.performance, performanceHistory: [v.performance] } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  await vidBatch.commit();

  // Batch 3: Scripts, thumbnails, competitors, assets, snapshots, tasks
  const extraBatch = createTrackedWriteBatch(db);

  extraBatch.set(doc(db, 'scriptVersions', 'demo_scr_01'), {
    userId: uid,
    isDemo: true,
    videoId: 'demo_v01',
    version: 1,
    source: 'manual',
    label: 'Initial outline & hook',
    body: `# Why Laptop Vapor Chambers Fail Under Tilt\n\n## Cold Open (0:00 - 0:25)\nHold this laptop flat on a desk and the GPU locks at 2,410 MHz.\nProp the back up 35 degrees on a cheap stand — and watch it plunge 400 MHz in ninety seconds.\n\n## The Physics Problem\n[GRAPHIC: Cross-section of sintered copper wick vs condensed liquid]\nVapor chambers rely on capillary return fighting gravity. Thin ultrabook wicks saturate rapidly when tilted past 30 degrees.\n\n## Controlled Test Bench\n- Flat (0 degrees): 71 C average\n- Stand (20 degrees): 73 C average\n- Vertical dock (90 degrees): 89 C thermal throttle\n\n## Takeaway\nIf you run your laptop vertically in a clamshell dock, check which way the vapor chamber evaporator sits before buying.`,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  extraBatch.set(doc(db, 'thumbnails', 'demo_thm_01'), {
    userId: uid,
    isDemo: true,
    videoId: 'demo_v01',
    concept: 'Split frame thermal camera shot: flat cool blue vs tilted bright red GPU die',
    textOverlay: '400 MHz GONE',
    imageUrl: '/src/assets/images/channel_avatar_tech_1797684739518.jpg',
    externalLink: '',
    chosen: true,
    source: 'manual',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const assets = [
    { id: 'demo_ast_01', channelId: 'demo_ch_tech', name: 'Clean Technical Sans (Display)', type: 'font', link: 'https://fonts.google.com/specimen/Plus+Jakarta+Sans', notes: 'Primary thumbnail & diagram typeface' },
    { id: 'demo_ast_02', channelId: 'demo_ch_film', name: 'Ambient Pulse Stem Pack', type: 'music', link: 'https://example.com/audio/ambient-stems', notes: 'Licensed background beds for narration' },
    { id: 'demo_ast_03', channelId: 'demo_ch_finance', name: 'Chart Callout Lower Thirds', type: 'template', link: 'https://example.com/templates/lower-thirds', notes: 'DaVinci Resolve Fusion macro' },
    { id: 'demo_ast_04', channelId: 'demo_ch_build', name: 'Workshop Monogram Vector', type: 'logo', link: 'https://example.com/brand/workshop-mark', notes: 'Corner watermark & end screen mark' },
  ];
  for (const a of assets) {
    extraBatch.set(doc(db, 'assets', a.id), {
      ...a,
      userId: uid,
      isDemo: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const tasks = [
    { id: 'demo_tsk_01', title: 'Export final thermal overlay graphic for Tilt test', channelId: 'demo_ch_tech', videoId: 'demo_v01', dueDate: daysFromNow(-2), done: false },
    { id: 'demo_tsk_02', title: 'Shoot B-roll of walnut rack door hinge', channelId: 'demo_ch_build', videoId: 'demo_v10', dueDate: daysFromNow(-1), done: false },
    { id: 'demo_tsk_03', title: 'Design Raft split-brain thumbnail before scheduled upload', channelId: 'demo_ch_code', videoId: 'demo_v14', dueDate: daysFromNow(0), done: false },
  ];
  for (const t of tasks) {
    extraBatch.set(doc(db, 'tasks', t.id), {
      ...t,
      userId: uid,
      isDemo: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  // 6 Competitors
  const competitors = [
    { id: 'demo_cmp_01', channelId: 'demo_ch_tech', name: 'Silicon Bench', url: 'https://youtube.com/@siliconbench', subscriberCount: 412000, medianViews: 84000 },
    { id: 'demo_cmp_02', channelId: 'demo_ch_tech', name: 'Die Shot Lab', url: 'https://youtube.com/@dieshotlab', subscriberCount: 195000, medianViews: 42000 },
    { id: 'demo_cmp_03', channelId: 'demo_ch_finance', name: 'Ledger Essays', url: 'https://youtube.com/@ledgeressays', subscriberCount: 620000, medianViews: 130000 },
    { id: 'demo_cmp_04', channelId: 'demo_ch_film', name: 'Optical Craft', url: 'https://youtube.com/@opticalcraft', subscriberCount: 280000, medianViews: 58000 },
    { id: 'demo_cmp_05', channelId: 'demo_ch_build', name: 'Quiet Timber', url: 'https://youtube.com/@quiettimber', subscriberCount: 154000, medianViews: 36000 },
    { id: 'demo_cmp_06', channelId: 'demo_ch_code', name: 'Kernel Notes', url: 'https://youtube.com/@kernelnotes', subscriberCount: 98000, medianViews: 24000 },
  ];
  for (const c of competitors) {
    extraBatch.set(doc(db, 'competitors', c.id), {
      ...c,
      userId: uid,
      isDemo: true,
      lastCheckedAt: daysFromNow(-1),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  // Channel snapshots for growth sparklines (last 6 points per channel)
  for (const ch of DEMO_CHANNELS) {
    for (let i = 5; i >= 0; i--) {
      const factor = 1 - i * 0.025;
      extraBatch.set(doc(db, 'channelSnapshots', `${ch.id}_snp_${i}`), {
        userId: uid,
        isDemo: true,
        channelId: ch.id,
        date: dateStrOffset(i * 14),
        subscribers: Math.round(ch.stats.subscribers * factor),
        totalViews: Math.round(ch.stats.totalViews * (1 - i * 0.032)),
        videoCount: Math.max(1, ch.stats.videoCount - i),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  }

  await extraBatch.commit();

  // Batch 4: Competitor videos (needs competitors committed first for ownsCompetitorAfter)
  const cvBatch = createTrackedWriteBatch(db);
  const compVideos = [
    { id: 'demo_cv_01', competitorId: 'demo_cmp_01', title: 'I Liquid-Cooled a Phone Until the Battery Froze', views: 462000, publishedAt: daysFromNow(-12), outlierScore: 5.5, saved: true },
    { id: 'demo_cv_02', competitorId: 'demo_cmp_03', title: 'The Boring Trucking Company That Owns America', views: 598000, publishedAt: daysFromNow(-18), outlierScore: 4.6, saved: false },
    { id: 'demo_cv_03', competitorId: 'demo_cmp_04', title: 'Why Movies Stopped Using Pure Black Shadows', views: 226000, publishedAt: daysFromNow(-9), outlierScore: 3.9, saved: true },
    { id: 'demo_cv_04', competitorId: 'demo_cmp_06', title: 'The One-Line Config Change That Halved Latency', views: 81600, publishedAt: daysFromNow(-15), outlierScore: 3.4, saved: false },
    { id: 'demo_cv_05', competitorId: 'demo_cmp_05', title: 'Testing 7 Shop Air Filters With a Laser Meter', views: 111600, publishedAt: daysFromNow(-20), outlierScore: 3.1, saved: false },
    { id: 'demo_cv_06', competitorId: 'demo_cmp_02', title: 'Microscope View of 3nm Gate-All-Around Transistors', views: 79800, publishedAt: daysFromNow(-6), outlierScore: 1.9, saved: false },
  ];
  for (const cv of compVideos) {
    cvBatch.set(doc(db, 'competitorVideos', cv.id), {
      ...cv,
      userId: uid,
      isDemo: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  await cvBatch.commit();

  return { channels: DEMO_CHANNELS.length, videos: videos.length, competitors: competitors.length };
}
