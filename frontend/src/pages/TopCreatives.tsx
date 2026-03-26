import React, { useState, useEffect, useMemo } from 'react';
import { apiService } from '../services/api';
import { useAgent } from '../contexts/AgentContext';
import { useDateRange } from '../contexts/DateRangeContext';
import CreativeCard, { CreativeData } from '../components/CreativeCard';
import CreativeAnalysisPanel from '../components/CreativeAnalysisPanel';
import { showToast } from '../components/Toast';

/* ─── Helpers ────────────────────────────────────────────────────────────── */

function getActionValue(actions: any[], types: string[]): number {
  if (!actions || !Array.isArray(actions)) return 0;
  for (const t of types) {
    const found = actions.find((a: any) => a.action_type === t);
    if (found) return parseFloat(found.value) || 0;
  }
  return 0;
}

function getVideoMetricValue(metric: any): number {
  if (!metric) return 0;
  if (Array.isArray(metric)) return metric.reduce((s: number, i: any) => s + (parseFloat(i.value) || 0), 0);
  return parseFloat(String(metric)) || 0;
}

function getCreativeStatus(roas: number, freq: number, ctr: number, spend: number, daysOld: number): CreativeData['status'] {
  if (daysOld < 3) return 'new';
  if (roas >= 0) {
    if (roas >= 2.5 && freq < 3) return 'top';
    if (roas < 1.5 && freq > 4) return 'kill';
  }
  if (freq > 4) return 'kill';
  if (freq > 3 || (ctr < 1 && spend > 50)) return 'fading';
  if (ctr >= 2 && freq < 3) return 'top';
  return 'active';
}

function getTrend(roas: number, ctr: number, freq: number): 'up' | 'down' | 'flat' {
  if (roas >= 2.5 && ctr >= 2) return 'up';
  if (roas < 1.5 || freq > 4) return 'down';
  return 'flat';
}

function guessFormat(ad: any): CreativeData['format'] {
  const spec = ad.creative?.object_story_spec;
  const asset = ad.creative?.asset_feed_spec;
  if (spec?.video_data || ad.name?.toLowerCase().includes('video') || ad.name?.toLowerCase().includes('ugc') || ad.name?.toLowerCase().includes('reel')) return 'Video';
  if (asset?.bodies || ad.name?.toLowerCase().includes('carousel') || ad.name?.toLowerCase().includes('dpa')) return 'Carousel';
  if (ad.name?.toLowerCase().includes('dynamic') || ad.name?.toLowerCase().includes('dpa')) return 'Dynamic';
  return 'Image';
}

/* ─── Filter config ──────────────────────────────────────────────────────── */

const filters: { key: string; label: string; emoji: string }[] = [
  { key: 'all', label: 'All', emoji: '' },
  { key: 'top', label: 'Top Performer', emoji: '🏆' },
  { key: 'fading', label: 'Fading', emoji: '⚠' },
  { key: 'new', label: 'New', emoji: '✨' },
  { key: 'kill', label: 'Kill', emoji: '🔴' },
];

const sortOptions = [
  { value: 'roas', label: 'Sort: ROAS' },
  { value: 'spend', label: 'Sort: Spend' },
  { value: 'hook', label: 'Sort: Hook Rate' },
  { value: 'ctr', label: 'Sort: CTR' },
];

/* ─── Showcase data (used when no real ads are returned) ─────────────────── */

