import json
import hmac
import hashlib
import time
import requests
import logging
from typing import Dict, List, Optional, Any
from pathlib import Path

logger = logging.getLogger(__name__)

# Rate limit constants
MAX_RETRIES = 3
INITIAL_BACKOFF = 60        # seconds — Meta recommends waiting at least 1 minute
BACKOFF_MULTIPLIER = 2      # exponential: 60s, 120s, 240s
CACHE_TTL = 60              # seconds — cache API responses to reduce duplicate calls
THROTTLE_THRESHOLD = 75     # start throttling at 75% usage

class MetaAPIClient:
    """Client for interacting with Meta's Marketing API"""
    
    def __init__(self, config_path: str = "config/meta_config.json"):
        self.config = self._load_config(config_path)
        self.base_url = self.config["meta_api"]["base_url"]
        self.access_token = self.config["meta_api"]["access_token"]
        self.ad_account_id = self.config["meta_api"]["ad_account_id"]
        self.app_id = self.config["meta_api"]["app_id"]
        self.app_secret = self.config["meta_api"].get("app_secret", "")
        self.timeout = self.config["meta_api"]["timeout"]
        self.appsecret_proof = self._generate_appsecret_proof()
        self._cache: Dict[str, Any] = {}           # {url: {"data": ..., "ts": time.time()}}
        self._usage_pct: float = 0.0                # current API usage percentage from Meta headers

    def _generate_appsecret_proof(self) -> str:
        """Generate appsecret_proof for Meta API requests.

        Meta requires this HMAC-SHA256 hash of the access token using the app secret
        when 'Require App Secret' is enabled in app settings.
        """
        if not self.app_secret:
            return ""
        return hmac.new(
            self.app_secret.encode("utf-8"),
            self.access_token.encode("utf-8"),
            hashlib.sha256
        ).hexdigest()
        
    def _load_config(self, config_path: str) -> Dict[str, Any]:
        """Load configuration from JSON file"""
        try:
            config_file = Path(config_path)
            if not config_file.exists():
                raise FileNotFoundError(f"Config file not found: {config_path}")
            
            with open(config_file, 'r') as f:
                return json.load(f)
        except Exception as e:
            logger.error(f"Failed to load config: {e}")
            raise
    
    def _make_request(self, endpoint: str, method: str = "GET", data: Optional[Dict] = None) -> Dict[str, Any]:
        """Make a request to Meta's API with retry, backoff, and caching.

        - GET requests are cached for CACHE_TTL seconds to reduce duplicate calls.
        - Rate limit errors (code 80004) trigger exponential backoff retries.
        - Monitors x-business-use-case-usage header to proactively throttle.
        Ref: https://developers.facebook.com/docs/graph-api/overview/rate-limiting#ads-management
        """
        url = f"{self.base_url}/{endpoint.lstrip('/')}"

        separator = "&" if "?" in url else "?"
        url = f"{url}{separator}access_token={self.access_token}"
        if self.appsecret_proof:
            url = f"{url}&appsecret_proof={self.appsecret_proof}"

        # Cache check for GET requests
        if method == "GET":
            cached = self._cache.get(url)
            if cached and (time.time() - cached["ts"]) < CACHE_TTL:
                logger.debug(f"Cache hit for {endpoint}")
                return cached["data"]

        # Proactive throttle: if Meta says we're near the limit, wait before calling
        if self._usage_pct >= THROTTLE_THRESHOLD:
            wait = 30 if self._usage_pct < 90 else 60
            logger.warning(f"API usage at {self._usage_pct:.0f}%, throttling for {wait}s")
            time.sleep(wait)

        headers = {"Content-Type": "application/json"}
        last_error = None

        for attempt in range(MAX_RETRIES + 1):
            try:
                if method == "GET":
                    response = requests.get(url, headers=headers, timeout=self.timeout)
                elif method == "POST":
                    response = requests.post(url, headers=headers, json=data, timeout=self.timeout)
                elif method == "PUT":
                    response = requests.put(url, headers=headers, json=data, timeout=self.timeout)
                elif method == "DELETE":
                    response = requests.delete(url, headers=headers, timeout=self.timeout)
                else:
                    raise ValueError(f"Unsupported HTTP method: {method}")

                # Parse Meta's rate limit usage headers
                self._parse_usage_headers(response)

                # Check for rate limit error before raise_for_status
                if response.status_code in (400, 429):
                    try:
                        body = response.json()
                        error = body.get("error", {})
                        error_code = error.get("code")
                        error_subcode = error.get("error_subcode")

                        if error_code == 80004 or error_subcode == 2446079 or response.status_code == 429:
                            backoff = INITIAL_BACKOFF * (BACKOFF_MULTIPLIER ** attempt)
                            logger.warning(
                                f"Rate limited (code={error_code}, subcode={error_subcode}). "
                                f"Attempt {attempt + 1}/{MAX_RETRIES + 1}. Waiting {backoff}s..."
                            )
                            last_error = Exception(f"Rate limited: {error.get('message', 'Too many calls')}")
                            if attempt < MAX_RETRIES:
                                time.sleep(backoff)
                                continue
                            else:
                                raise last_error
                    except (ValueError, KeyError):
                        pass

                response.raise_for_status()
                result = response.json()

                # Cache successful GET responses
                if method == "GET":
                    self._cache[url] = {"data": result, "ts": time.time()}

                return result

            except requests.exceptions.RequestException as e:
                last_error = e
                if attempt < MAX_RETRIES and (
                    isinstance(e, requests.exceptions.ConnectionError)
                    or (hasattr(e, 'response') and e.response is not None and e.response.status_code >= 500)
                ):
                    backoff = INITIAL_BACKOFF * (BACKOFF_MULTIPLIER ** attempt)
                    logger.warning(f"Request failed ({e}). Retrying in {backoff}s (attempt {attempt + 1}/{MAX_RETRIES + 1})")
                    time.sleep(backoff)
                    continue
                logger.error(f"API request failed: {e}")
                raise

        raise last_error or Exception("Max retries exceeded")

    def _parse_usage_headers(self, response: requests.Response) -> None:
        """Parse Meta's rate limit usage headers to track current usage percentage.
        Ref: https://developers.facebook.com/docs/graph-api/overview/rate-limiting#ads-management
        """
        usage_header = response.headers.get("x-business-use-case-usage") or response.headers.get("x-app-usage")
        if not usage_header:
            return
        try:
            usage_data = json.loads(usage_header)
            if isinstance(usage_data, dict):
                for _key, entries in usage_data.items():
                    if isinstance(entries, list) and entries:
                        entry = entries[0]
                        self._usage_pct = max(
                            entry.get("call_count", 0),
                            entry.get("total_cputime", 0),
                            entry.get("total_time", 0),
                        )
                        if self._usage_pct >= THROTTLE_THRESHOLD:
                            logger.warning(f"Meta API usage: {self._usage_pct:.0f}% (threshold: {THROTTLE_THRESHOLD}%)")
                        break
        except (json.JSONDecodeError, TypeError, AttributeError):
            pass

    def clear_cache(self) -> None:
        """Clear all cached API responses."""
        self._cache.clear()
    
    def get_app_info(self) -> Dict[str, Any]:
        """Get information about the Meta app"""
        endpoint = f"{self.app_id}"
        params = {"fields": "id,name"}
        # params = {"fields": "id,name,category,link,privacy_policy_url,terms_of_service_url"}
        response = self._make_request(f"{endpoint}?{'&'.join([f'{k}={v}' for k, v in params.items()])}")
        return response
    
    def get_ad_account_info(self) -> Dict[str, Any]:
        """Get information about the ad account"""
        endpoint = f"act_{self.ad_account_id}"
        params = {"fields": "id,account_id,currency,account_status,timezone_name"}
        response = self._make_request(f"{endpoint}?{'&'.join([f'{k}={v}' for k, v in params.items()])}")
        return response
    
    def get_campaigns(self, limit: int = 25) -> List[Dict[str, Any]]:
        """Get campaigns from the ad account"""
        endpoint = f"act_{self.ad_account_id}/campaigns"
        params = {"limit": limit, "fields": "id,name,status,objective,created_time,updated_time,daily_budget,lifetime_budget"}
        response = self._make_request(f"{endpoint}?{'&'.join([f'{k}={v}' for k, v in params.items()])}")
        return response.get("data", [])
    
    def get_insights(self, date_preset: str = "today") -> Dict[str, Any]:
        """Get insights/metrics for the ad account"""
        endpoint = f"act_{self.ad_account_id}/insights"
        params = {
            "date_preset": date_preset,
            "fields": "spend,impressions,clicks,ctr,cpc,cpm,reach,frequency"
        }
        response = self._make_request(f"{endpoint}?{'&'.join([f'{k}={v}' for k, v in params.items()])}")
        return response.get("data", [{}])[0] if response.get("data") else {}
    
    def get_ad_sets(self, campaign_id: str, limit: int = 25, date_preset: str = "last_30d") -> List[Dict[str, Any]]:
        """Get ad sets for a specific campaign with performance metrics

        Args:
            campaign_id: The campaign ID to fetch ad sets for
            limit: Maximum number of ad sets to return
            date_preset: Date range for insights (e.g., 'last_30d', 'last_7d')

        Returns:
            List of ad sets with their performance metrics
        """
        # Build the endpoint URL with access_token as query parameter (required by Meta API)
        url = f"{self.base_url}/{campaign_id}/adsets"

        # Include insights fields for performance metrics
        fields = (
            "id,name,status,effective_status,daily_budget,lifetime_budget,"
            "optimization_goal,created_time,updated_time,targeting,bid_strategy,pacing_type,"
            "insights.date_preset({date_preset}){{spend,impressions,clicks,ctr,cpc,cpm,reach,frequency,"
            "actions,action_values,cost_per_action_type}}"
        ).format(date_preset=date_preset)

        params = {
            "access_token": self.access_token,
            "limit": limit,
            "fields": fields,
        }
        if self.appsecret_proof:
            params["appsecret_proof"] = self.appsecret_proof

        try:
            response = requests.get(url, params=params, timeout=self.timeout)
            response.raise_for_status()
            data = response.json()
            ad_sets = data.get("data", [])

            # Normalize insights structure for each ad set
            for ad_set in ad_sets:
                if "insights" in ad_set:
                    insights_data = ad_set["insights"]
                    if isinstance(insights_data, dict) and "data" in insights_data:
                        insights_list = insights_data["data"]
                    elif isinstance(insights_data, list):
                        insights_list = insights_data
                    else:
                        insights_list = []

                    ad_set["performance_metrics"] = insights_list[0] if insights_list else {}
                    del ad_set["insights"]
                else:
                    ad_set["performance_metrics"] = {}

            # Handle pagination
            while "paging" in data and "next" in data["paging"]:
                try:
                    next_url = data["paging"]["next"]
                    response = requests.get(next_url, timeout=self.timeout)
                    response.raise_for_status()
                    data = response.json()

                    # Normalize insights for paginated results
                    for ad_set in data.get("data", []):
                        if "insights" in ad_set:
                            insights_data = ad_set["insights"]
                            if isinstance(insights_data, dict) and "data" in insights_data:
                                insights_list = insights_data["data"]
                            elif isinstance(insights_data, list):
                                insights_list = insights_data
                            else:
                                insights_list = []

                            ad_set["performance_metrics"] = insights_list[0] if insights_list else {}
                            del ad_set["insights"]
                        else:
                            ad_set["performance_metrics"] = {}

                    ad_sets.extend(data.get("data", []))
                except Exception as e:
                    logger.warning(f"Failed to fetch next page of ad sets: {e}")
                    break

            return ad_sets

        except requests.exceptions.RequestException as e:
            logger.error(f"Failed to get ad sets for campaign {campaign_id}: {e}")
            raise
    
    def get_ads(self, ad_set_id: str, limit: int = 25) -> List[Dict[str, Any]]:
        """Get ads for a specific ad set"""
        url = f"{self.base_url}/{ad_set_id}/ads"
        params = {
            "access_token": self.access_token,
            "limit": limit,
            "fields": "id,name,status,effective_status,creative,created_time,updated_time"
        }
        if self.appsecret_proof:
            params["appsecret_proof"] = self.appsecret_proof

        try:
            response = requests.get(url, params=params, timeout=self.timeout)
            response.raise_for_status()
            return response.json().get("data", [])
        except requests.exceptions.RequestException as e:
            logger.error(f"Failed to get ads for ad set {ad_set_id}: {e}")
            raise
    
    def create_campaign(self, name: str, objective: str, status: str = "PAUSED") -> Dict[str, Any]:
        """Create a new campaign"""
        endpoint = f"act_{self.ad_account_id}/campaigns"
        data = {
            "name": name,
            "objective": objective,
            "status": status
        }
        return self._make_request(endpoint, method="POST", data=data)
    
    def _batch_fetch_by_ids(self, ids: List[str], fields: str, batch_size: int = 50, extra_params: str = "") -> Dict[str, Dict[str, Any]]:
        """Batch-fetch multiple objects by IDs using ?ids= parameter.

        Ref: https://developers.facebook.com/docs/graph-api/using-graph-api/#multiid

        Args:
            ids: List of object IDs to fetch
            fields: Comma-separated field names
            batch_size: Max IDs per request (Meta limit is 50)
            extra_params: Additional query params (e.g. "thumbnail_width=400&thumbnail_height=400")

        Returns:
            Dict mapping object_id -> field data
        """
        result: Dict[str, Dict[str, Any]] = {}

        for i in range(0, len(ids), batch_size):
            batch = ids[i:i + batch_size]
            ids_param = ",".join(batch)
            try:
                url = f"{self.base_url}/?ids={ids_param}&fields={fields}"
                if extra_params:
                    url = f"{url}&{extra_params}"
                separator = "&"
                url = f"{url}{separator}access_token={self.access_token}"
                if self.appsecret_proof:
                    url = f"{url}&appsecret_proof={self.appsecret_proof}"

                response = requests.get(url, headers={"Content-Type": "application/json"}, timeout=self.timeout)
                response.raise_for_status()
                data = response.json()

                if isinstance(data, dict):
                    for oid, obj in data.items():
                        if isinstance(obj, dict) and not obj.get("error"):
                            result[oid] = obj
            except Exception as e:
                logger.warning(f"Batch fetch failed (batch {i // batch_size + 1}): {e}")
                # Fallback: fetch individually
                for oid in batch:
                    try:
                        obj = self._make_request(f"{oid}?fields={fields}")
                        if isinstance(obj, dict) and obj.get("id"):
                            result[oid] = obj
                    except Exception:
                        pass

        return result

    def get_video_source_url(self, video_id: str) -> Optional[str]:
        """Get the downloadable source URL for a Meta video.

        Ref: https://developers.facebook.com/docs/graph-api/reference/video

        Args:
            video_id: Meta video object ID

        Returns:
            Video source URL string, or None if unavailable
        """
        try:
            data = self._make_request(f"{video_id}?fields=source,picture")
            return data.get("source") or data.get("picture")
        except Exception as e:
            logger.error(f"Failed to get video source URL for {video_id}: {e}")
            return None

    def get_creative_video_url(self, creative_id: str) -> Optional[Dict[str, Any]]:
        """Get the video source URL and metadata for a creative.

        Fetches the creative's video_id, then gets the video source URL.

        Args:
            creative_id: Meta creative ID

        Returns:
            Dict with {video_id, source_url, thumbnail_url} or None
        """
        try:
            creative = self._make_request(f"{creative_id}?fields=id,name,video_id,thumbnail_url,object_story_spec")
            video_id = creative.get("video_id")

            # Also check object_story_spec for video_id
            if not video_id:
                video_id = creative.get("object_story_spec", {}).get("video_data", {}).get("video_id")

            if not video_id:
                logger.warning(f"Creative {creative_id} has no video_id — may not be a video ad")
                return None

            source_url = self.get_video_source_url(video_id)
            return {
                "video_id": video_id,
                "source_url": source_url,
                "thumbnail_url": creative.get("thumbnail_url"),
                "creative_name": creative.get("name", ""),
            }
        except Exception as e:
            logger.error(f"Failed to get creative video URL for {creative_id}: {e}")
            return None

    def get_creative_thumbnails(self, creative_ids: List[str]) -> Dict[str, Dict[str, Any]]:
        """Batch-fetch creative thumbnail URLs for a list of creative IDs.

        Uses a 5-step priority chain to get the best available thumbnail:
        1. effective_object_story_id → full_picture (most reliable, ~720px, all ad types)
        2. thumbnail_url with custom dimensions (quick but may be cropped/empty)
        3. object_story_spec deep extraction (video_data, link_data, photo_data)
        4. video_id → picture field (video-specific)
        5. image_hash → adimages URL resolution (for hash-only creatives)

        Reference:
        - https://stackoverflow.com/questions/27801279/how-do-i-retrieve-thumbnail-from-facebook-ad-api
        - https://developers.facebook.com/docs/marketing-api/reference/ad-creative/
        - https://developers.facebook.com/docs/graph-api/reference/video/thumbnails/

        Args:
            creative_ids: List of creative IDs to fetch thumbnails for

        Returns:
            Dict mapping creative_id -> {id, name, thumbnail_url, image_url, video_id, ...}
        """
        result: Dict[str, Dict[str, Any]] = {}

        # ── Step 1: Batch-fetch creative details (1 API call per 50 creatives) ──
        # Use batch ?ids= for speed, then enhance with individual calls only if needed.
        # Ref: https://stackoverflow.com/questions/27801279/how-do-i-retrieve-thumbnail-from-facebook-ad-api
        creative_fields = (
            "id,name,thumbnail_url,image_url,image_hash,video_id,"
            "object_type,effective_object_story_id,object_story_spec"
        )

        # Batch fetch first (fast — 1 call for all creatives)
        result = self._batch_fetch_by_ids(creative_ids, creative_fields, extra_params="thumbnail_width=400&thumbnail_height=400")
        logger.info(f"Creative batch fetch: requested {len(creative_ids)}, got {len(result)}, with thumbnail_url: {sum(1 for d in result.values() if d.get('thumbnail_url'))}")

        # For any creatives missing from batch, try individual fetch
        missing = [cid for cid in creative_ids if cid not in result]
        if missing:
            logger.info(f"Fetching {len(missing)} missing creatives individually")
            for cid in missing:
                try:
                    data = self._make_request(f"{cid}?fields={creative_fields}&thumbnail_width=400&thumbnail_height=400")
                    if isinstance(data, dict) and data.get("id"):
                        result[cid] = data
                except Exception as e:
                    logger.warning(f"Individual creative fetch failed for {cid}: {e}")

        # ── Step 2: Use effective_object_story_id → full_picture (MOST RELIABLE) ──
        story_ids_map: Dict[str, str] = {}  # story_id -> creative_id
        for cid, data in result.items():
            if not self._has_good_thumbnail(data):
                story_id = data.get("effective_object_story_id")
                if story_id:
                    story_ids_map[story_id] = cid

        if story_ids_map:
            logger.info(f"Fetching full_picture for {len(story_ids_map)} creatives via effective_object_story_id")
            posts = self._batch_fetch_by_ids(list(story_ids_map.keys()), "id,full_picture")
            for sid, pdata in posts.items():
                if pdata.get("full_picture"):
                    cid = story_ids_map.get(sid)
                    if cid and cid in result:
                        result[cid]["thumbnail_url"] = pdata["full_picture"]

        # ── Step 3: Extract from object_story_spec ──
        for cid, data in result.items():
            if self._has_good_thumbnail(data):
                continue
            spec = data.get("object_story_spec", {})
            # Video ads
            vid_data = spec.get("video_data", {})
            if vid_data.get("image_url"):
                data["thumbnail_url"] = vid_data["image_url"]
                continue
            # Link ads
            lnk_data = spec.get("link_data", {})
            if lnk_data.get("picture"):
                data["thumbnail_url"] = lnk_data["picture"]
                continue
            if lnk_data.get("image_url"):
                data["thumbnail_url"] = lnk_data["image_url"]
                continue
            # Photo ads
            pho_data = spec.get("photo_data", {})
            if pho_data.get("url"):
                data["thumbnail_url"] = pho_data["url"]
                continue

        # ── Step 4: Fetch video picture for video creatives still missing ──
        video_ids_map: Dict[str, str] = {}
        for cid, data in result.items():
            if self._has_good_thumbnail(data):
                continue
            vid = data.get("video_id")
            if not vid:
                vid = data.get("object_story_spec", {}).get("video_data", {}).get("video_id")
            if vid:
                video_ids_map[vid] = cid

        if video_ids_map:
            logger.info(f"Fetching video picture for {len(video_ids_map)} video creatives")
            vid_results = self._batch_fetch_by_ids(list(video_ids_map.keys()), "id,picture")
            for vid, vdata in vid_results.items():
                if vdata.get("picture"):
                    cid = video_ids_map.get(vid)
                    if cid and cid in result:
                        result[cid]["thumbnail_url"] = vdata["picture"]

        # ── Step 5: Resolve image_hash via adimages endpoint ──
        hashes_map: Dict[str, str] = {}  # hash -> creative_id
        for cid, data in result.items():
            if self._has_good_thumbnail(data):
                continue
            img_hash = data.get("image_hash")
            if not img_hash:
                # Check object_story_spec for image_hash
                spec = data.get("object_story_spec", {})
                img_hash = (
                    spec.get("link_data", {}).get("image_hash") or
                    spec.get("photo_data", {}).get("image_hash") or
                    spec.get("video_data", {}).get("image_hash")
                )
            if img_hash:
                hashes_map[img_hash] = cid

        if hashes_map:
            logger.info(f"Resolving {len(hashes_map)} image hashes via adimages endpoint")
            try:
                hashes_json = json.dumps(list(hashes_map.keys()))
                endpoint = f"act_{self.ad_account_id}/adimages?hashes={hashes_json}&fields=url,url_128,permalink_url,hash"
                img_data = self._make_request(endpoint)
                images = img_data.get("data", {})
                # Response can be {hash: {url, ...}} or {data: [{hash, url, ...}]}
                if isinstance(images, dict):
                    for h, idata in images.items():
                        if isinstance(idata, dict) and (idata.get("url") or idata.get("permalink_url")):
                            cid = hashes_map.get(h)
                            if cid and cid in result:
                                result[cid]["thumbnail_url"] = idata.get("permalink_url") or idata.get("url")
                elif isinstance(images, list):
                    for idata in images:
                        h = idata.get("hash")
                        if h and h in hashes_map:
                            cid = hashes_map[h]
                            if cid in result:
                                result[cid]["thumbnail_url"] = idata.get("permalink_url") or idata.get("url")
            except Exception as e:
                logger.warning(f"Image hash resolution failed: {e}")

        # ── Cleanup ──
        thumb_count = sum(1 for d in result.values() if self._has_good_thumbnail(d))
        logger.info(f"Thumbnail results: {thumb_count}/{len(result)} creatives have thumbnails")
        for cid in result:
            result[cid].pop("object_story_spec", None)
            result[cid].pop("effective_object_story_id", None)

        return result

    def _has_good_thumbnail(self, data: Dict[str, Any]) -> bool:
        """Check if creative data has a usable thumbnail URL."""
        url = data.get("thumbnail_url") or data.get("image_url")
        if not url or not isinstance(url, str):
            return False
        # Reject tiny default thumbnails (64x64)
        if "64x64" in url or len(url) < 20:
            return False
        return True

    def get_campaigns_detailed(self, limit: int = 25, date_preset: str = "last_30d") -> List[Dict[str, Any]]:
        """Get campaigns with detailed ad sets and ads using nested field requests
        
        Uses Meta API's nested field syntax to fetch campaigns, ad sets, and ads
        in a single API call to avoid rate limits.
        Includes insights (spend, impressions, clicks, etc.) using nested insights fields.
        
        Enhanced with additional metrics for optimization modules:
        - Video metrics (video_3_sec_watched_actions, video_thruplay_watched_actions)
        - Landing page metrics (landing_page_views, outbound_clicks)
        - Conversion actions
        - Action values for ROAS calculation
        
        Reference: 
        - https://stackoverflow.com/questions/68576154/facebook-developer-apis-trying-to-fetch-all-the-campaigns-adsets-and-ads
        - https://stackoverflow.com/questions/60916171/how-can-i-get-the-amount-spent-faceook-marketing-api
        - https://developers.facebook.com/docs/marketing-api/reference/ads-insights/
        """
        endpoint = f"act_{self.ad_account_id}/campaigns"
        
        # Use nested fields to get campaigns with their ad sets and ads in a single call
        # Enhanced field list for optimization modules
        # Added: video metrics, landing page metrics, action_values for ROAS
        # Enhanced field list with video_3_sec_watched_actions and video_thruplay_watched_actions
        # for hook rate and hold rate calculations
        insight_fields = (
            "spend,impressions,clicks,ctr,cpc,cpm,reach,frequency,"
            "actions,action_values,cost_per_action_type,"
            "video_3_sec_watched_actions,video_thruplay_watched_actions,"
            "video_30_sec_watched_actions,video_p25_watched_actions,video_p50_watched_actions,"
            "video_p75_watched_actions,video_p100_watched_actions,"
            "inline_link_clicks,outbound_clicks,landing_page_views"
        )
        # Use .date_preset() modifier on nested insights fields so Meta knows which date range
        # to use for metrics. Without this, Meta returns empty insights arrays.
        # Ref: https://developers.facebook.com/docs/marketing-api/insights/parameters/v22.0
        fields = (
            f"id,name,status,objective,created_time,updated_time,daily_budget,lifetime_budget,"
            f"insights.date_preset({date_preset}){{{insight_fields}}},"
            f"adsets{{id,name,status,effective_status,daily_budget,lifetime_budget,optimization_goal,created_time,updated_time,"
            f"targeting,bid_strategy,pacing_type,"
            f"insights.date_preset({date_preset}){{{insight_fields}}},"
            f"ads{{id,name,status,effective_status,creative{{id}},created_time,updated_time,"
            f"insights.date_preset({date_preset}){{{insight_fields}}}}}}}"
        )

        params = {
            "limit": limit,
            "fields": fields,
        }
        
        try:
            response = self._make_request(f"{endpoint}?{'&'.join([f'{k}={v}' for k, v in params.items()])}")
            campaigns = response.get("data", [])
            
            # Handle pagination if needed
            while "paging" in response and "next" in response["paging"]:
                try:
                    next_url = response["paging"]["next"]
                    # Extract the query string from the full URL
                    if "?" in next_url:
                        query_string = next_url.split("?")[1]
                        response = self._make_request(f"{endpoint}?{query_string}")
                        campaigns.extend(response.get("data", []))
                    else:
                        break
                except Exception as e:
                    logger.warning(f"Failed to fetch next page: {e}")
                    break
            
            # Normalize the structure - Meta API returns nested data in 'data' field
            for campaign in campaigns:
                # Normalize insights - Meta API returns insights as a list with one object
                if "insights" in campaign:
                    insights_data = campaign["insights"]
                    if isinstance(insights_data, dict) and "data" in insights_data:
                        insights_list = insights_data["data"]
                    elif isinstance(insights_data, list):
                        insights_list = insights_data
                    else:
                        insights_list = []
                    
                    # Extract the first insights object (or empty dict if none)
                    campaign["performance_metrics"] = insights_list[0] if insights_list else {}
                    del campaign["insights"]
                else:
                    campaign["performance_metrics"] = {}
                
                # Ensure ad_sets is a list
                # Meta API returns nested fields as objects with 'data' and 'paging' keys
                if "adsets" in campaign:
                    if isinstance(campaign["adsets"], dict) and "data" in campaign["adsets"]:
                        campaign["ad_sets"] = campaign["adsets"]["data"]
                    elif isinstance(campaign["adsets"], list):
                        # Sometimes it might already be a list
                        campaign["ad_sets"] = campaign["adsets"]
                    else:
                        campaign["ad_sets"] = []
                    # Remove the original 'adsets' key if it exists
                    if "adsets" in campaign:
                        del campaign["adsets"]
                else:
                    campaign["ad_sets"] = []
                
                # Normalize ads and insights within each ad set
                for ad_set in campaign.get("ad_sets", []):
                    # Normalize ad set insights
                    if "insights" in ad_set:
                        insights_data = ad_set["insights"]
                        if isinstance(insights_data, dict) and "data" in insights_data:
                            insights_list = insights_data["data"]
                        elif isinstance(insights_data, list):
                            insights_list = insights_data
                        else:
                            insights_list = []
                        
                        ad_set["performance_metrics"] = insights_list[0] if insights_list else {}
                        del ad_set["insights"]
                    else:
                        ad_set["performance_metrics"] = {}
                    
                    # Normalize ads
                    if "ads" in ad_set:
                        if isinstance(ad_set["ads"], dict) and "data" in ad_set["ads"]:
                            ad_set["ads"] = ad_set["ads"]["data"]
                        elif isinstance(ad_set["ads"], list):
                            # Sometimes it might already be a list
                            pass  # Already a list, no need to change
                        else:
                            ad_set["ads"] = []
                    else:
                        ad_set["ads"] = []
                    
                    # Normalize insights for each ad
                    for ad in ad_set.get("ads", []):
                        if "insights" in ad:
                            insights_data = ad["insights"]
                            if isinstance(insights_data, dict) and "data" in insights_data:
                                insights_list = insights_data["data"]
                            elif isinstance(insights_data, list):
                                insights_list = insights_data
                            else:
                                insights_list = []
                            
                            ad["performance_metrics"] = insights_list[0] if insights_list else {}
                            del ad["insights"]
                        else:
                            ad["performance_metrics"] = {}

            # Batch-fetch creative thumbnails and merge back into ads
            try:
                creative_ids = set()
                for campaign in campaigns:
                    for ad_set in campaign.get("ad_sets", []):
                        for ad in ad_set.get("ads", []):
                            cid = ad.get("creative", {}).get("id")
                            if cid:
                                creative_ids.add(cid)

                logger.info(f"Found {len(creative_ids)} unique creative IDs to fetch thumbnails for")

                if creative_ids:
                    thumbnails = self.get_creative_thumbnails(list(creative_ids))
                    merged_count = 0
                    thumb_count = 0
                    for campaign in campaigns:
                        for ad_set in campaign.get("ad_sets", []):
                            for ad in ad_set.get("ads", []):
                                cid = ad.get("creative", {}).get("id")
                                if cid and cid in thumbnails:
                                    thumb_data = thumbnails[cid]
                                    ad["creative"] = {**ad.get("creative", {}), **thumb_data}
                                    merged_count += 1
                                    if thumb_data.get("thumbnail_url"):
                                        thumb_count += 1
                    logger.info(f"Merged thumbnails into {merged_count}/{len(creative_ids)} ads ({thumb_count} have thumbnail_url)")
                    if thumb_count == 0 and merged_count > 0:
                        logger.warning("All creative merges completed but NONE have thumbnail_url — check API permissions")
                        # Log first creative's data for debugging
                        first_cid = list(thumbnails.keys())[0] if thumbnails else None
                        if first_cid:
                            logger.warning(f"Sample creative {first_cid}: {list(thumbnails[first_cid].keys())}")
            except Exception as e:
                logger.error(f"Failed to fetch creative thumbnails: {e}")
                import traceback
                logger.error(traceback.format_exc())

            return campaigns
            
        except Exception as e:
            logger.error(f"Failed to get detailed campaigns: {e}")
            # Fallback to the old method if nested fields fail
            logger.warning("Falling back to separate API calls method")
            campaigns = self.get_campaigns(limit)
            
            for campaign in campaigns:
                try:
                    # Get ad sets for this campaign
                    ad_sets = self.get_ad_sets(campaign["id"], limit=50)
                    campaign["ad_sets"] = ad_sets
                    
                    # Get ads for each ad set
                    for ad_set in ad_sets:
                        try:
                            ads = self.get_ads(ad_set["id"], limit=50)
                            ad_set["ads"] = ads
                        except Exception as e:
                            logger.warning(f"Failed to get ads for ad set {ad_set.get('id')}: {e}")
                            ad_set["ads"] = []
                            
                except Exception as e:
                    logger.warning(f"Failed to get ad sets for campaign {campaign.get('id')}: {e}")
                    campaign["ad_sets"] = []
            
            return campaigns

    def update_ad_set_status(self, ad_set_id: str, status: str) -> Dict[str, Any]:
        """Update the status of an ad set (ACTIVE, PAUSED, ARCHIVED)
        
        According to Meta's Marketing API documentation:
        https://developers.facebook.com/docs/marketing-api/reference/ad-campaign/
        Updates should use POST with form data, not PUT with JSON.
        """
        endpoint = ad_set_id
        # Meta API requires form data, not JSON for updates
        data = {
            "status": status
        }
        
        try:
            # Meta API uses POST for updates, not PUT, and requires form data
            # According to Meta API docs, access_token can be in query params or form data
            url = f"{self.base_url}/{endpoint.lstrip('/')}"
            params = {
                "access_token": self.access_token
            }
            if self.appsecret_proof:
                params["appsecret_proof"] = self.appsecret_proof

            # Use POST with form data (data parameter) instead of PUT with JSON
            # Include access_token in query params as per Meta API documentation examples
            response = requests.post(url, params=params, data=data, timeout=self.timeout)
            response.raise_for_status()
            return response.json()
            
        except requests.exceptions.HTTPError as e:
            # If Meta API returns an error, log it and re-raise
            error_msg = f"Meta API error updating ad set {ad_set_id}: {e}"
            if hasattr(e, 'response') and e.response:
                try:
                    error_data = e.response.json()
                    if 'error' in error_data:
                        error_info = error_data['error']
                        error_msg = f"Meta API Error {error_info.get('code', '')}: {error_info.get('message', str(e))}"
                        logger.error(f"{error_msg} - Full response: {error_data}")
                except:
                    error_msg = f"{error_msg} - Response: {e.response.text}"
            logger.error(error_msg)
            raise
        except requests.exceptions.RequestException as e:
            logger.error(f"API request failed: {e}")
            raise

    def get_insights_with_breakdowns(
        self, 
        object_id: str, 
        breakdowns: List[str] = None,
        time_increment: str = None,
        date_preset: str = "last_30d"
    ) -> List[Dict[str, Any]]:
        """Get insights with breakdowns (e.g., by platform, time)
        
        Args:
            object_id: Campaign, AdSet, or Ad ID
            breakdowns: List of breakdown types (e.g., ['publisher_platform'], ['hourly_stats_aggregated_by_advertiser_time_zone'])
            time_increment: Time grouping ('1' for daily, 'all_days' for total)
            date_preset: Date range preset
            
        Returns:
            List of insights with breakdown dimensions
        """
        endpoint = f"{object_id}/insights"
        
        params = {
            "date_preset": date_preset,
            "fields": "spend,impressions,clicks,ctr,cpc,actions,action_values,reach,frequency",
        }
        
        if breakdowns:
            params["breakdowns"] = ",".join(breakdowns)
        
        if time_increment:
            params["time_increment"] = time_increment
            
        try:
            response = self._make_request(f"{endpoint}?{'&'.join([f'{k}={v}' for k, v in params.items()])}")
            return response.get("data", [])
        except Exception as e:
            logger.error(f"Failed to get insights with breakdowns: {e}")
            return []
    
    def get_platform_breakdown(self, object_id: str, date_preset: str = "last_30d") -> List[Dict[str, Any]]:
        """Get performance breakdown by platform (Facebook, Instagram, Audience Network, Messenger)
        
        Args:
            object_id: Campaign, AdSet, or Ad ID
            date_preset: Date range preset
            
        Returns:
            List of insights broken down by platform
        """
        return self.get_insights_with_breakdowns(
            object_id,
            breakdowns=["publisher_platform"],
            date_preset=date_preset
        )
    
    def get_hourly_breakdown(self, object_id: str, date_preset: str = "last_7d") -> List[Dict[str, Any]]:
        """Get performance breakdown by hour of day
        
        Args:
            object_id: Campaign, AdSet, or Ad ID
            date_preset: Date range preset
            
        Returns:
            List of insights broken down by hour
        """
        return self.get_insights_with_breakdowns(
            object_id,
            breakdowns=["hourly_stats_aggregated_by_advertiser_time_zone"],
            date_preset=date_preset
        )
    
    def get_time_comparison_insights(self, object_id: str) -> Dict[str, Any]:
        """Get insights for different time periods for comparison
        
        Fetches last 7 days and last 30 days for trend analysis
        
        Args:
            object_id: Campaign, AdSet, or Ad ID
            
        Returns:
            Dict with 'last_7d' and 'last_30d' insights
        """
        try:
            last_7d = self.get_insights_with_breakdowns(
                object_id,
                date_preset="last_7d"
            )
            last_30d = self.get_insights_with_breakdowns(
                object_id,
                date_preset="last_30d"
            )
            
            return {
                "last_7d": last_7d[0] if last_7d else {},
                "last_30d": last_30d[0] if last_30d else {}
            }
        except Exception as e:
            logger.error(f"Failed to get time comparison insights: {e}")
            return {"last_7d": {}, "last_30d": {}}
    
    def get_ad_comments(self, ad_id: str, limit: int = 100) -> List[Dict[str, Any]]:
        """Get comments for a specific ad
        
        Args:
            ad_id: Ad ID
            limit: Maximum number of comments to fetch
            
        Returns:
            List of comment objects
        """
        endpoint = f"{ad_id}/comments"
        params = {
            "limit": limit,
            "fields": "id,message,created_time,from,like_count,comment_count"
        }
        
        try:
            response = self._make_request(f"{endpoint}?{'&'.join([f'{k}={v}' for k, v in params.items()])}")
            comments = response.get("data", [])
            
            # Handle pagination for comments
            while "paging" in response and "next" in response["paging"] and len(comments) < limit:
                try:
                    next_url = response["paging"]["next"]
                    if "?" in next_url:
                        query_string = next_url.split("?")[1]
                        response = self._make_request(f"{endpoint}?{query_string}")
                        comments.extend(response.get("data", []))
                    else:
                        break
                except Exception as e:
                    logger.warning(f"Failed to fetch next page of comments: {e}")
                    break
            
            return comments[:limit]
        except Exception as e:
            logger.error(f"Failed to get ad comments: {e}")
            return []

    def update_ad_set_budget(self, ad_set_id: str, daily_budget: int = None, lifetime_budget: int = None) -> Dict[str, Any]:
        """Update the budget of an ad set (values in cents)

        Args:
            ad_set_id: The ID of the ad set to update
            daily_budget: New daily budget in cents (optional)
            lifetime_budget: New lifetime budget in cents (optional)

        Returns:
            Dict with the API response
        """
        url = f"{self.base_url}/{ad_set_id}"
        data = {}

        if daily_budget is not None:
            data["daily_budget"] = daily_budget
        if lifetime_budget is not None:
            data["lifetime_budget"] = lifetime_budget

        if not data:
            raise ValueError("At least one budget type (daily_budget or lifetime_budget) must be provided")

        try:
            params = {"access_token": self.access_token}
            if self.appsecret_proof:
                params["appsecret_proof"] = self.appsecret_proof

            response = requests.post(
                url,
                params=params,
                data=data,
                timeout=self.timeout
            )
            response.raise_for_status()
            return response.json()

        except requests.exceptions.HTTPError as e:
            error_msg = f"Meta API error updating ad set budget {ad_set_id}: {e}"
            if hasattr(e, 'response') and e.response:
                try:
                    error_data = e.response.json()
                    if 'error' in error_data:
                        error_info = error_data['error']
                        error_msg = f"Meta API Error {error_info.get('code', '')}: {error_info.get('message', str(e))}"
                        logger.error(f"{error_msg} - Full response: {error_data}")
                except:
                    error_msg = f"{error_msg} - Response: {e.response.text}"
            logger.error(error_msg)
            raise
        except requests.exceptions.RequestException as e:
            logger.error(f"API request failed: {e}")
            raise

    def create_automated_rule(
        self,
        name: str,
        evaluation_spec: Dict[str, Any],
        execution_spec: Dict[str, Any],
        schedule_spec: Dict[str, Any] = None,
        status: str = "ENABLED"
    ) -> Dict[str, Any]:
        """Create an automated rule on Meta's servers

        Meta Automated Rules use filters within evaluation_spec to scope which entities
        the rule applies to. Required filters include:
        - entity_type: "AD", "ADSET", or "CAMPAIGN"
        - time_preset: "LAST_7D", "LAST_14D", "LAST_30D", "LIFETIME", etc.
        - campaign.id or adset.id: with IN operator to scope to specific campaigns/ad sets

        Args:
            name: Rule name
            evaluation_spec: Evaluation specification with filters (must include entity_type,
                            time_preset, and campaign.id/adset.id scoping filters)
            execution_spec: Execution specification with action type
            schedule_spec: Schedule specification (optional, defaults to daily)
            status: Rule status - ENABLED or DISABLED

        Returns:
            Dict with the created rule data including ID

        Reference: https://developers.facebook.com/docs/marketing-api/reference/ad-rules-library/
        """
        url = f"{self.base_url}/act_{self.ad_account_id}/adrules_library"

        # Default schedule: run daily
        if schedule_spec is None:
            schedule_spec = {
                "schedule_type": "DAILY"
            }

        data = {
            "access_token": self.access_token,
            "name": name,
            "evaluation_spec": json.dumps(evaluation_spec) if isinstance(evaluation_spec, dict) else evaluation_spec,
            "execution_spec": json.dumps(execution_spec) if isinstance(execution_spec, dict) else execution_spec,
            "schedule_spec": json.dumps(schedule_spec) if isinstance(schedule_spec, dict) else schedule_spec,
            "status": status
        }
        if self.appsecret_proof:
            data["appsecret_proof"] = self.appsecret_proof

        try:
            response = requests.post(url, data=data, timeout=self.timeout)
            response.raise_for_status()
            return response.json()

        except requests.exceptions.HTTPError as e:
            error_msg = f"Meta API error creating automated rule: {e}"
            if hasattr(e, 'response') and e.response:
                try:
                    error_data = e.response.json()
                    if 'error' in error_data:
                        error_info = error_data['error']
                        error_msg = f"Meta API Error {error_info.get('code', '')}: {error_info.get('message', str(e))}"
                        logger.error(f"{error_msg} - Full response: {error_data}")
                except:
                    error_msg = f"{error_msg} - Response: {e.response.text}"
            logger.error(error_msg)
            raise
        except requests.exceptions.RequestException as e:
            logger.error(f"API request failed: {e}")
            raise

    def get_automated_rules(self, limit: int = 50) -> List[Dict[str, Any]]:
        """Get all automated rules for the ad account"""
        url = f"{self.base_url}/act_{self.ad_account_id}/adrules_library"
        params = {
            "access_token": self.access_token,
            "fields": "id,name,status,evaluation_spec,execution_spec,schedule_spec,created_time,updated_time",
            "limit": limit
        }
        if self.appsecret_proof:
            params["appsecret_proof"] = self.appsecret_proof

        try:
            response = requests.get(url, params=params, timeout=self.timeout)
            response.raise_for_status()
            return response.json().get("data", [])
        except requests.exceptions.RequestException as e:
            logger.error(f"Failed to get automated rules: {e}")
            raise

    def delete_automated_rule(self, rule_id: str) -> Dict[str, Any]:
        """Delete an automated rule"""
        url = f"{self.base_url}/{rule_id}"
        params = {"access_token": self.access_token}
        if self.appsecret_proof:
            params["appsecret_proof"] = self.appsecret_proof

        try:
            response = requests.delete(url, params=params, timeout=self.timeout)
            response.raise_for_status()
            return response.json()
        except requests.exceptions.RequestException as e:
            logger.error(f"Failed to delete automated rule {rule_id}: {e}")
            raise

    def update_automated_rule_status(self, rule_id: str, status: str) -> Dict[str, Any]:
        """Update the status of an automated rule (ENABLED/DISABLED)

        Args:
            rule_id: The ID of the rule to update
            status: New status - 'ENABLED' or 'DISABLED'

        Returns:
            Dict with the API response
        """
        url = f"{self.base_url}/{rule_id}"
        data = {
            "access_token": self.access_token,
            "status": status
        }
        if self.appsecret_proof:
            data["appsecret_proof"] = self.appsecret_proof

        try:
            response = requests.post(url, data=data, timeout=self.timeout)
            response.raise_for_status()
            return response.json()

        except requests.exceptions.HTTPError as e:
            error_msg = f"Meta API error updating rule status: {e}"
            if hasattr(e, 'response') and e.response:
                try:
                    error_data = e.response.json()
                    if 'error' in error_data:
                        error_info = error_data['error']
                        error_msg = f"Meta API Error {error_info.get('code', '')}: {error_info.get('message', str(e))}"
                except:
                    error_msg = f"{error_msg} - Response: {e.response.text}"
            logger.error(error_msg)
            raise
        except requests.exceptions.RequestException as e:
            logger.error(f"Failed to update automated rule status: {e}")
            raise

    def get_age_gender_breakdown(self, object_id: str, date_preset: str = "last_7d") -> List[Dict[str, Any]]:
        """Get performance breakdown by age and gender

        Args:
            object_id: Campaign, AdSet, or Ad ID
            date_preset: Date range preset

        Returns:
            List of insights broken down by age and gender
        """
        return self.get_insights_with_breakdowns(
            object_id,
            breakdowns=["age", "gender"],
            date_preset=date_preset
        )

    def get_daily_breakdown(self, object_id: str, date_preset: str = "last_7d") -> List[Dict[str, Any]]:
        """Get performance breakdown by day for sparkline/trend data

        Args:
            object_id: Campaign, AdSet, or Ad ID
            date_preset: Date range preset

        Returns:
            List of daily insights sorted by date
        """
        return self.get_insights_with_breakdowns(
            object_id,
            time_increment="1",
            date_preset=date_preset
        )

    def get_pixel_quality(self) -> Dict[str, Any]:
        """Get pixel health and event statistics for the ad account

        Fetches AdsPixel data and per-event stats using the Meta Marketing API.
        Reference: https://developers.facebook.com/docs/marketing-api/reference/ads-pixel/
        Reference: https://developers.facebook.com/docs/marketing-api/reference/ads-pixel/stats/

        Returns:
            Dict with pixel info and event stats
        """
        try:
            # Step 1: Get pixels for the ad account
            endpoint = f"act_{self.ad_account_id}/adspixels"
            params = {
                "fields": "id,name,last_fired_time,is_unavailable,enable_automatic_matching,automatic_matching_fields"
            }
            response = self._make_request(f"{endpoint}?{'&'.join([f'{k}={v}' for k, v in params.items()])}")
            pixels = response.get("data", [])

            if not pixels:
                return {"pixels": [], "events": []}

            pixel = pixels[0]  # Primary pixel
            pixel_id = pixel.get("id")

            # Step 2: Get event stats for the pixel (last 7 days)
            import time as _time
            end_time = int(_time.time())
            start_time = end_time - (7 * 24 * 60 * 60)

            stats_endpoint = f"{pixel_id}/stats"
            stats_params = {
                "aggregation": "event",
                "start_time": start_time,
                "end_time": end_time
            }

            try:
                stats_response = self._make_request(f"{stats_endpoint}?{'&'.join([f'{k}={v}' for k, v in stats_params.items()])}")
                event_stats = stats_response.get("data", [])
            except Exception as e:
                logger.warning(f"Failed to get pixel stats: {e}")
                event_stats = []

            return {
                "pixel": pixel,
                "events": event_stats
            }

        except Exception as e:
            logger.error(f"Failed to get pixel quality: {e}")
            return {"pixel": None, "events": []}

    def test_connection(self) -> bool:
        """Test the connection to Meta's API"""
        try:
            self.get_ad_account_info()
            return True
        except Exception as e:
            logger.error(f"Connection test failed: {e}")
            return False
