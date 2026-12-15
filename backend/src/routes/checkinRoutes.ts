import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { AuthenticatedRequest, authMiddleware } from '../middleware/auth.js';
import { store } from '../services/store.js';
import {
  generateBiDailyProgressReport,
  generateDailyCheckinQuestions,
} from '../services/geminiService.js';
import { Child, DailyCheckinAnswerChoice, DailyCheckinSet } from '../types/index.js';

const router = Router();

function calculateAgeMonths(dobString: string): number {
  const dob = new Date(dobString);
  const now = new Date();
  let months = (now.getFullYear() - dob.getFullYear()) * 12 + (now.getMonth() - dob.getMonth());
  if (now.getDate() < dob.getDate()) {
    months -= 1;
  }
  return Math.max(0, months);
}

function formatAgeDisplay(months: number): string {
  const years = Math.floor(months / 12);
  const rem = months % 12;
  return years > 0 ? `${years}y ${rem}m` : `${months} months`;
}

function computeAdherenceScore(answers: { answer: DailyCheckinAnswerChoice }[]): number {
  if (answers.length === 0) return 0;
  let total = 0;
  const max = answers.length * 10;
  for (const item of answers) {
    if (item.answer === 'yes') total += 10;
    else if (item.answer === 'sometimes') total += 5;
  }
  return Math.round((total / max) * 100);
}

async function ensureDailyCheckinSetForChild(child: Child, targetDate: string): Promise<DailyCheckinSet> {
  const existing = await store.getDailyCheckinSetByDate(child.id, targetDate);
  if (existing) return existing;

  const ageMonths = calculateAgeMonths(child.dob);
  const ageDisplay = formatAgeDisplay(ageMonths);

  // Gather latest screening focus domains (non-Age Appropriate)
  const screenings = await store.getScreeningsForChild(child.id);
  const latestScreening = screenings[0];
  const focusDomains: string[] = [];

  if (latestScreening?.domain_scores) {
    for (const [domain, score] of Object.entries(latestScreening.domain_scores)) {
      if (score.status !== 'Age Appropriate') {
        focusDomains.push(domain);
      }
    }
  }
  if (focusDomains.length === 0) {
    focusDomains.push('Communication', 'Social/Emotional');
  }

  // Gather latest doctor recommendation if available
  const doctorNotes = await store.getDoctorNotesForChild(child.id);
  const latestDoctorRec = doctorNotes[0]?.recommendations || doctorNotes[0]?.note;

  // Gather previous day's observation for continuity
  const history = await store.getDailyCheckinSetsForChild(child.id);
  const prevObservation = history.find((h) => h.response?.parent_observations)?.response?.parent_observations;

  const generated = await generateDailyCheckinQuestions({
    childAgeMonths: ageMonths,
    childAgeDisplay: ageDisplay,
    focusDomains,
    doctorRecommendation: latestDoctorRec,
    previousDaySummary: prevObservation,
  });

  return store.createDailyCheckinSet({
    child_id: child.id,
    target_date: targetDate,
    focus_domain: generated.focus_domain,
    questions: generated.questions,
    status: 'pending',
    generated_by: generated.generated_by,
  });
}

