/**
 * Clone Winner API Route
 *
 * Orchestrates the two-step AI pipeline:
 * 1. Gemini video analysis (via agent)
 * 2. Claude concept generation (direct)
 *
 * Caches both steps to avoid redundant API calls.
 */

import { Router, Response } from 'express';
import { authenticate, requireRoles, AuthRequest } from '../middleware/auth';
import { Agent, CreativeAnalysis, ConceptCache } from '../models';
import { config } from '../config';
import axios from 'axios';
import { generateConcepts, PerformanceData } from '../utils/cloneWinner';

const router = Router();

/**
 * POST /api/clone-winner
 *
 * Request body:
 *   agent_id: string (required)
 *   ad_id: string (required) — the Meta ad ID
 *   creative_id: string (required) — the Meta creative ID
 *   performance: { roas, hook_rate, hold_rate, top_audience }
 *   date_range: string (optional, default 'last_30d')
 *
 * Response:
 *   { success, data: { gemini_analysis, concepts, winning_dna, from_cache } }
 */
router.post('/', authenticate, requireRoles('USER', 'ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const { agent_id, ad_id, creative_id, performance, date_range } = req.body;

    if (!agent_id || !ad_id || !creative_id) {
      return res.status(400).json({ detail: 'agent_id, ad_id, and creative_id are required' });
    }

    const dateRange = date_range || 'last_30d';
    const perfData: PerformanceData = {
      roas: performance?.roas || 0,
      hook_rate: performance?.hook_rate || 0,
      hold_rate: performance?.hold_rate || 0,
      top_audience: performance?.top_audience || 'Not available',
    };

    // Verify agent access
    const agent = await Agent.findOne({ id: agent_id });
    if (!agent) {
      return res.status(404).json({ detail: 'Agent not found' });
    }

    // Step 0: Check concept cache
    const cachedConcepts = await ConceptCache.findOne({ ad_id, date_range: dateRange });
    if (cachedConcepts && cachedConcepts.expires_at > new Date()) {
      // Check if we also have the Gemini analysis
      const storedAnalysis = await CreativeAnalysis.findOne({ ad_id });
      return res.json({
        success: true,
        data: {
          gemini_analysis: storedAnalysis?.gemini_analysis || null,
          concepts: cachedConcepts.concepts_json,
          winning_dna: (cachedConcepts.concepts_json as any)?.winning_dna || '',
          from_cache: true,
        },
      });
    }

    // Step 1: Get or run Gemini analysis
    let geminiAnalysis: Record<string, any> | null = null;
    const storedAnalysis = await CreativeAnalysis.findOne({ ad_id });

    if (storedAnalysis) {
      // Analysis exists — reuse it
      geminiAnalysis = storedAnalysis.gemini_analysis;
    } else {
      // Run Gemini analysis via agent
      if (agent.status !== 'ONLINE') {
        return res.status(503).json({ detail: 'Agent is offline. Clone Winner requires the agent to be running.' });
      }

      try {
        const agentUrl = `${config.agent.baseUrl}/meta/creatives/clone-analyze`;
        const agentResponse = await axios.post(
          agentUrl,
          { creative_id },
          { timeout: 180000 } // 3 min timeout for video processing
        );

        if (agentResponse.data?.status !== 'success' || !agentResponse.data?.analysis) {
          return res.status(502).json({
            detail: agentResponse.data?.message || 'Gemini analysis failed',
          });
        }

        geminiAnalysis = agentResponse.data.analysis;

        // Store permanently — never re-run for same ad
        await CreativeAnalysis.findOneAndUpdate(
          { ad_id },
          {
            ad_id,
            video_id: agentResponse.data.video_id || '',
            creative_name: agentResponse.data.creative_name || '',
            gemini_analysis: geminiAnalysis,
            created_at: new Date(),
          },
          { upsert: true, new: true }
        );
      } catch (error: any) {
        if (error.code === 'ECONNABORTED') {
          return res.status(504).json({ detail: 'Video analysis timed out. The video may be too long.' });
        }
        if (error.code === 'ECONNREFUSED') {
          return res.status(503).json({ detail: 'Cannot connect to agent.' });
        }
        return res.status(502).json({ detail: `Gemini analysis failed: ${error.message}` });
      }
    }

    if (!geminiAnalysis) {
      return res.status(500).json({ detail: 'No Gemini analysis available' });
    }

    // Step 2: Generate concepts with Claude
    try {
      const concepts = await generateConcepts(geminiAnalysis, perfData);

      // Cache concepts for 30 days
      await ConceptCache.findOneAndUpdate(
        { ad_id, date_range: dateRange },
        {
          ad_id,
          date_range: dateRange,
          concepts_json: concepts,
          created_at: new Date(),
          expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        },
        { upsert: true, new: true }
      );

      return res.json({
        success: true,
        data: {
          gemini_analysis: geminiAnalysis,
          concepts,
          winning_dna: concepts.winning_dna,
          from_cache: false,
        },
      });
    } catch (error: any) {
      // Still return Gemini analysis even if Claude fails
      return res.status(500).json({
        detail: `Concept generation failed: ${error.message}`,
        gemini_analysis: geminiAnalysis,
      });
    }

  } catch (error: any) {
    console.error('Clone Winner error:', error);
    return res.status(500).json({ detail: error.message || 'Clone Winner failed' });
  }
});

export default router;
