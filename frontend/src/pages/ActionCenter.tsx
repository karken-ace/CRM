import React, { useState, useEffect } from 'react';
import { apiService } from '../services/api';
import { Agent, MetaCampaign, Notification } from '../types';
import ConfirmDialog from '../components/ConfirmDialog';
import { showToast } from '../components/Toast';

/* ─── Score Ring ─────────────────────────────────────────────────────────── */

const ScoreRing: React.FC<{ score: number }> = ({ score }) => {
  const r = 38;
  const circumference = 2 * Math.PI * r;
  const offset = circumference - (score / 100) * circumference;

  return (
    <div className="relative w-[90px] h-[90px] shrink-0">
      <svg width="90" height="90" viewBox="0 0 90 90" className="-rotate-90">
        <circle cx="45" cy="45" r={r} fill="none" stroke="#E8E7E4" strokeWidth="7" />
        <circle cx="45" cy="45" r={r} fill="none" stroke="#3B82F6" strokeWidth="7"
          strokeDasharray={circumference} strokeDashoffset={offset} strokeLinecap="round"
          className="transition-all duration-1000 ease-out" />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-display text-[28px] font-bold leading-none text-text-primary">{score}</span>
        <span className="text-[10px] text-text-muted mt-0.5">/ 100</span>
      </div>
    </div>
  );
};

/* ─── Notification Badge ────────────────────────────────────────────────── */

const badgeStyles: Record<string, string> = {
  critical: 'bg-critical-bg text-critical border border-[#F5CECE]',
  warning:  'bg-warning-bg text-warning border border-[#F0D98A]',
  scale:    'bg-scale-bg text-scale border border-[#C3EBD4]',
  info:     'bg-info-bg text-info border border-[#C0D8F5]',
  success:  'bg-scale-bg text-scale border border-[#C3EBD4]',
};

const badgeLabel: Record<string, string> = {
  critical: 'Critical',
  warning:  'Medium',
  scale:    'Scale',
  info:     'Info',
  success:  'Success',
};

const actionBtnStyles: Record<string, string> = {
  critical: 'bg-critical text-white',
  warning:  'bg-warning text-white',
  scale:    'bg-scale text-white',
  info:     'bg-info text-white',
  outline:  'bg-transparent border border-surface-border text-text-primary',
};

/* ─── Action Center Page ─────────────────────────────────────────────────── */