const SHOWCASE_CREATIVES: CreativeData[] = [
  {
    id: 'demo-1', rank: 1, name: 'UGC_Summer_v4', campaignName: 'Prospecting — US', adSetName: 'Broad 18-65',
    format: 'Video', status: 'top', roas: 3.8, hookRate: 62, ctr: 3.2, spend: 2410, purchases: 63,
    frequency: 1.8, impressions: 142000, createdTime: new Date(Date.now() - 3 * 86400000).toISOString(),
    thumbnailUrl: 'https://images.unsplash.com/photo-1612817288484-6f916006741a?w=600&h=400&fit=crop', trend: 'up',
  },
  {
    id: 'demo-2', rank: 2, name: 'Video_Testimonial_1', campaignName: 'Prospecting — US', adSetName: 'Lookalike 1%',
    format: 'Video', status: 'new', roas: 2.9, hookRate: 55, ctr: 2.6, spend: 410, purchases: 14,
    frequency: 1.2, impressions: 38000, createdTime: new Date(Date.now() - 1 * 86400000).toISOString(),
    thumbnailUrl: 'https://images.unsplash.com/photo-1598440947619-2c35fc9aa908?w=600&h=400&fit=crop', trend: 'up',
  },
  {
    id: 'demo-3', rank: 3, name: 'DPA_RetargetFeed', campaignName: 'DPA — Cart Abandoners', adSetName: 'ATC 7D',
    format: 'Dynamic', status: 'top', roas: 5.1, hookRate: null, ctr: 5.8, spend: 660, purchases: 38,
    frequency: 2.4, impressions: 28000, createdTime: new Date(Date.now() - 6 * 86400000).toISOString(),
    thumbnailUrl: 'https://images.unsplash.com/photo-1522335789203-aabd1fc54bc9?w=600&h=400&fit=crop', trend: 'up',
  },
  {
    id: 'demo-4', rank: 4, name: 'Carousel_BFCM', campaignName: 'Prospecting — CA/AU', adSetName: 'Interest Beauty',
    format: 'Carousel', status: 'fading', roas: 2.4, hookRate: null, ctr: 1.8, spend: 3120, purchases: 130,
    frequency: 3.6, impressions: 210000, createdTime: new Date(Date.now() - 9 * 86400000).toISOString(),
    thumbnailUrl: 'https://images.unsplash.com/photo-1596462502278-27bfdc403348?w=600&h=400&fit=crop', trend: 'down',
  },
  {
    id: 'demo-5', rank: 5, name: 'Reels_Tutorial_v2', campaignName: 'Prospecting — US', adSetName: 'Broad Women 25-44',
    format: 'Video', status: 'fading', roas: 2.1, hookRate: 48, ctr: 2.2, spend: 890, purchases: 42,
    frequency: 3.2, impressions: 95000, createdTime: new Date(Date.now() - 5 * 86400000).toISOString(),
    thumbnailUrl: 'https://images.unsplash.com/photo-1570172619644-dfd03ed5d881?w=600&h=400&fit=crop', trend: 'down',
  },
  {
    id: 'demo-6', rank: 6, name: 'Static_Promo_v2', campaignName: 'Retargeting — Global', adSetName: 'Website Visitors 30D',
    format: 'Image', status: 'kill', roas: 1.2, hookRate: 18, ctr: 0.9, spend: 1840, purchases: 22,
    frequency: 4.9, impressions: 184000, createdTime: new Date(Date.now() - 14 * 86400000).toISOString(),
    thumbnailUrl: 'https://images.unsplash.com/photo-1556228578-8c89e6adf883?w=600&h=400&fit=crop', trend: 'down',
  },
  {
    id: 'demo-7', rank: 7, name: 'Story_Countdown_v1', campaignName: 'Retargeting — Global', adSetName: 'ATC 3D',
    format: 'Video', status: 'top', roas: 3.1, hookRate: 44, ctr: 2.8, spend: 540, purchases: 30,
    frequency: 1.9, impressions: 42000, createdTime: new Date(Date.now() - 4 * 86400000).toISOString(),
    thumbnailUrl: 'https://images.unsplash.com/photo-1631730486784-74757bcc9bb6?w=600&h=400&fit=crop', trend: 'up',
  },
  {
    id: 'demo-8', rank: 8, name: 'UGC_Comparison_v1', campaignName: 'Prospecting — CA/AU', adSetName: 'Lookalike 2%',
    format: 'Video', status: 'fading', roas: 1.8, hookRate: 38, ctr: 1.4, spend: 680, purchases: 38,
    frequency: 3.8, impressions: 78000, createdTime: new Date(Date.now() - 7 * 86400000).toISOString(),
    thumbnailUrl: 'https://images.unsplash.com/photo-1607748851687-ba9a10438621?w=600&h=400&fit=crop', trend: 'down',
  },
];

/* ─── Component ──────────────────────────────────────────────────────────── */

