import { useState, useEffect } from 'react';
import { apiService } from '../services/api';

/**
 * Hook that fetches creative thumbnail URLs for a list of campaigns.
 * Call after getHierarchicalCampaigns — extracts creative IDs from ads,
 * fetches thumbnails via a separate API call, and returns a map.
 *
 * Usage:
 *   const thumbnails = useCreativeThumbnails(agentId, campaigns);
 *   // thumbnails = { "creative_id": "https://thumbnail_url", ... }
 *   // In JSX: <img src={thumbnails[ad.creative?.id]} />
 */
export function useCreativeThumbnails(
  agentId: string | undefined,
  campaigns: any[]
): Record<string, string> {
  const [thumbnails, setThumbnails] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!agentId || campaigns.length === 0) return;

    // Extract all unique creative IDs from campaigns → ad_sets → ads
    const creativeIds = new Set<string>();
    for (const campaign of campaigns) {
      for (const adSet of (campaign.ad_sets || [])) {
        for (const ad of (adSet.ads || [])) {
          const cid = ad.creative?.id;
          if (cid) creativeIds.add(cid);
        }
      }
    }

    if (creativeIds.size === 0) return;

    // Check localStorage cache first (5 min TTL)
    const cacheKey = `aces_thumbs_${agentId}`;
    try {
      const cached = JSON.parse(localStorage.getItem(cacheKey) || '{}');
      if (cached.ts && Date.now() - cached.ts < 300000 && cached.data) {
        setThumbnails(cached.data);
        // If all IDs are in cache, skip API call
        const allCached = [...creativeIds].every(id => id in cached.data);
        if (allCached) return;
      }
    } catch {}

    // Fetch from API
    apiService.getCreativeThumbnails(agentId, [...creativeIds])
      .then(res => {
        const data = res.data?.thumbnails || {};
        setThumbnails(prev => {
          const merged = { ...prev, ...data };
          // Cache to localStorage
          try { localStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), data: merged })); } catch {}
          return merged;
        });
      })
      .catch(() => {
        // silently fail — ads will show fallback icons
      });
  }, [agentId, campaigns.length]);

  return thumbnails;
}
