import axios, { AxiosInstance } from 'axios';
import { 
  LoginRequest, 
  TokenPair, 
  User, 
  Agent,
  AgentCreate,
  Command, 
  PasswordResetRequest,
  PasswordResetConfirm,
  AdSetRule,
  AdSetRuleCreate,
  AdSetRuleUpdate,
  RulePreview,
  GeneratedRule,
  CampaignAnalysis,
  RuleSchema,
  FilterConfig,
} from '../types';

class ApiService {
  private api: AxiosInstance;

  constructor() {
    this.api = axios.create({
      baseURL: '/api',
      headers: {
        'Content-Type': 'application/json',
      },
    });

    // Add request interceptor to include auth token
    this.api.interceptors.request.use((config) => {
      const token = localStorage.getItem('access_token');
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      }
      return config;
    });

    // Add response interceptor to handle token refresh
    this.api.interceptors.response.use(
      (response) => response,
      async (error) => {
        if (error.response?.status === 401) {
          const refreshToken = localStorage.getItem('refresh_token');
          if (refreshToken) {
            try {
              const response = await this.refreshToken({ refresh: refreshToken });
              localStorage.setItem('access_token', response.data.access);
              localStorage.setItem('refresh_token', response.data.refresh);
              // Retry the original request
              return this.api.request(error.config);
            } catch (refreshError) {
              localStorage.removeItem('access_token');
              localStorage.removeItem('refresh_token');
              window.location.href = '/login';
            }
          } else {
            window.location.href = '/login';
          }
        }
        return Promise.reject(error);
      }
    );
  }

  // Auth endpoints
  async login(credentials: LoginRequest): Promise<{ data: TokenPair }> {
    return this.api.post('/api/auth/login', credentials);
  }

  async refreshToken(payload: { refresh: string }): Promise<{ data: TokenPair }> {
    return this.api.post('/api/auth/refresh', payload);
  }

  async requestPasswordReset(payload: PasswordResetRequest): Promise<{ data: { message: string } }> {
    return this.api.post('/api/auth/request-password-reset', payload);
  }

  async resetPassword(payload: PasswordResetConfirm): Promise<{ data: { message: string } }> {
    return this.api.post('/api/auth/reset-password', payload);
  }

  // User endpoints
  async getUsers(): Promise<{ data: User[] }> {
    return this.api.get('/api/users/');
  }

  async createUser(user: Omit<User, 'created_at' | 'last_login'> & { password: string }): Promise<{ data: User }> {
    return this.api.post('/api/users/', user);
  }

  async deleteUser(userId: string): Promise<void> {
    return this.api.delete(`/api/users/${userId}`);
  }

  // Agent endpoints
  async getAgents(): Promise<{ data: Agent[] }> {
    return this.api.get('/api/agents/');
  }

  /** Force the agent to do an immediate Meta sync (backs the Refresh button). */
  async triggerSync(agentId: string): Promise<{ data: { status: string; counts?: any; synced_at?: string } }> {
    return this.api.post('/api/sync/trigger', { agent_id: agentId });
  }

  async createAgent(agent: AgentCreate): Promise<{ data: Agent }> {
    return this.api.post('/api/agents/', agent);
  }

  async getAgent(agentId: string): Promise<{ data: Agent }> {
    return this.api.get(`/api/agents/${agentId}`);
  }

  async updateAgent(agentId: string, agent: Partial<Agent>): Promise<{ data: Agent }> {
    return this.api.put(`/api/agents/${agentId}`, agent);
  }

  async deleteAgent(agentId: string): Promise<void> {
    return this.api.delete(`/api/agents/${agentId}`);
  }

  // Command endpoints
  async getCommands(status?: string): Promise<{ data: Command[] }> {
    const params = status ? { status_eq: status } : {};
    return this.api.get('/api/commands/', { params });
  }

  async getCommand(id: string): Promise<{ data: Command }> {
    return this.api.get(`/api/commands/${id}`);
  }

  async createCommand(command: Omit<Command, 'id' | 'status' | 'created_at'>): Promise<{ data: Command }> {
    return this.api.post('/api/commands/', command);
  }

  // Health check
  async healthCheck(): Promise<{ data: { status: string } }> {
    return this.api.get('/healthz');
  }

  // Meta API endpoints
  async testMetaConnection(agentId: string): Promise<{ data: any }> {
    return this.api.get(`/meta/test?agent_id=${agentId}`);
  }

  async getMetaAccount(agentId: string): Promise<{ data: any }> {
    return this.api.get(`/meta/account?agent_id=${agentId}`);
  }

  async getMetaCampaigns(agentId: string, datePreset?: string): Promise<{ data: any }> {
    const dp = datePreset ? `&date_preset=${datePreset}` : '';
    return this.api.get(`/meta/campaigns?agent_id=${agentId}${dp}`);
  }

  async getMetaInsights(agentId: string, datePreset?: string): Promise<{ data: any }> {
    const dp = datePreset ? `&date_preset=${datePreset}` : '';
    return this.api.get(`/meta/insights?agent_id=${agentId}${dp}`);
  }

  async getHierarchicalCampaigns(agentId: string, datePreset?: string): Promise<{ data: any }> {
    const dp = datePreset ? `&date_preset=${datePreset}` : '';
    return this.api.get(`/meta/campaigns/hierarchical?agent_id=${agentId}${dp}`);
  }

  async getCampaignAdSets(agentId: string, campaignId: string, datePreset?: string): Promise<{ data: any }> {
    const dp = datePreset ? `&date_preset=${datePreset}` : '';
    return this.api.get(`/meta/campaigns/${campaignId}/adsets?agent_id=${agentId}${dp}`);
  }

  async getAdSetAds(agentId: string, adsetId: string): Promise<{ data: any }> {
    return this.api.get(`/meta/adsets/${adsetId}/ads?agent_id=${agentId}`);
  }

  async updateAdSetStatus(agentId: string, adsetId: string, status: 'ACTIVE' | 'PAUSED' | 'ARCHIVED'): Promise<{ data: any }> {
    return this.api.put(`/meta/adsets/${adsetId}/status?agent_id=${agentId}`, { status });
  }

  async updateAdStatus(agentId: string, adId: string, status: 'ACTIVE' | 'PAUSED' | 'ARCHIVED'): Promise<{ data: any }> {
    return this.api.put(`/meta/ads/${adId}/status?agent_id=${agentId}`, { status });
  }

  async getCampaignOptimization(agentId: string, campaignId: string): Promise<{ data: any }> {
    return this.api.get(`/meta/optimization/${campaignId}?agent_id=${agentId}`);
  }

  async getAdSetDemographics(agentId: string, adsetId: string): Promise<{ data: any }> {
    return this.api.get(`/meta/demographics/${adsetId}?agent_id=${agentId}`);
  }

  // Breakdown & Analytics endpoints
  async getAgeGenderBreakdown(agentId: string, campaignId: string, datePreset?: string): Promise<{ data: any }> {
    const dp = datePreset ? `&date_preset=${datePreset}` : '';
    return this.api.get(`/meta/breakdowns/age-gender/${campaignId}?agent_id=${agentId}${dp}`);
  }

  async getPlatformBreakdown(agentId: string, campaignId: string, datePreset?: string): Promise<{ data: any }> {
    const dp = datePreset ? `&date_preset=${datePreset}` : '';
    return this.api.get(`/meta/breakdowns/platform/${campaignId}?agent_id=${agentId}${dp}`);
  }

  async getDailyBreakdown(agentId: string, campaignId: string, datePreset?: string): Promise<{ data: any }> {
    const dp = datePreset ? `&date_preset=${datePreset}` : '';
    return this.api.get(`/meta/breakdowns/daily/${campaignId}?agent_id=${agentId}${dp}`);
  }

  async getTimeComparison(agentId: string, campaignId: string): Promise<{ data: any }> {
    return this.api.get(`/meta/time-comparison/${campaignId}?agent_id=${agentId}`);
  }

  async getPixelQuality(agentId: string): Promise<{ data: any }> {
    return this.api.get(`/meta/pixel-quality?agent_id=${agentId}`);
  }

  async getCreativeThumbnails(agentId: string, creativeIds: string[]): Promise<{ data: any }> {
    return this.api.post('/meta/creatives/thumbnails', {
      agent_id: agentId,
      creative_ids: creativeIds,
    });
  }

  /** Direct MP4 URL for an ad — extracted from Meta's preview iframe so we
   *  can render <video> tags client-side without embedding the full Meta
   *  iframe (which loads ~1MB of FB JS and spams the console). */
  async getAdVideoUrl(agentId: string, adId: string): Promise<{ data: { status: string; video_url?: string; message?: string } }> {
    return this.api.get(`/meta/ads/${adId}/video-url?agent_id=${agentId}`);
  }

  async getAdPreview(agentId: string, adId: string, adFormat: string = 'DESKTOP_FEED_STANDARD'): Promise<{ data: any }> {
    return this.api.get(`/meta/ads/${adId}/preview?agent_id=${agentId}&ad_format=${adFormat}`);
  }

  // Ad Set Rules endpoints
  async getAdSetRules(agentId?: string, campaignId?: string): Promise<{ data: AdSetRule[] }> {
    const params: any = {};
    if (agentId) params.agent_id = agentId;
    if (campaignId) params.campaign_id = campaignId;
    return this.api.get('/api/ad-set-rules/', { params });
  }

  async getAdSetRule(ruleId: string): Promise<{ data: AdSetRule }> {
    return this.api.get(`/api/ad-set-rules/${ruleId}`);
  }

  async getRuleSchema(mode: 'basic' | 'advanced' = 'basic'): Promise<{ data: RuleSchema }> {
    return this.api.get(`/api/ad-set-rules/schema?mode=${mode}`);
  }

  async generateRule(
    naturalLanguage: string, 
    agentId: string, 
    campaignId: string,
    mode: 'basic' | 'advanced' = 'basic'
  ): Promise<{ data: GeneratedRule }> {
    return this.api.post('/api/ad-set-rules/generate', {
      natural_language: naturalLanguage,
      agent_id: agentId,
      campaign_id: campaignId,
      mode,
    });
  }

  async analyzeCampaign(agentId: string, campaignId: string): Promise<{ data: CampaignAnalysis }> {
    return this.api.post('/api/ad-set-rules/analyze', {
      agent_id: agentId,
      campaign_id: campaignId,
    });
  }

  async previewRule(agentId: string, campaignId: string, filterConfig: FilterConfig): Promise<{ data: RulePreview }> {
    return this.api.post('/api/ad-set-rules/preview', {
      agent_id: agentId,
      campaign_id: campaignId,
      filter_config: filterConfig,
    });
  }

  async createAdSetRule(rule: AdSetRuleCreate): Promise<{ data: AdSetRule }> {
    return this.api.post('/api/ad-set-rules/', rule);
  }

  async updateAdSetRule(ruleId: string, rule: AdSetRuleUpdate): Promise<{ data: AdSetRule }> {
    return this.api.put(`/api/ad-set-rules/${ruleId}`, rule);
  }

  async deleteAdSetRule(ruleId: string): Promise<void> {
    return this.api.delete(`/api/ad-set-rules/${ruleId}`);
  }

  async executeRule(ruleId: string): Promise<{ data: any }> {
    return this.api.post(`/api/ad-set-rules/${ruleId}/execute`);
  }

  // Campaign Insights endpoints
  async getCampaignHealth(agentId: string, campaignId: string): Promise<{ data: any }> {
    return this.api.post('/api/campaign-insights/health', { agent_id: agentId, campaign_id: campaignId });
  }

  async getQuickWins(agentId: string, campaignId: string): Promise<{ data: any }> {
    return this.api.post('/api/campaign-insights/quick-wins', { agent_id: agentId, campaign_id: campaignId });
  }

  // Optimization Insights endpoints (New Modular System)
  async runOptimizationAnalysis(
    agentId: string,
    campaignId: string,
    modules?: string[],
    includeSentiment?: boolean
  ): Promise<{ data: any }> {
    return this.api.post('/api/optimization-insights/analyze', {
      agent_id: agentId,
      campaign_id: campaignId,
      modules: modules || ['all'],
      include_sentiment: includeSentiment || false,
    });
  }

  async runOptimizationModule(
    agentId: string,
    campaignId: string,
    moduleName: 'bleeding_budget' | 'creative_fatigue' | 'scaling'
  ): Promise<{ data: any }> {
    return this.api.post(`/api/optimization-insights/module/${moduleName}`, {
      agent_id: agentId,
      campaign_id: campaignId,
    });
  }

  async runSentimentAnalysis(agentId: string, adIds: string[]): Promise<{ data: any }> {
    return this.api.post('/api/optimization-insights/sentiment', {
      agent_id: agentId,
      ad_ids: adIds,
    });
  }

  async analyzeCreative(agentId: string, creativeData: any, campaignContext?: any, currency?: string | null): Promise<{ data: any }> {
    return this.api.post('/api/optimization-insights/creative-analysis', {
      agent_id: agentId,
      creative_data: creativeData,
      campaign_context: campaignContext,
      currency: currency || undefined,
    });
  }

  /** Free-form AI chat for the simple dashboard's right panel.
   *  Returns a short grounded answer based on the provided context. */
  async aiChat(question: string, context?: any): Promise<{ data: { answer: string } }> {
    return this.api.post('/api/ai-chat/ask', { question, context });
  }

  async cloneWinner(
    agentId: string,
    adId: string,
    creativeId: string,
    performance: { roas: number; hook_rate: number; hold_rate: number; top_audience?: string },
    dateRange?: string,
    adName?: string,
    demoVideoPath?: string
  ): Promise<{ data: any }> {
    return this.api.post('/api/clone-winner', {
      agent_id: agentId,
      ad_id: adId,
      creative_id: creativeId,
      performance,
      date_range: dateRange || 'last_30d',
      ad_name: adName,
      demo_video_path: demoVideoPath,
    });
  }

  async updateCampaignConfig(
    agentId: string,
    campaignId: string,
    config: { target_cpa?: number; target_roas?: number }
  ): Promise<{ data: any }> {
    return this.api.post('/api/optimization-insights/config', {
      agent_id: agentId,
      campaign_id: campaignId,
      ...config,
    });
  }

  async executeRecommendationAction(
    agentId: string,
    actionType:
      | 'pause'
      | 'activate'
      | 'archive'
      | 'budget'
      | 'duplicate'
      | 'set_frequency_cap'
      | 'set_bid_strategy',
    entityId: string,
    actionParams?: {
      daily_budget?: number;
      lifetime_budget?: number;
      max_frequency?: number;
      interval_days?: number;
      event?: 'IMPRESSIONS' | 'REACH';
      bid_strategy?: 'LOWEST_COST_WITHOUT_CAP' | 'LOWEST_COST_WITH_BID_CAP' | 'COST_CAP' | 'LOWEST_COST_WITH_MIN_ROAS';
      bid_amount?: number;
      status_option?: 'PAUSED' | 'ACTIVE';
      rename_suffix?: string;
    },
    entityType?: 'ad' | 'adset'
  ): Promise<{ data: any }> {
    return this.api.post('/api/optimization-insights/execute-action', {
      agent_id: agentId,
      action_type: actionType,
      entity_id: entityId,
      entity_type: entityType,
      action_params: actionParams,
    });
  }

  // Notification endpoints
  async getNotifications(agentId?: string, isRead?: boolean): Promise<{ data: any[] }> {
    const params: any = {};
    if (agentId) params.agent_id = agentId;
    if (isRead !== undefined) params.is_read = isRead;
    return this.api.get('/api/notifications/', { params });
  }

  async createNotification(notification: any): Promise<{ data: any }> {
    return this.api.post('/api/notifications/', notification);
  }

  async markNotificationRead(notifId: string): Promise<void> {
    return this.api.patch(`/api/notifications/${notifId}/read`);
  }

  async markAllNotificationsRead(): Promise<void> {
    return this.api.patch('/api/notifications/read-all');
  }

  async deleteNotification(notifId: string): Promise<void> {
    return this.api.delete(`/api/notifications/${notifId}`);
  }

  async updateAdSetBudget(
    agentId: string,
    adsetId: string,
    dailyBudget?: number,
    lifetimeBudget?: number
  ): Promise<{ data: any }> {
    const params: any = {};
    if (dailyBudget !== undefined) params.daily_budget = dailyBudget;
    if (lifetimeBudget !== undefined) params.lifetime_budget = lifetimeBudget;
    return this.api.put(`/meta/adsets/${adsetId}/budget?agent_id=${agentId}`, params);
  }
}

export const apiService = new ApiService();