// POST /api/checkins/cron/run - Automated 24h question generation & 2-day report batch job
// Protected via CRON_SECRET header (for Vercel Cron / external scheduler)
router.post('/cron/run', async (req: Request, res: Response) => {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = req.headers.authorization;
  if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
    res.status(401).json({ error: 'Unauthorized cron trigger.' });
    return;
  }

  try {
    const today = new Date().toISOString().split('T')[0];
    const children = await store.getAllChildren();
    let generatedSets = 0;
    let generatedReports = 0;

    for (const child of children) {
      const existing = await store.getDailyCheckinSetByDate(child.id, today);
      if (!existing) {
        await ensureDailyCheckinSetForChild(child, today);
        generatedSets += 1;
      }

      // Generate 2-day report if >= 2 completed check-ins exist and no report covers them yet
      const allSets = await store.getDailyCheckinSetsForChild(child.id);
      const completed = allSets.filter((s) => s.status === 'completed' && s.response);
      if (completed.length >= 2) {
        const latestTwo = completed.slice(0, 2);
        const sessionHash = latestTwo.map((s) => s.id).sort().join(':');
        const cached = await store.getBiDailyReportByHash(child.id, sessionHash);
        if (!cached) {
          const ageMonths = calculateAgeMonths(child.dob);
          const avg = Math.round(
            latestTwo.reduce((acc, s) => acc + (s.response?.adherence_score || 0), 0) / latestTwo.length
          );
          const doctorNotes = await store.getDoctorNotesForChild(child.id);
          const generated = await generateBiDailyProgressReport({
            childAgeDisplay: formatAgeDisplay(ageMonths),
            periodStart: latestTwo[latestTwo.length - 1].target_date,
            periodEnd: latestTwo[0].target_date,
            checkins: latestTwo.map((s) => ({
              date: s.target_date,
              focus_domain: s.focus_domain,
              adherence_score: s.response?.adherence_score || 0,
              observations: s.response?.parent_observations,
            })),
            adherenceAverage: avg,
            doctorRecommendation: doctorNotes[0]?.recommendations,
          });
          await store.saveBiDailyReport({
            child_id: child.id,
            period_start: latestTwo[latestTwo.length - 1].target_date,
            period_end: latestTwo[0].target_date,
            checkin_set_ids: latestTwo.map((s) => s.id),
            session_hash: sessionHash,
            adherence_average: avg,
            report_en: generated.report_en,
            report_kn: generated.report_kn,
            highlights: generated.highlights,
            disclaimer: generated.disclaimer,
          });
          generatedReports += 1;
        }
      }
    }

    res.json({
      success: true,
      date: today,
      children_processed: children.length,
      generated_checkin_sets: generatedSets,
      generated_bi_daily_reports: generatedReports,
    });
  } catch {
    res.status(500).json({ error: 'Cron batch execution failed.' });
  }
});

// All child-specific routes require authentication
router.use(authMiddleware);

// GET /api/checkins/:childId - Get today's auto-generated check-in set + history
router.get('/:childId', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.user!;
    const childId = req.params.childId;

    const access = await store.canAccessChild(user, childId);
    if (!access.allowed) {
      res.status(403).json({
        error:
          access.isDoctor && !access.consentGranted
            ? 'Access restricted: Parent has revoked doctor consent.'
            : 'Access denied.',
      });
      return;
    }

    const child = await store.getChildById(childId);
    if (!child) {
      res.status(404).json({ error: 'Child not found.' });
      return;
    }

    const today = new Date().toISOString().split('T')[0];
    // Automatically generate today's 24-hour check-in set if not yet created
    const todaySet = await ensureDailyCheckinSetForChild(child, today);
    const allSets = await store.getDailyCheckinSetsForChild(childId);

    const tomorrow = new Date(Date.now() + 86400000);
    tomorrow.setUTCHours(0, 0, 0, 0);

    res.json({
      today_set: todaySet,
      history: allSets,
      next_generation_at: tomorrow.toISOString(),
      disclaimer: 'Daily check-ins support home care observation and are not a medical diagnosis.',
    });
  } catch {
    res.status(500).json({ error: 'Failed to load daily check-in questions.' });
  }
});

const submitCheckinSchema = z.object({
  checkin_set_id: z.string().min(1),
  answers: z
    .array(
      z.object({
        question_id: z.string().min(1),
        answer: z.enum(['yes', 'sometimes', 'not_today']),
      })
    )
    .min(1),
  parent_observations: z.string().max(500).optional(),
});