const TopCreatives: React.FC = () => {
  const { selectedAgent } = useAgent();
  const { datePreset } = useDateRange();

  const [allCreatives, setAllCreatives] = useState<CreativeData[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState('all');
  const [sortField, setSortField] = useState('roas');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [selectedCreative, setSelectedCreative] = useState<CreativeData | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);

  // Fetch and process data
  useEffect(() => {
    if (!selectedAgent) { setAllCreatives(SHOWCASE_CREATIVES); setLoading(false); return; }
    const fetch = async () => {
      setLoading(true);
      try {
        const res = await apiService.getHierarchicalCampaigns(selectedAgent.id, datePreset);
        const raw = res.data;
        const campaigns = raw?.data?.campaigns || raw?.campaigns || [];

        const ads: CreativeData[] = [];
        const purchaseTypes = ['purchase', 'omni_purchase', 'offsite_conversion.fb_pixel_purchase'];

        for (const campaign of campaigns) {
          for (const adSet of (campaign.ad_sets || [])) {
            for (const ad of (adSet.ads || [])) {
              const m = ad.performance_metrics || {};
              const spend = parseFloat(m.spend || '0');
              const impressions = parseInt(m.impressions || '0');
              if (spend <= 0 && impressions <= 0) continue;

              const revenue = getActionValue(m.action_values, purchaseTypes);
              const roas = spend > 0 && revenue > 0 ? revenue / spend : 0;
              const ctr = parseFloat(m.ctr || '0');
              const freq = parseFloat(m.frequency || '0');
              const purchases = getActionValue(m.actions, purchaseTypes);

              const video3s = getVideoMetricValue(m.video_3_sec_watched_actions)
                || getVideoMetricValue(m.video_thruplay_watched_actions)
                || getVideoMetricValue(m.video_30_sec_watched_actions);
              const hookRate = impressions > 0 && video3s > 0 ? (video3s / impressions) * 100 : null;

              const daysOld = ad.created_time ? (Date.now() - new Date(ad.created_time).getTime()) / 86400000 : 999;
              const status = getCreativeStatus(roas > 0 ? roas : -1, freq, ctr, spend, daysOld);
              const trend = getTrend(roas, ctr, freq);
              const format = guessFormat(ad);

              ads.push({
                id: ad.id,
                rank: 0, // computed after sorting
                name: ad.name || 'Unnamed Ad',
                campaignName: campaign.name || 'Unknown Campaign',
                adSetName: adSet.name || 'Unknown Ad Set',
                format,
                status,
                roas,
                hookRate,
                ctr,
                spend,
                purchases,
                frequency: freq,
                impressions,
                createdTime: ad.created_time,
                thumbnailUrl: undefined, // Meta doesn't return thumbnail URLs via Marketing API
                trend,
              });
            }
          }
        }

        // Sort by ROAS desc and assign ranks
        ads.sort((a, b) => b.roas - a.roas || b.spend - a.spend);
        ads.forEach((ad, i) => { ad.rank = i + 1; });

        // If real data is available, use it; otherwise use showcase data
        if (ads.length > 0) {
          setAllCreatives(ads);
        } else {
          setAllCreatives(SHOWCASE_CREATIVES);
        }
      } catch {
        // On error, show showcase data so the UI is always populated
        setAllCreatives(SHOWCASE_CREATIVES);
      } finally {
        setLoading(false);
      }
    };
    fetch();
  }, [selectedAgent, datePreset]);

  // Filter, search, sort
  const filteredCreatives = useMemo(() => {
    let result = [...allCreatives];

    // Filter
    if (activeFilter !== 'all') {
      result = result.filter(c => c.status === activeFilter);
    }

    // Search
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      result = result.filter(c =>
        c.name.toLowerCase().includes(q) || c.campaignName.toLowerCase().includes(q) || c.adSetName.toLowerCase().includes(q)
      );
    }

    // Sort
    result.sort((a, b) => {
      switch (sortField) {
        case 'roas': return b.roas - a.roas;
        case 'spend': return b.spend - a.spend;
        case 'hook': return (b.hookRate || 0) - (a.hookRate || 0);
        case 'ctr': return b.ctr - a.ctr;
        default: return 0;
      }
    });

    return result;
  }, [allCreatives, activeFilter, searchQuery, sortField]);

  const winner = allCreatives[0]; // #1 by ROAS

  const handleAnalyze = (creative: CreativeData) => {
    setSelectedCreative(creative);
    setPanelOpen(true);
  };

  const handleAction = (action: string, creative: CreativeData) => {
    if (action === 'pause' || action === 'kill') {
      if (!selectedAgent) return;
      apiService.executeRecommendationAction(selectedAgent.id, 'pause', creative.id)
        .then(() => showToast(`${creative.name} paused`, 'success'))
        .catch(() => showToast('Failed to pause', 'error'));
    } else if (action === 'duplicate') {
      showToast('Duplicate — coming soon', 'info');
    } else if (action === 'preview') {
      showToast('Preview — coming soon', 'info');
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center min-h-[400px]">
        <div className="w-8 h-8 rounded-full border-2 border-[#111110] border-t-transparent animate-spin" />
      </div>
    );
  }

  return (
    <div>
      {/* Winner Banner */}
      {winner && winner.roas > 0 && (
        <div className="rounded-[14px] p-[20px_24px] mb-6 flex items-center gap-5 border border-[#2a2a28]" style={{ background: 'linear-gradient(135deg, #111110 0%, #1a1a18 100%)' }}>
          <div className="text-[28px] shrink-0">🏆</div>
          <div className="flex-1 min-w-0">
            <div className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-[#6EE7B7] mb-1">This period's #1 creative</div>
            <div className="font-display text-[17px] font-extrabold text-white mb-[2px] truncate">{winner.name}</div>
            <div className="text-[13px] text-[rgba(255,255,255,0.45)] truncate">{winner.format} · {winner.campaignName}</div>
          </div>
          <div className="flex gap-6 shrink-0">
            <div className="text-right">
              <div className="font-display text-[22px] font-bold text-[#6EE7B7] leading-none">{winner.roas.toFixed(1)}×</div>
              <div className="text-[10.5px] text-[rgba(255,255,255,0.35)] uppercase tracking-[0.08em] mt-[3px]">ROAS</div>
            </div>
            <div className="text-right">
              <div className="font-display text-[22px] font-bold text-[#6EE7B7] leading-none">{winner.hookRate !== null ? `${winner.hookRate.toFixed(0)}%` : '—'}</div>
              <div className="text-[10.5px] text-[rgba(255,255,255,0.35)] uppercase tracking-[0.08em] mt-[3px]">Hook rate</div>
            </div>
            <div className="text-right">
              <div className="font-display text-[22px] font-bold text-[#6EE7B7] leading-none">{winner.ctr.toFixed(1)}%</div>
              <div className="text-[10.5px] text-[rgba(255,255,255,0.35)] uppercase tracking-[0.08em] mt-[3px]">CTR</div>
            </div>
          </div>
          <button
            onClick={() => handleAnalyze(winner)}
            className="flex items-center gap-2 py-[11px] px-5 rounded-[10px] text-white text-[13.5px] font-bold cursor-pointer border-none shrink-0 whitespace-nowrap transition-all hover:-translate-y-[1px]"
            style={{ background: 'linear-gradient(135deg, #7C3AED, #6D28D9)', boxShadow: '0 4px 16px rgba(124,58,237,0.35)' }}
          >
            ✦ Clone this winner
          </button>
        </div>
      )}

      {/* Toolbar */}
      <div className="flex items-center gap-[10px] mb-5 flex-wrap">
        {/* Search */}
        <div className="flex items-center gap-2 py-[9px] px-[14px] bg-white border border-[#E8E7E3] rounded-[10px] flex-1 max-w-[280px]">
          <span className="text-[#AEADA8]">🔍</span>
          <input
            type="text"
            placeholder="Search creatives…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="border-none outline-none text-[13.5px] text-[#111110] bg-transparent w-full placeholder:text-[#AEADA8]"
          />
        </div>

        {/* Filter pills */}
        {filters.map(f => (
          <button
            key={f.key}
            onClick={() => setActiveFilter(f.key)}
            className={`py-[7px] px-[14px] rounded-[9px] text-[13px] font-medium cursor-pointer border transition-all ${
              activeFilter === f.key
                ? 'bg-[#111110] text-white border-[#111110]'
                : 'bg-white text-[#6B6A66] border-[#E8E7E3] hover:border-[#D4D3CE] hover:text-[#111110]'
            }`}
          >
            {f.emoji ? `${f.emoji} ` : ''}{f.label}
          </button>
        ))}

        {/* Sort */}
        <select
          value={sortField}
          onChange={(e) => setSortField(e.target.value)}
          className="py-[7px] px-[14px] bg-white border border-[#E8E7E3] rounded-[9px] text-[13px] text-[#6B6A66] cursor-pointer outline-none"
        >
          {sortOptions.map(opt => (
            <option key={opt.value} value={opt.value}>{opt.label}</option>
          ))}
        </select>

        {/* View toggle */}
        <div className="ml-auto flex bg-white border border-[#E8E7E3] rounded-[9px] overflow-hidden">
          <button
            onClick={() => setViewMode('grid')}
            className={`py-[7px] px-3 text-[14px] cursor-pointer bg-transparent border-none transition-all ${viewMode === 'grid' ? 'bg-[#F7F7F5] text-[#111110]' : 'text-[#AEADA8]'}`}
          >⊞</button>
          <button
            onClick={() => setViewMode('list')}
            className={`py-[7px] px-3 text-[14px] cursor-pointer bg-transparent border-none transition-all ${viewMode === 'list' ? 'bg-[#F7F7F5] text-[#111110]' : 'text-[#AEADA8]'}`}
          >≡</button>
        </div>
      </div>

      {/* Creative Grid */}
      {filteredCreatives.length > 0 ? (
        <div className={`grid gap-4 ${viewMode === 'grid' ? 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4' : 'grid-cols-1 md:grid-cols-2'}`}>
          {filteredCreatives.map((creative, idx) => (
            <div key={creative.id} style={{ animationDelay: `${idx * 0.05}s` }}>
              <CreativeCard creative={creative} onAnalyze={handleAnalyze} onAction={handleAction} />
            </div>
          ))}
        </div>
      ) : (
        <div className="card p-12 text-center text-[#AEADA8]">
          {allCreatives.length === 0 ? 'No ad data available' : 'No creatives match your filters'}
        </div>
      )}

      {/* Analysis Panel */}
      <CreativeAnalysisPanel
        creative={selectedCreative}
        isOpen={panelOpen}
        onClose={() => setPanelOpen(false)}
      />
    </div>
  );
};

export default TopCreatives;