const ActionCenter: React.FC = () => {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [selectedAgent, setSelectedAgent] = useState<Agent | null>(null);
  const [campaigns, setCampaigns] = useState<MetaCampaign[]>([]);
  const [optimization, setOptimization] = useState<any>(null);
  const [campaignHealth, setCampaignHealth] = useState<any>(null);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Confirm dialog state
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    message: string;
    detail?: string;
    variant: 'critical' | 'warning' | 'scale' | 'accent';
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [confirmLoading, setConfirmLoading] = useState(false);

  // Fetch agents on mount
  useEffect(() => {
    const fetchAgents = async () => {
      try {
        const res = await apiService.getAgents();
        const agentList = Array.isArray(res.data) ? res.data : [];
        setAgents(agentList);
        if (agentList.length > 0) {
          setSelectedAgent(agentList[0]);
        } else {
          setLoading(false);
        }
      } catch (err: any) {
        setError('Failed to fetch agents');
        setLoading(false);
      }
    };
    fetchAgents();
  }, []);

  // Fetch campaigns + optimization + health + notifications when agent changes
  useEffect(() => {
    if (!selectedAgent) return;
    const fetchData = async () => {
      setLoading(true);
      try {
        // Use hierarchical endpoint to get campaigns with nested ad sets
        const campaignsRes = await apiService.getHierarchicalCampaigns(selectedAgent.id);
        const rawData = campaignsRes.data;
        const campaignList = rawData?.data?.campaigns || rawData?.campaigns || [];
        setCampaigns(campaignList);

        // Find first active campaign for optimization + health
        const activeCampaign = campaignList.find((c: any) =>
          c.effective_status === 'ACTIVE' || c.status === 'ACTIVE'
        ) || campaignList[0];

        if (activeCampaign) {
          // Fetch optimization, campaign health, and notifications in parallel
          const [optRes, healthRes, notifRes] = await Promise.allSettled([
            apiService.runOptimizationAnalysis(
              selectedAgent.id,
              activeCampaign.id,
              ['all'],
              false
            ),
            apiService.getCampaignHealth(selectedAgent.id, activeCampaign.id),
            apiService.getNotifications(selectedAgent.id),
          ]);

          if (optRes.status === 'fulfilled') {
            setOptimization(optRes.value.data);
          }
          if (healthRes.status === 'fulfilled') {
            setCampaignHealth(healthRes.value.data);
          }
          if (notifRes.status === 'fulfilled') {
            const notifs = notifRes.value.data;
            setNotifications(Array.isArray(notifs) ? notifs : []);
          }
        } else {
          // No campaigns — still try notifications
          try {
            const notifRes = await apiService.getNotifications(selectedAgent.id);
            setNotifications(Array.isArray(notifRes.data) ? notifRes.data : []);
          } catch {
            // Notifications may not be available yet
          }
        }
      } catch (err: any) {
        setError('Failed to fetch campaign data');
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [selectedAgent]);

  // Derive stats
  const totalAdSets = campaigns.reduce((sum, c) => {
    return sum + (c.ad_sets?.length || 0);
  }, 0);

  const activeCampaigns = campaigns.filter(c =>
    c.effective_status === 'ACTIVE' || c.status === 'ACTIVE'
  ).length;

  const totalSpend = campaigns.reduce((sum, c) => {
    return sum + (c.performance_metrics?.spend ? parseFloat(c.performance_metrics.spend) : 0);
  }, 0);

  const totalDailyBudget = campaigns.reduce((sum, c) => {
    const budget = c.daily_budget ? parseFloat(String(c.daily_budget)) : 0;
    return sum + budget;
  }, 0);

  const recommendations = optimization?.recommendations || optimization?.results?.recommendations || [];
  const optimizationSummary = optimization?.summary || {};
  const healthScore = campaignHealth?.health_score ?? 0;

  const wasteAmount = optimizationSummary.total_estimated_savings
    ?? recommendations
      .filter((r: any) => r.type === 'budget_waste' || r.category === 'bleeding_budget')
      .reduce((sum: number, r: any) => sum + (r.estimated_savings || 0), 0);

  const revenueIncrease = optimizationSummary.total_estimated_revenue_increase
    ?? recommendations
      .filter((r: any) => r.type === 'scaling_opportunity' || r.category === 'scaling')
      .reduce((sum: number, r: any) => sum + (r.estimated_revenue_increase || 0), 0);

  const potentialSavings = recommendations
    .reduce((sum: number, r: any) => sum + (r.estimated_savings || 0), 0);

  const criticalCount = optimizationSummary.critical_issues ?? recommendations.filter((r: any) => r.priority === 'CRITICAL').length;
  const opportunityCount = optimizationSummary.opportunities ?? recommendations.filter((r: any) => r.priority === 'OPPORTUNITY').length;

  const healthLabel = healthScore >= 80 ? 'Very Good' : healthScore >= 60 ? 'Good' : healthScore >= 40 ? 'Fair' : 'Poor';

  const topWasteAdSet = recommendations.find((r: any) => r.type === 'budget_waste' || r.category === 'bleeding_budget');

  // Action handlers
  const handleExecuteAction = (actionType: string, entityId: string, entityName: string, variant: 'critical' | 'warning' | 'scale' | 'accent') => {
    const actionLabels: Record<string, string> = {
      pause: 'Pause Ad Set',
      activate: 'Activate Ad Set',
      budget: 'Adjust Budget',
    };

    setConfirmAction({
      title: actionLabels[actionType] || 'Confirm Action',
      message: `Are you sure you want to ${actionType} "${entityName}"?`,
      detail: 'This action will be sent to Meta and take effect immediately.',
      variant,
      onConfirm: async () => {
        if (!selectedAgent) return;
        await apiService.executeRecommendationAction(
          selectedAgent.id,
          actionType as any,
          entityId
        );
        showToast(`${actionLabels[actionType]} executed successfully`, 'success');
      },
    });
    setConfirmOpen(true);
  };

  const handleAutoFixAll = () => {
    const criticalRecs = recommendations.filter((r: any) => r.priority === 'CRITICAL');
    if (criticalRecs.length === 0) {
      showToast('No critical issues to fix', 'info');
      return;
    }

    setConfirmAction({
      title: 'Auto Fix All Critical Issues',
      message: `This will execute ${criticalRecs.length} action(s) on critical recommendations, primarily pausing ad sets with wasted spend.`,
      detail: 'All actions will be sent to Meta and take effect immediately.',
      variant: 'critical',
      onConfirm: async () => {
        if (!selectedAgent) return;
        let success = 0;
        let failed = 0;
        for (const rec of criticalRecs) {
          try {
            const actionType = rec.type === 'budget_waste' ? 'pause' : 'pause';
            await apiService.executeRecommendationAction(
              selectedAgent.id,
              actionType,
              rec.related_entity_id
            );
            success++;
          } catch {
            failed++;
          }
        }
        showToast(`Auto fix complete: ${success} succeeded, ${failed} failed`, success > 0 ? 'success' : 'error');
      },
    });
    setConfirmOpen(true);
  };

  const handleConfirm = async () => {
    if (!confirmAction) return;
    setConfirmLoading(true);
    try {
      await confirmAction.onConfirm();
    } catch (err: any) {
      showToast(err.message || 'Action failed', 'error');
    } finally {
      setConfirmLoading(false);
      setConfirmOpen(false);
      setConfirmAction(null);
    }
  };

  // Build display notifications from backend + optimization recs as fallback
  const displayNotifications: Array<{
    id: string;
    type: string;
    title: string;
    message: string;
    detail?: string;
    entityId?: string;
    entityName?: string;
    actions: Array<{ label: string; type: string; style: string }>;
  }> = [];

  // Add backend notifications first
  for (const n of notifications) {
    displayNotifications.push({
      id: n.id,
      type: n.type,
      title: n.title,
      message: n.message,
      detail: n.detail,
      entityId: n.related_entity_id,
      entityName: n.related_entity_name,
      actions: (n.actions || []).map(a => ({
        label: a.label,
        type: a.action_type,
        style: n.type === 'critical' ? 'critical' : n.type === 'warning' ? 'warning' : n.type === 'scale' ? 'scale' : 'outline',
      })),
    });
  }

  // If no backend notifications, generate from optimization recommendations
  if (displayNotifications.length === 0) {
    for (const rec of recommendations.slice(0, 5)) {
      const recType = rec.priority === 'CRITICAL' ? 'critical'
        : rec.type === 'scaling_opportunity' ? 'scale'
        : rec.priority === 'HIGH' ? 'warning'
        : 'info';

      const actions: Array<{ label: string; type: string; style: string }> = [];
      if (rec.type === 'budget_waste') {
        actions.push({ label: 'Pause Ad Set', type: 'pause', style: 'critical' });
      } else if (rec.type === 'scaling_opportunity') {
        actions.push({ label: 'Increase Budget', type: 'budget', style: 'scale' });
      } else if (rec.type === 'creative_alert') {
        actions.push({ label: 'Edit Hook', type: 'view', style: 'outline' });
        actions.push({ label: 'Swap Creative', type: 'view', style: 'warning' });
      } else {
        actions.push({ label: 'View Details', type: 'view', style: 'outline' });
      }

      displayNotifications.push({
        id: rec.id,
        type: recType,
        title: rec.metric_label || rec.title || 'Recommendation',
        message: rec.message,
        detail: rec.confidence ? `${rec.confidence}% confidence` : undefined,
        entityId: rec.related_entity_id,
        entityName: rec.related_entity_name,
        actions,
      });
    }
  }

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
      {/* ── Top Grid ─────────────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_1fr_320px] gap-4 mb-4">

        {/* Action Hub */}
        <div className="card p-6">
          <div className="text-[11px] uppercase tracking-[0.1em] text-text-muted font-medium mb-4">Action Hub</div>

          {/* Alert banner */}
          <div className="flex items-center gap-[10px] px-[14px] py-[10px] bg-critical-bg border border-[#F5CECE] rounded-lg mb-5">
            <span className="w-2 h-2 rounded-full bg-critical shrink-0 animate-pulse" />
            <span className="text-[13px] text-critical font-medium">
              {topWasteAdSet ? 'Inefficient spend detected' : 'Monitoring spend efficiency'}
            </span>
          </div>

          {/* Loss amounts */}
          <div className="grid grid-cols-2 gap-3 mb-5">
            <div className="bg-surface-2 rounded-[10px] px-4 py-[14px]">
              <div className="text-[11.5px] text-text-secondary mb-1">Lost past 7 days</div>
              <div className="font-display text-[26px] font-bold text-critical">
                ${wasteAmount.toFixed(0)}
              </div>
            </div>
            <div className="bg-surface-2 rounded-[10px] px-4 py-[14px]">
              <div className="text-[11.5px] text-text-secondary mb-1">
                {topWasteAdSet ? `Lost on ${topWasteAdSet.related_entity_name?.substring(0, 12) || 'Ad Set'}` : 'Lost on top ad set'}
              </div>
              <div className="font-display text-[26px] font-bold text-critical">
                ${topWasteAdSet?.detected_value ? Math.round(topWasteAdSet.detected_value) : '0'}
              </div>
            </div>
          </div>

          {/* Action buttons */}
          <div className="grid grid-cols-3 gap-2 mb-3">
            <button className="py-2 px-[10px] bg-surface-2 border border-surface-border rounded-lg text-xs font-medium text-text-primary hover:bg-surface-border transition-colors text-center">
              Review
            </button>
            <button className="py-2 px-[10px] bg-surface-2 border border-surface-border rounded-lg text-xs font-medium text-text-primary hover:bg-surface-border transition-colors text-center">
              Pause Losing
            </button>
            <button className="py-2 px-[10px] bg-surface-2 border border-surface-border rounded-lg text-xs font-medium text-text-primary hover:bg-surface-border transition-colors text-center">
              -30% Budget
            </button>
          </div>
          <button
            onClick={handleAutoFixAll}
            className="w-full py-[11px] bg-text-primary text-white rounded-lg text-[13.5px] font-medium font-display tracking-[0.02em] hover:opacity-[0.85] transition-opacity"
          >
            Auto fix all
          </button>
        </div>

        {/* Performance */}
        <div className="card p-6">
          <div className="text-[11px] uppercase tracking-[0.1em] text-text-muted font-medium mb-4">Overall Performance</div>

          <div className="flex items-center gap-6 mb-5">
            <ScoreRing score={healthScore} />
            <div className="flex-1">
              <div className="font-display text-[15px] font-semibold mb-1">{healthLabel}</div>
              {criticalCount > 0 ? (
                <div className="text-[13px] text-critical font-medium">{criticalCount} critical issue{criticalCount === 1 ? '' : 's'}</div>
              ) : recommendations.length > 0 ? (
                <div className="text-[13px] text-scale font-medium">{recommendations.length} optimization{recommendations.length === 1 ? '' : 's'} found</div>
              ) : (
                <div className="text-[13px] text-text-muted font-medium">No issues detected</div>
              )}
              <div className="text-[12.5px] text-text-muted mt-0.5">Health Score: {healthScore} / 100</div>
            </div>
          </div>

          <div className="flex items-center justify-between p-4 bg-scale-bg rounded-[10px] border border-[#C3EBD4] cursor-pointer">
            <div className="flex items-center gap-[10px]">
              <div className="w-8 h-8 rounded-lg bg-scale flex items-center justify-center text-[14px]">
                📈
              </div>
              <div>
                <div className="text-[13px] font-medium">Need help improving?</div>
                <div className="text-xs text-text-secondary">See all tips & next steps</div>
              </div>
            </div>
            <button className="px-4 py-2 bg-scale text-white rounded-lg text-[12.5px] font-medium">
              Improve →
            </button>
          </div>
        </div>

        {/* KPI Stack */}
        <div className="flex flex-col gap-3">
          {/* Potential Revenue */}
          <div className="card px-5 py-[18px] flex items-center gap-[14px]">
            <div className="w-1 h-10 rounded bg-scale shrink-0" />
            <div className="flex-1">
              <div className="text-[11.5px] text-text-muted uppercase tracking-[0.07em] mb-1">Potential Revenue</div>
              <div className="font-display text-[22px] font-bold leading-tight">
                ${revenueIncrease.toFixed(2)}
              </div>
              {opportunityCount > 0 && (
                <div className="text-xs font-medium text-scale mt-[3px]">{opportunityCount} scaling {opportunityCount === 1 ? 'opportunity' : 'opportunities'}</div>
              )}
            </div>
          </div>

          {/* At Risk Budget */}
          <div className="card px-5 py-[18px] flex items-center gap-[14px]">
            <div className="w-1 h-10 rounded bg-warning shrink-0" />
            <div className="flex-1">
              <div className="text-[11.5px] text-text-muted uppercase tracking-[0.07em] mb-1">At Risk Budget</div>
              <div className="font-display text-[22px] font-bold leading-tight">
                ${wasteAmount.toFixed(0)}
              </div>
              {criticalCount > 0 ? (
                <div className="text-[11.5px] text-critical mt-[2px]">{criticalCount} critical {criticalCount === 1 ? 'issue' : 'issues'} found</div>
              ) : (
                <div className="text-[11.5px] text-text-muted mt-[2px]">No critical issues</div>
              )}
            </div>
          </div>

          {/* Potential Savings */}
          <div className="card px-5 py-[18px] flex items-center gap-[14px]">
            <div className="w-1 h-10 rounded bg-[#7B4FCF] shrink-0" />
            <div className="flex-1">
              <div className="text-[11.5px] text-text-muted uppercase tracking-[0.07em] mb-1">Potential Savings</div>
              <div className="font-display text-[22px] font-bold leading-tight">
                ${potentialSavings.toFixed(2)}
              </div>
              {recommendations.length > 0 && (
                <div className="text-xs font-medium text-scale mt-[3px]">{recommendations.length} recommendation{recommendations.length === 1 ? '' : 's'}</div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ── Campaign Stats ───────────────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
        <div className="card px-5 py-[18px]">
          <div className="text-[11.5px] text-text-muted uppercase tracking-[0.07em] mb-[6px]">Total Ad Sets</div>
          <div className="font-display text-[22px] font-bold">{totalAdSets}</div>
          <div className="text-xs text-accent font-medium mt-1 cursor-pointer">See All →</div>
        </div>
        <div className="card px-5 py-[18px]">
          <div className="text-[11.5px] text-text-muted uppercase tracking-[0.07em] mb-[6px]">Active</div>
          <div className="font-display text-[22px] font-bold">{activeCampaigns}</div>
          <div className="text-xs text-accent font-medium mt-1 cursor-pointer">See All →</div>
        </div>
        <div className="card px-5 py-[18px]">
          <div className="text-[11.5px] text-text-muted uppercase tracking-[0.07em] mb-[6px]">Total Spend</div>
          <div className="font-display text-[22px] font-bold">${totalSpend.toFixed(2)}</div>
        </div>
        <div className="card px-5 py-[18px]">
          <div className="text-[11.5px] text-text-muted uppercase tracking-[0.07em] mb-[6px]">Daily Budget</div>
          <div className="font-display text-[22px] font-bold">
            ${totalDailyBudget.toLocaleString()}
          </div>
          <div className="text-xs text-accent font-medium mt-1 cursor-pointer">Change →</div>
        </div>
      </div>

      {/* ── Actions & Notifications ─────────────────────────── */}
      {displayNotifications.length > 0 && (
        <div className="mt-6">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-display text-base font-bold">Actions & Notifications</h2>
            <span className="text-[13px] text-accent cursor-pointer">View all</span>
          </div>

          <div className="flex flex-col gap-2">
            {displayNotifications.map((notif) => (
              <div key={notif.id} className="card px-5 py-4 flex items-center gap-4 hover:border-[#C5C4C0] transition-colors">
                <span className={`text-[10px] font-bold px-2 py-[3px] rounded uppercase tracking-[0.06em] whitespace-nowrap shrink-0 ${badgeStyles[notif.type] || badgeStyles.info}`}>
                  {badgeLabel[notif.type] || 'Info'}
                </span>

                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium mb-[3px]">{notif.title}</div>
                  <div className="text-[13px] text-text-secondary" dangerouslySetInnerHTML={{ __html: notif.message }} />
                  {notif.detail && (
                    <div className="text-[11px] text-text-muted mt-[3px]">{notif.detail}</div>
                  )}
                </div>

                <div className="flex gap-2 shrink-0">
                  {notif.actions.map((action, i) => (
                    <button
                      key={i}
                      onClick={() => {
                        if (action.type === 'view') return;
                        if (notif.entityId) {
                          handleExecuteAction(
                            action.type,
                            notif.entityId,
                            notif.entityName || 'entity',
                            action.style as any
                          );
                        }
                      }}
                      className={`px-[14px] py-[7px] rounded-[7px] text-[12.5px] font-medium whitespace-nowrap hover:opacity-[0.85] transition-opacity ${actionBtnStyles[action.style] || actionBtnStyles.outline}`}
                    >
                      {action.label}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Confirm Dialog */}
      <ConfirmDialog
        open={confirmOpen}
        title={confirmAction?.title || ''}
        message={confirmAction?.message || ''}
        detail={confirmAction?.detail}
        confirmLabel="Confirm"
        confirmVariant={confirmAction?.variant || 'accent'}
        loading={confirmLoading}
        onConfirm={handleConfirm}
        onCancel={() => { setConfirmOpen(false); setConfirmAction(null); }}
      />
    </div>
  );
};

export default ActionCenter;