// POST /api/checkins/:childId/submit - Submit daily check-in responses (Parent/Admin only)
router.post('/:childId/submit', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.user!;
    const childId = req.params.childId;

    if (user.role === 'doctor') {
      res.status(403).json({ error: 'Doctor view is read-only for parent daily check-ins.' });
      return;
    }

    const access = await store.canAccessChild(user, childId);
    if (!access.allowed) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }

    const parsed = submitCheckinSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid check-in submission.' });
      return;
    }

    const set = await store.getDailyCheckinSetById(parsed.data.checkin_set_id);
    if (!set || set.child_id !== childId) {
      res.status(404).json({ error: 'Daily check-in set not found.' });
      return;
    }

    if (set.status === 'completed') {
      res.status(400).json({ error: 'Today’s daily check-in has already been completed.' });
      return;
    }

    const adherenceScore = computeAdherenceScore(parsed.data.answers);

    const saved = await store.submitDailyCheckinResponse({
      checkin_set_id: set.id,
      child_id: childId,
      answers: parsed.data.answers,
      adherence_score: adherenceScore,
      parent_observations: (parsed.data.parent_observations || '').trim(),
    });

    res.status(201).json({
      response: saved,
      adherence_score: adherenceScore,
      message: 'Daily check-in recorded successfully.',
    });
  } catch {
    res.status(500).json({ error: 'Failed to submit daily check-in.' });
  }
});

// GET /api/checkins/:childId/bi-daily-report - Get or generate 2-day (48-hour) progress report
router.get('/:childId/bi-daily-report', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.user!;
    const childId = req.params.childId;

    const access = await store.canAccessChild(user, childId);
    if (!access.allowed) {
      res.status(403).json({
        error:
          access.isDoctor && !access.consentGranted
            ? 'Access restricted: Parent has revoked doctor consent.'
            : 'Access denied.',
      });
      return;
    }

    const child = await store.getChildById(childId);
    if (!child) {
      res.status(404).json({ error: 'Child not found.' });
      return;
    }

    const allSets = await store.getDailyCheckinSetsForChild(childId);
    const completedSets = allSets.filter((s) => s.status === 'completed' && s.response);

    if (completedSets.length < 2) {
      res.json({
        ready: false,
        completed_count: completedSets.length,
        required_count: 2,
        message: 'Complete at least 2 daily check-ins (48 hours) to generate a 2-day progress report.',
        past_reports: await store.getBiDailyReportsForChild(childId),
      });
      return;
    }

    // Use the latest 2 completed daily check-ins for the 2-day report
    const latestTwo = completedSets.slice(0, 2);
    const sessionHash = latestTwo.map((s) => s.id).sort().join(':');

    const cached = await store.getBiDailyReportByHash(childId, sessionHash);
    if (cached) {
      res.json({
        ready: true,
        report: { ...cached, cached: true },
        past_reports: await store.getBiDailyReportsForChild(childId),
      });
      return;
    }

    const ageMonths = calculateAgeMonths(child.dob);
    const avg = Math.round(
      latestTwo.reduce((acc, s) => acc + (s.response?.adherence_score || 0), 0) / latestTwo.length
    );
    const doctorNotes = await store.getDoctorNotesForChild(childId);

    const periodStart = latestTwo[latestTwo.length - 1].target_date;
    const periodEnd = latestTwo[0].target_date;

    const generated = await generateBiDailyProgressReport({
      childAgeDisplay: formatAgeDisplay(ageMonths),
      periodStart,
      periodEnd,
      checkins: latestTwo.map((s) => ({
        date: s.target_date,
        focus_domain: s.focus_domain,
        adherence_score: s.response?.adherence_score || 0,
        observations: s.response?.parent_observations,
      })),
      adherenceAverage: avg,
      doctorRecommendation: doctorNotes[0]?.recommendations,
    });

    const saved = await store.saveBiDailyReport({
      child_id: childId,
      period_start: periodStart,
      period_end: periodEnd,
      checkin_set_ids: latestTwo.map((s) => s.id),
      session_hash: sessionHash,
      adherence_average: avg,
      report_en: generated.report_en,
      report_kn: generated.report_kn,
      highlights: generated.highlights,
      disclaimer: generated.disclaimer,
    });

    res.json({
      ready: true,
      report: { ...saved, cached: false },
      past_reports: await store.getBiDailyReportsForChild(childId),
    });
  } catch {
    res.status(500).json({ error: 'Failed to generate 2-day progress report.' });
  }
});

export default router;
