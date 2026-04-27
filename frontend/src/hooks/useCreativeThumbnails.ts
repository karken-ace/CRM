import { useState, useEffect } from 'react';
import { apiService } from '../services/api';

export interface CreativeInfo {
  thumbnail_url?: string;
  video_id?: string;
  object_type?: string; // "VIDEO", "PHOTO", "SHARE", "STATUS"
  image_hash?: string;
  is_video?: boolean;
}

/**
 * Hook that fetches creative thumbnail URLs + type info for a list of campaigns.
 * Call after getHierarchicalCampaigns — extracts creative IDs from ads,
 * fetches thumbnails via a separate API call, and returns a map.
 *
 * No caching — fetches fresh every time campaigns change.
 *
 * Usage:
 *   const creatives = useCreativeThumbnails(agentId, campaigns);
 *   const info = creatives[ad.creative?.id]; // { thumbnail_url, video_id, object_type }
 *   const isVideo = !!info?.video_id || info?.object_type === 'VIDEO';
 */
export function useCreativeThumbnails(
  agentId: string | undefined,
  campaigns: any[]
): Record<string, CreativeInfo> {
  const [creatives, setCreatives] = useState<Record<string, CreativeInfo>>({});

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

    console.log(`[useCreativeThumbnails] Fetching ${creativeIds.size} creative thumbnails...`);

    apiService.getCreativeThumbnails(agentId, [...creativeIds])
      .then(res => {
        const data: Record<string, CreativeInfo> = res.data?.thumbnails || {};
        const count = Object.keys(data).length;
        const withUrls = Object.values(data).filter(d => d.thumbnail_url).length;
        const videoCount = Object.values(data).filter(d => isVideoCreative(d)).length;
        console.log(`[useCreativeThumbnails] Got ${count} creatives (${withUrls} with thumbnails, ${videoCount} videos)`);
        setCreatives(data);
      })
      .catch(err => {
        console.error('[useCreativeThumbnails] Failed to fetch thumbnails:', err?.response?.data || err.message);
      });
  }, [agentId, campaigns]);

  return creatives;
}

/** Detect if a creative is a video ad based on Meta's AdCreative fields.
 *  Ref: https://developers.facebook.com/docs/marketing-api/reference/ad-creative/
 */
export function isVideoCreative(info?: CreativeInfo): boolean {
  if (!info) return false;
  if (typeof info.is_video === 'boolean') return info.is_video;
  return !!info.video_id || info.object_type === 'VIDEO';
}
