import React, { useState, useEffect } from 'react';
import { apiService } from '../services/api';
import { Agent, MetaCampaign } from '../types';

/* ─── Circular Gauge ─────────────────────────────────────────────────────── */

const CircularGauge: React.FC<{ score: number; label: string }> = ({ score, label }) => {
  const radius = 70;
  const stroke = 10;
  const center = 80;
  const circumference = 2 * Math.PI * radius;
  const progress = (score / 100) * circumference;
  const color = score >= 80 ? '#399BDB' : score >= 60 ? '#F59E0B' : '#EF4444';

  return (
    <div className="relative flex items-center justify-center" style={{ width: center * 2, height: center * 2 }}>
      <svg width={center * 2} height={center * 2} className="absolute -rotate-90">
        <circle
          cx={center} cy={center} r={radius}
          fill="none" stroke="#E5E7EB" strokeWidth={stroke}
        />
        <circle
          cx={center} cy={center} r={radius}
          fill="none" stroke={color} strokeWidth={stroke}
          strokeDasharray={circumference}
          strokeDashoffset={circumference - progress}
          strokeLinecap="round"
          className="transition-all duration-1000 ease-out"
        />
      </svg>
      <div className="flex flex-col items-center justify-center">
        <span className="text-4xl font-bold text-[#202224]">{score}</span>
        <span className="text-sm text-[#399BDB] font-medium">{label}</span>
      </div>
    </div>
  );
};

/* ─── Issue Card ─────────────────────────────────────────────────────────── */

interface IssueCardProps {
  title: string;
  amount: string;
  subtitle: string;
  variant: 'green' | 'amber' | 'purple';
  icon: React.ReactNode;
}

