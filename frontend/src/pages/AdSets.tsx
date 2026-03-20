import React, { useState, useEffect } from 'react';
import { apiService } from '../services/api';
import { Agent, MetaCampaign, MetaAdSet } from '../types';

const statusStyles: Record<string, string> = {
  ACTIVE: 'bg-scale-bg text-scale border border-[#C3EBD4]',
  PAUSED: 'bg-warning-bg text-warning border border-[#F0D98A]',
  ARCHIVED: 'bg-surface-2 text-text-muted border border-surface-border',
};

const AdSets: React.FC = () => {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [selectedAgent, setSelectedAgent] = useState<Agent | null>(null);
  const [campaigns, setCampaigns] = useState<MetaCampaign[]>([]);
  const [selectedCampaign, setSelectedCampaign] = useState<MetaCampaign | null>(null);
  const [adSets, setAdSets] = useState<MetaAdSet[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Fetch agents
  useEffect(() => {
    const fetchAgents = async () => {
      try {
        const res = await apiService.getAgents();
        const list = Array.isArray(res.data) ? res.data : [];
        setAgents(list);
        if (list.length > 0) setSelectedAgent(list[0]);
        else setLoading(false);
      } catch {
        setError('Failed to fetch agents');
        setLoading(false);
      }
    };
    fetchAgents();
  }, []);

  // Fetch campaigns when agent changes
  useEffect(() => {
    if (!selectedAgent) return;
    const fetchCampaigns = async () => {
      setLoading(true);
      try {
        const res = await apiService.getMetaCampaigns(selectedAgent.id);
        const list = Array.isArray(res.data) ? res.data : res.data?.campaigns || [];
        setCampaigns(list);
        if (list.length > 0) setSelectedCampaign(list[0]);
        else setLoading(false);
      } catch {
        setError('Failed to fetch campaigns');
        setLoading(false);
      }
    };
    fetchCampaigns();
  }, [selectedAgent]);

  // Fetch ad sets when campaign changes
  useEffect(() => {
    if (!selectedAgent || !selectedCampaign) return;
    const fetchAdSets = async () => {
      setLoading(true);
      try {
        const res = await apiService.getCampaignAdSets(selectedAgent.id, selectedCampaign.id);
        const list = res.data?.ad_sets || res.data?.data || (Array.isArray(res.data) ? res.data : []);
        setAdSets(list);
      } catch {
        setError('Failed to fetch ad sets');
      } finally {
        setLoading(false);
      }
    };
    fetchAdSets();
  }, [selectedAgent, selectedCampaign]);

  if (loading) {
    return (
      <div className="flex justify-center items-center min-h-[400px]">
        <div className="w-8 h-8 rounded-full border-2 border-accent border-t-transparent animate-spin" />
      </div>
    );
  }

  if (error && agents.length === 0) {
    return (
      <div className="p-4 bg-critical-bg border border-[#F5CECE] text-critical rounded-xl text-sm">
        {error}
      </div>
    );
  }

  return (
    <div>
      {/* Campaign selector */}
      {campaigns.length > 1 && (
        <div className="mb-4">
          <select
            value={selectedCampaign?.id || ''}
            onChange={(e) => {
              const c = campaigns.find(c => c.id === e.target.value);
              if (c) setSelectedCampaign(c);
            }}
            className="input max-w-xs"
          >
            {campaigns.map(c => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>
      )}

      {/* Ad Sets table */}
      <div className="card overflow-hidden">
        <div className="px-6 py-4 border-b border-surface-border">
          <h2 className="font-display text-base font-bold">
            Ad Sets {selectedCampaign ? `— ${selectedCampaign.name}` : ''}
          </h2>
          <p className="text-xs text-text-muted mt-1">{adSets.length} ad set{adSets.length !== 1 ? 's' : ''}</p>
        </div>

        {adSets.length === 0 ? (
          <div className="p-8 text-center text-text-muted text-sm">
            No ad sets found for this campaign.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-surface-border bg-surface-2">
                  <th className="text-left px-6 py-3 text-[11px] uppercase tracking-[0.07em] text-text-muted font-medium">Name</th>
                  <th className="text-left px-4 py-3 text-[11px] uppercase tracking-[0.07em] text-text-muted font-medium">Status</th>
                  <th className="text-right px-4 py-3 text-[11px] uppercase tracking-[0.07em] text-text-muted font-medium">Daily Budget</th>
                  <th className="text-right px-4 py-3 text-[11px] uppercase tracking-[0.07em] text-text-muted font-medium">Spend</th>
                  <th className="text-right px-4 py-3 text-[11px] uppercase tracking-[0.07em] text-text-muted font-medium">Impressions</th>
                  <th className="text-right px-6 py-3 text-[11px] uppercase tracking-[0.07em] text-text-muted font-medium">Clicks</th>
                </tr>
              </thead>
              <tbody>
                {adSets.map((adSet) => {
                  const metrics = adSet.performance_metrics || {};
                  const status = adSet.effective_status || adSet.status || 'UNKNOWN';
                  return (
                    <tr key={adSet.id} className="border-b border-surface-border hover:bg-surface-2/50 transition-colors">
                      <td className="px-6 py-3 font-medium text-text-primary">{adSet.name}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-block text-[10px] font-bold px-2 py-[2px] rounded uppercase tracking-wider ${statusStyles[status] || statusStyles.ARCHIVED}`}>
                          {status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right text-text-secondary">
                        {adSet.daily_budget ? `$${(adSet.daily_budget / 100).toFixed(2)}` : '—'}
                      </td>
                      <td className="px-4 py-3 text-right text-text-secondary">
                        {metrics.spend ? `$${parseFloat(metrics.spend).toFixed(2)}` : '—'}
                      </td>
                      <td className="px-4 py-3 text-right text-text-secondary">
                        {metrics.impressions ? parseInt(metrics.impressions).toLocaleString() : '—'}
                      </td>
                      <td className="px-6 py-3 text-right text-text-secondary">
                        {metrics.clicks ? parseInt(metrics.clicks).toLocaleString() : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default AdSets;