const IssueCard: React.FC<IssueCardProps> = ({ title, amount, subtitle, variant, icon }) => {
  const amountColor = variant === 'green' ? 'text-green-600' : variant === 'purple' ? 'text-purple-600' : 'text-amber-600';
  const subtitleColor = variant === 'green' ? 'text-green-600' : variant === 'purple' ? 'text-purple-600' : 'text-[#606060]';
  const iconBg = variant === 'green' ? 'bg-green-500/20' : variant === 'purple' ? 'bg-purple-500/20' : 'bg-amber-500/20';

  return (
    <div className="bg-white rounded-[16px] border border-gray-200 p-[24px] flex items-start gap-4">
      <div className={`w-10 h-10 rounded-full ${iconBg} flex items-center justify-center shrink-0`}>
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-xs text-[#606060] mb-1">{title}</p>
        <p className={`text-2xl font-bold ${amountColor}`}>{amount}</p>
        <p className={`text-xs mt-1 ${subtitleColor}`}>{subtitle}</p>
      </div>
    </div>
  );
};

/* ─── Action Center Page ─────────────────────────────────────────────────── */

const ActionCenter: React.FC = () => {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [selectedAgent, setSelectedAgent] = useState<Agent | null>(null);
  const [campaigns, setCampaigns] = useState<MetaCampaign[]>([]);
  const [optimization, setOptimization] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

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

  // Fetch campaigns + optimization when agent changes
  useEffect(() => {
    if (!selectedAgent) return;
    const fetchData = async () => {
      setLoading(true);
      try {
        const [campaignsRes] = await Promise.all([
          apiService.getMetaCampaigns(selectedAgent.id),
        ]);
        const campaignList = Array.isArray(campaignsRes.data) ? campaignsRes.data : campaignsRes.data?.campaigns || [];
        setCampaigns(campaignList);

        // Try to get optimization for first campaign
        if (campaignList.length > 0) {
          try {
            const optRes = await apiService.runOptimizationAnalysis(
              selectedAgent.id,
              campaignList[0].id,
              ['all'],
              false
            );
            setOptimization(optRes.data);
          } catch {
            // Optimization data may not be available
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

  // Derive stats from optimization data or campaigns
  const totalAds = campaigns.reduce((sum, c) => {
    const adSets = c.ad_sets || [];
    return sum + adSets.reduce((s, as_) => s + (as_.ads?.length || 0), 0);
  }, 0) || campaigns.length;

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

  // Extract optimization recommendations
  const recommendations = optimization?.recommendations || optimization?.results?.recommendations || [];
  const healthScore = optimization?.health_score || optimization?.results?.health_score || 86;

  const wasteAmount = recommendations
    .filter((r: any) => r.type === 'budget_waste' || r.category === 'bleeding_budget')
    .reduce((sum: number, r: any) => sum + (r.estimated_savings || 0), 0);

  const revenueIncrease = recommendations
    .filter((r: any) => r.type === 'scaling_opportunity' || r.category === 'scaling')
    .reduce((sum: number, r: any) => sum + (r.estimated_revenue_increase || 0), 0);

  const sentimentRisk = recommendations
    .filter((r: any) => r.type === 'sentiment' || r.category === 'sentiment')
    .reduce((sum: number, r: any) => sum + (r.estimated_savings || 0), 0);

  const topRec = recommendations[0];

  const healthLabel = healthScore >= 80 ? 'Very Good' : healthScore >= 60 ? 'Good' : healthScore >= 40 ? 'Fair' : 'Poor';

  if (loading) {
    return (
      <div className="flex justify-center items-center min-h-[400px]">
        <div className="w-8 h-8 rounded-full border-2 border-brand border-t-transparent animate-spin" />
      </div>
    );
  }

  if (error && agents.length === 0) {
    return (
      <div className="p-4 bg-red-50 border border-red-200 text-red-700 rounded-xl text-sm">
        {error}
      </div>
    );
  }

  return (
    <div>
      {/* Page header */}
      <div className="flex items-center justify-between mb-[24px] lg:mb-[32px]">
        <h1 className="text-2xl font-bold text-[#202224]">Action Center</h1>
      </div>

      {/* ── 3-column layout ─────────────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-[16px] md:gap-[20px] lg:gap-[24px] mb-[24px] lg:mb-[32px]">

        {/* Left — Action Hub */}
        <div className="bg-white rounded-[16px] border border-gray-200 p-[24px] flex flex-col">
          <h2 className="text-base font-semibold text-[#202224] mb-1">Action Hub</h2>
          <p className="text-xs text-[#606060] mb-4 flex items-center gap-1.5">
            <svg className="w-3.5 h-3.5 text-amber-500" fill="currentColor" viewBox="0 0 20 20">
              <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
            </svg>
            {topRec?.title || 'Inefficient Spend Detected'}
          </p>

          {/* Amounts */}
          <div className="grid grid-cols-2 gap-3 mb-4">
            <div className="bg-[#f5f6fa] rounded-xl p-3">
              <p className="text-[11px] text-[#606060] mb-1">Lost 7 DAYS</p>
              <p className="text-2xl font-bold text-red-500">
                ${wasteAmount > 0 ? wasteAmount.toFixed(0) : '485'}
              </p>
            </div>
            <div className="bg-[#f5f6fa] rounded-xl p-3">
              <p className="text-[11px] text-[#606060] mb-1">Potential Savings</p>
              <p className="text-2xl font-bold text-green-500">
                ${wasteAmount > 0 ? Math.round(wasteAmount * 0.25) : '121'}
              </p>
            </div>
          </div>

          {/* Bullet points */}
          <ul className="space-y-2 mb-5 text-sm text-[#606060]">
            {topRec?.details?.length > 0 ? (
              topRec.details.slice(0, 3).map((d: string, i: number) => (
                <li key={i} className="flex items-start gap-2 bg-[#f5f6fa] rounded-lg px-3 py-2">
                  <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-brand shrink-0" />
                  {d}
                </li>
              ))
            ) : (
              <>
                <li className="flex items-start gap-2 bg-[#f5f6fa] rounded-lg px-3 py-2">
                  <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-brand shrink-0" />
                  4 low CTR creatives
                </li>
                <li className="flex items-start gap-2 bg-[#f5f6fa] rounded-lg px-3 py-2">
                  <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-brand shrink-0" />
                  2 ad sets with bad CPA
                </li>
                <li className="flex items-start gap-2 bg-[#f5f6fa] rounded-lg px-3 py-2">
                  <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-brand shrink-0" />
                  Wrong geo targeting
                </li>
              </>
            )}
          </ul>

          {/* Action buttons */}
          <div className="mt-auto space-y-2">
            <div className="grid grid-cols-3 gap-2">
              <button className="px-3 py-2 bg-[#f5f6fa] rounded-lg text-xs font-medium text-[#202224] hover:bg-gray-200 transition-colors">
                Review Manually
              </button>
              <button className="px-3 py-2 bg-[#f5f6fa] rounded-lg text-xs font-medium text-[#202224] hover:bg-gray-200 transition-colors">
                Pause Losing Ads
              </button>
              <button className="px-3 py-2 bg-[#f5f6fa] rounded-lg text-xs font-medium text-[#202224] hover:bg-gray-200 transition-colors">
                Reduce Budget
              </button>
            </div>
            <button className="w-full px-4 py-2.5 bg-gradient-to-r from-[#2299e8] to-[#8a2de7] text-white rounded-lg text-sm font-medium hover:opacity-90 transition-opacity">
              Auto fix all
            </button>
          </div>
        </div>

        {/* Center — Overall Performance */}
        <div className="bg-white rounded-[16px] border border-gray-200 p-[24px] flex flex-col items-center">
          <div className="w-full flex items-start justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold text-[#202224] mb-1">Overall Performance</h2>
              <p className="text-xs text-[#606060]">Health Score: {healthScore} Points</p>
            </div>
            <span className="text-xs font-medium text-green-600 bg-green-50 px-2 py-0.5 rounded-full">
              +12.8 %
            </span>
          </div>

          <div className="flex-1 flex items-center justify-center py-2">
            <CircularGauge score={healthScore} label={healthLabel} />
          </div>

          <div className="w-full pt-4 border-t border-gray-100">
            <div className="flex items-center justify-between mb-3">
              <p className="text-sm text-[#606060]">Need help improving your score?</p>
              <svg className="w-5 h-5 text-[#606060]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
            </div>
            <button className="w-full px-4 py-2.5 bg-brand text-white rounded-lg text-sm font-medium hover:bg-brand-dark transition-colors">
              Improve
            </button>
          </div>
        </div>

        {/* Right — Issue Cards */}
        <div className="space-y-4">
          <IssueCard
            title="Potential Revenue Increase"
            amount={`$${revenueIncrease > 0 ? revenueIncrease.toFixed(2) : '524.00'}`}
            subtitle={revenueIncrease > 0 ? `+${((revenueIncrease / (totalSpend || 1)) * 100).toFixed(0)}% from last month` : '+125% from last month'}
            variant="green"
            icon={
              <svg className="w-5 h-5 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 10l7-7m0 0l7 7m-7-7v18" />
              </svg>
            }
          />
          <IssueCard
            title="At Risk Budget"
            amount={`$${wasteAmount > 0 ? wasteAmount.toFixed(0) : '162'}`}
            subtitle="Ads are close to overspending limit"
            variant="amber"
            icon={
              <svg className="w-5 h-5 text-amber-600" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
              </svg>
            }
          />
          <IssueCard
            title="Potential Monthly Savings"
            amount={`$${sentimentRisk > 0 ? sentimentRisk.toFixed(2) : '224.32'}`}
            subtitle="+48% from last month"
            variant="purple"
            icon={
              <svg className="w-5 h-5 text-purple-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
            }
          />
        </div>
      </div>

      {/* ── Campaign Statistics bar ─────────────────────────────────── */}
      <div className="bg-white rounded-[16px] border border-gray-200 p-[24px]">
        <h2 className="text-base font-semibold text-[#202224] mb-4">Campaign Statistics</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-[#f5f6fa] rounded-xl p-4">
            <p className="text-xs text-[#606060] mb-1">Total Ad Sets</p>
            <div className="flex items-end justify-between">
              <p className="text-xl font-bold text-[#202224]">{totalAds || campaigns.length || 18}</p>
              <button className="text-xs text-brand font-medium hover:underline">See All</button>
            </div>
          </div>
          <div className="bg-[#f5f6fa] rounded-xl p-4">
            <p className="text-xs text-[#606060] mb-1">Active</p>
            <div className="flex items-end justify-between">
              <p className="text-xl font-bold text-[#202224]">{activeCampaigns || campaigns.length || 18}</p>
              <button className="text-xs text-brand font-medium hover:underline">See All</button>
            </div>
          </div>
          <div className="bg-[#f5f6fa] rounded-xl p-4">
            <p className="text-xs text-[#606060] mb-1">Total Spend</p>
            <p className="text-xl font-bold text-[#202224]">${totalSpend.toFixed(2)}</p>
          </div>
          <div className="bg-[#f5f6fa] rounded-xl p-4">
            <p className="text-xs text-[#606060] mb-1">Daily Budget</p>
            <div className="flex items-end justify-between">
              <p className="text-xl font-bold text-[#202224]">
                ${totalDailyBudget > 0 ? totalDailyBudget.toLocaleString() : '145,000'}
              </p>
              <button className="text-xs text-brand font-medium hover:underline">Change</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ActionCenter;
