import { GoogleGenerativeAI } from '@google/generative-ai';
import { config } from '../utils/config.js';
import {
  AIExplanation,
  DailyCheckinQuestion,
  DomainScore,
  RiskLevel,
} from '../types/index.js';

export interface ExplainScreeningInput {
  screeningId: string;
  childAge: string;
  domainResults: Record<string, DomainScore>;
  screeningCategory: RiskLevel;
  observations?: string;
}

export interface ProgressSessionData {
  id: string;
  date: string;
  age_display: string;
  overall_score: number;
  risk_level: RiskLevel;
  domain_scores: Record<string, DomainScore>;
}

export interface ProgressSummaryInput {
  childId: string;
  childAge: string;
  sessions: ProgressSessionData[];
  trends: {
    domain: string;
    previous_percentage: number;
    latest_percentage: number;
    previous_status: string;
    latest_status: string;
    trend: 'improved' | 'unchanged' | 'needs_attention';
    label: string;
    delta_percentage: number;
  }[];
}

export interface GeneratedProgressSummaryResult {
  summary_en: string;
  summary_kn: string;
  key_changes: string[];
  disclaimer: string;
}

const SYSTEM_PROMPT = `You are an educational developmental screening explanation assistant for PediPulse.
You are NOT a doctor.
Do not diagnose medical or developmental conditions.
Never state the child "has autism", "has ADHD", "has a developmental disorder", or any clinical syndrome.
Do not infer a specific diagnosis or disorder from screening answers.
Explain screening results in simple, empathetic, non-alarming language for parents.
Encourage consultation with qualified healthcare professionals (such as a pediatrician or child development specialist) when appropriate.
Do not provide emergency medical advice.
Always clearly state that screening is not diagnosis.

You must respond ONLY with valid JSON with this exact structure:
{
  "summary": "A warm, plain-language summary of what the screening suggests without any diagnostic claims.",
  "areas_of_attention": ["Area 1 description", "Area 2 description"],
  "recommended_next_steps": ["Actionable step 1", "Actionable step 2"],
  "questions_for_doctor": ["Question 1 parent can ask", "Question 2 parent can ask"],
  "disclaimer": "This AI-assisted explanation is for educational purposes only and does not constitute a medical diagnosis or clinical advice. Please consult a qualified healthcare professional for formal evaluation."
}`;

export async function generateAIExplanation(
  input: ExplainScreeningInput
): Promise<Omit<AIExplanation, 'id' | 'created_at'>> {
  // If Gemini API Key is available, attempt LLM call
  if (config.hasGemini) {
    try {
      const genAI = new GoogleGenerativeAI(config.geminiApiKey);
      const model = genAI.getGenerativeModel({
        model: 'gemini-1.5-flash',
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.3,
        },
      });

      const promptText = `
Screening Data:
- Child Age: ${input.childAge}
- Overall Result: ${input.screeningCategory}
- Domain Scores:
${Object.entries(input.domainResults)
  .map(
    ([domain, score]) =>
      `  * ${domain}: ${score.status} (${score.percentage}% - ${score.score}/${score.max} pts)`
  )
  .join('\n')}
${input.observations ? `- Parent Observations: ${input.observations}` : ''}

Please generate an empathetic, educational, non-diagnostic explanation in JSON format.
`;

      const result = await model.generateContent([
        { text: SYSTEM_PROMPT },
        { text: promptText },
      ]);

      const responseText = result.response.text();
      const parsed = JSON.parse(responseText);

      return {
        screening_id: input.screeningId,
        summary: parsed.summary || 'The screening provides a helpful snapshot of current developmental milestones.',
        areas_of_attention: Array.isArray(parsed.areas_of_attention) ? parsed.areas_of_attention : [],
        recommended_next_steps: Array.isArray(parsed.recommended_next_steps) ? parsed.recommended_next_steps : [],
        questions_for_doctor: Array.isArray(parsed.questions_for_doctor) ? parsed.questions_for_doctor : [],
        disclaimer:
          'This AI-assisted explanation is for educational purposes only and does not constitute a medical diagnosis or clinical advice. Please consult a qualified healthcare professional for formal evaluation.',
      };
    } catch (err: any) {
      console.warn('Gemini API call failed or quota reached, falling back to deterministic safe explanation:', err.message);
      // Fall through to deterministic fallback
    }
  }

  // Graceful deterministic educational fallback
  return getDeterministicFallbackExplanation(input);
}

export function getDeterministicFallbackExplanation(
  input: ExplainScreeningInput
): Omit<AIExplanation, 'id' | 'created_at'> {
  const attentionAreas: string[] = [];
  const doctorQuestions: string[] = [];
  const nextSteps: string[] = [];

  for (const [domain, score] of Object.entries(input.domainResults)) {
    if (score.status === 'Possible Concern') {
      attentionAreas.push(
        `${domain}: Several milestone responses suggest your child may benefit from further observation and supportive activities in this area.`
      );
      doctorQuestions.push(`What specific play routines or exercises can support my child's ${domain.toLowerCase()} skills at age ${input.childAge}?`);
    } else if (score.status === 'Monitor') {
      attentionAreas.push(
        `${domain}: Some emergent skills were noted that may be emerging at their own steady pace.`
      );
    }
  }

  if (attentionAreas.length === 0) {
    attentionAreas.push('All evaluated developmental areas show steady milestone progress for this age band.');
    doctorQuestions.push('Are there upcoming developmental milestones I should watch for over the next 6 months?');
  }

  if (input.screeningCategory === 'Professional Assessment Recommended') {
    nextSteps.push('Schedule an in-person appointment with a pediatrician or developmental specialist to share these screening findings.');
    nextSteps.push('Keep a written log of daily observations, noticing what tasks your child enjoys and where they ask for support.');
    nextSteps.push('Engage in positive interactive play without feeling rushed or anxious; milestones develop on varied timelines.');
    doctorQuestions.push('Would you recommend a formal developmental assessment or hearing/vision check at this stage?');
  } else if (input.screeningCategory === 'Monitor') {
    nextSteps.push('Practice daily interactive activities such as storytelling, responsive chatter, and outdoor active movement.');
    nextSteps.push('Repeat this developmental pre-screening in approximately 6 to 8 weeks to track progress.');
    nextSteps.push('Discuss milestone observations during your child\'s next routine immunization or wellness visit.');
    doctorQuestions.push('What milestone benchmarks are most helpful to observe over the coming weeks?');
  } else {
    nextSteps.push('Continue rich everyday play, conversation, reading, and physical exploration.');
    nextSteps.push('Complete the next screening checklist when your child transitions into the next age milestone.');
    doctorQuestions.push('What nutritional and play activities best support general wellness and development right now?');
  }

  const summary =
    input.screeningCategory === 'Professional Assessment Recommended'
      ? `Based on responses for ${input.childAge}, there are specific areas where extra guidance from a pediatric healthcare provider can be very beneficial. This screening is an early checkpoint to support your child, not a medical conclusion.`
      : input.screeningCategory === 'Monitor'
      ? `Your child is showing steady development across several areas for ${input.childAge}, with a few skills that are still blossoming. Continued observation and playful interaction are recommended.`
      : `Your child's responses reflect age-appropriate progress across primary developmental domains for ${input.childAge}. Keep nurturing their learning through daily play and bonding.`;

  return {
    screening_id: input.screeningId,
    summary,
    areas_of_attention: attentionAreas,
    recommended_next_steps: nextSteps,
    questions_for_doctor: doctorQuestions,
    disclaimer:
      'This AI-assisted explanation is for educational purposes only and does not constitute a medical diagnosis or clinical advice. Please consult a qualified healthcare professional for formal evaluation.',
  };
}

const PROGRESS_SUMMARY_SYSTEM_PROMPT = `You are an educational developmental progress explanation assistant for PediPulse.
You are NOT a doctor and must NEVER provide a medical diagnosis.
CRITICAL SAFETY CONSTRAINTS:
1. Strict prohibition: NEVER name medical or developmental disorders or conditions (such as "autism", "ASD", "ADHD", "cerebral palsy", "intellectual disability", "developmental disorder", or any clinical syndrome).
2. Forbid diagnostic statements: Do not say the child "has" or "suffers from" any condition.
3. Plain language only: Describe observations objectively in terms of everyday developmental activities (e.g., communication, motor skills, social play, daily self-care).
4. Bilingual Requirement: Provide a concise, plain-language summary of developmental changes in both English (summary_en) and natural Kannada / ಕನ್ನಡ (summary_kn).
5. Mandatory ending: BOTH the English and Kannada summaries MUST end with a clear statement advising the parent to consult a doctor or qualified pediatrician for professional advice.
6. The disclaimer MUST be: "This is a pre-screening summary, not a medical diagnosis."

Respond ONLY with valid JSON in this exact structure:
{
  "summary_en": "Plain English summary describing changes and progress across sessions, ending with a recommendation to consult a doctor.",
  "summary_kn": "ಸರಳ ಕನ್ನಡದಲ್ಲಿ ಹಿಂದಿನ ಮತ್ತು ಇತ್ತೀಚಿನ ಅವಧಿಗಳ ಬದಲಾವಣೆಗಳ ಸಾರಾಂಶ, ಕೊನೆಯಲ್ಲಿ ವೈದ್ಯರನ್ನು ಸಂಪರ್ಕಿಸಲು ಸ್ಪಷ್ಟ ಸಲಹೆ.",
  "key_changes": [
    "Key change 1 in plain English",
    "Key change 2 in plain English"
  ],
  "disclaimer": "This is a pre-screening summary, not a medical diagnosis."
}`;

export async function generateAIProgressSummary(
  input: ProgressSummaryInput
): Promise<GeneratedProgressSummaryResult> {
  const disclaimerText = 'This is a pre-screening summary, not a medical diagnosis.';

  if (config.hasGemini) {
    try {
      const genAI = new GoogleGenerativeAI(config.geminiApiKey);
      const model = genAI.getGenerativeModel({
        model: 'gemini-1.5-flash',
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.3,
        },
      });

      const trendsOverview = input.trends
        .map(
          (t) =>
            `- ${t.domain}: ${t.label} (Previous: ${t.previous_status} [${t.previous_percentage}%] -> Latest: ${t.latest_status} [${t.latest_percentage}%], Change: ${t.delta_percentage >= 0 ? '+' : ''}${t.delta_percentage}%)`
        )
        .join('\n');

      const sessionHistory = input.sessions
        .map(
          (s, idx) =>
            `Session ${idx + 1} (${s.date}, Age: ${s.age_display}): Overall Status: ${s.risk_level}, Total Score: ${s.overall_score}`
        )
        .join('\n');

      const promptText = `
Screening Sessions Count: ${input.sessions.length}
Child Current Age Band: ${input.childAge}

Session Milestones Timeline:
${sessionHistory}

Domain Trend Breakdown (Scoring Rules):
${trendsOverview}

Please generate an empathetic, plain-language comparative progress summary in both English and Kannada according to the safety rules.
`;

      const result = await model.generateContent([
        { text: PROGRESS_SUMMARY_SYSTEM_PROMPT },
        { text: promptText },
      ]);

      const responseText = result.response.text();
      const parsed = JSON.parse(responseText);

      return {
        summary_en: parsed.summary_en || 'Progress observations across screening sessions show developmental changes. Please consult a qualified doctor for personalized guidance.',
        summary_kn: parsed.summary_kn || 'ಪೂರ್ವ-ತಪಾಸಣಾ ಅವಧಿಗಳ ನಡುವಿನ ಬದಲಾವಣೆಗಳನ್ನು ಗಮನಿಸಲಾಗಿದೆ. ಸಮಗ್ರ ಮತ್ತು ಸೂಕ್ತ ಮಾರ್ಗದರ್ಶನಕ್ಕಾಗಿ ದಯವಿಟ್ಟು ಮಕ್ಕಳ ವೈದ್ಯರನ್ನು ಸಂಪರ್ಕಿಸಿ.',
        key_changes: Array.isArray(parsed.key_changes) ? parsed.key_changes : [],
        disclaimer: disclaimerText,
      };
    } catch (err: any) {
      console.warn('Gemini progress summary call failed or quota reached, using safe deterministic fallback.');
    }
  }

  return getDeterministicProgressSummaryFallback(input);
}

export function getDeterministicProgressSummaryFallback(
  input: ProgressSummaryInput
): GeneratedProgressSummaryResult {
  const improved = input.trends.filter((t) => t.trend === 'improved');
  const needsAttention = input.trends.filter((t) => t.trend === 'needs_attention');
  const unchanged = input.trends.filter((t) => t.trend === 'unchanged');

  const keyChanges: string[] = [];

  if (improved.length > 0) {
    const domains = improved.map((t) => t.domain).join(', ');
    keyChanges.push(`Progress noted in ${domains} with positive milestone gains.`);
  }

  if (needsAttention.length > 0) {
    const domains = needsAttention.map((t) => t.domain).join(', ');
    keyChanges.push(`Continued attention and interactive play recommended for ${domains}.`);
  }

  if (unchanged.length > 0) {
    const domains = unchanged.map((t) => t.domain).join(', ');
    keyChanges.push(`Steady, consistent milestone performance maintained in ${domains}.`);
  }

  let summary_en = '';
  if (improved.length > 0 && needsAttention.length === 0) {
    summary_en = `Across recent screening sessions, your child demonstrates encouraging progress with positive gains across evaluated areas such as ${improved.map(i => i.domain).join(', ')}. Continue nurturing daily play and interactive routines, and please consult your doctor for personalized advice during regular checkups.`;
  } else if (needsAttention.length > 0) {
    summary_en = `Comparing screening sessions shows active developmental areas alongside specific domains (${needsAttention.map(n => n.domain).join(', ')}) that may benefit from structured home play and close observation. This is an early pre-screening tool; please consult a qualified doctor or pediatrician for professional clinical guidance.`;
  } else {
    summary_en = `Developmental screening sessions show steady and consistent milestone progress across observed areas for this age stage. Keep encouraging open-ended play and bonding routines, and consult your doctor for routine wellness reviews.`;
  }

  let summary_kn = '';
  if (improved.length > 0 && needsAttention.length === 0) {
    summary_kn = `ಹಿಂದಿನ ಮತ್ತು ಇತ್ತೀಚಿನ ಪೂರ್ವ-ತಪಾಸಣೆಯ ಅವಧಿಗಳ ನಡುವೆ, ನಿಮ್ಮ ಮಗು ${improved.map(i => i.domain).join(', ')} ಕ್ಷೇತ್ರಗಳಲ್ಲಿ ಉತ್ತಮ ಬೆಳವಣಿಗೆ ಮತ್ತು ಪ್ರಗತಿಯನ್ನು ಪ್ರದರ್ಶಿಸಿದೆ. ದಿನನಿತ್ಯದ ಆಟ ಮತ್ತು ಸಂವಹನ ಚಟುವಟಿಕೆಗಳನ್ನು ಮುಂದುವರಿಸಿ, ಹಾಗೂ ಸೂಕ್ತ ಸಲಹೆಗಾಗಿ ಮಕ್ಕಳ ವೈದ್ಯರನ್ನು ಸಂಪರ್ಕಿಸಿ.`;
  } else if (needsAttention.length > 0) {
    summary_kn = `ಪೂರ್ವ-ತಪಾಸಣೆಯ ಅವಧಿಗಳ ಹೋಲಿಕೆಯು ಮಗುವಿನ ಸಕ್ರಿಯ ಬೆಳವಣಿಗೆಯೊಂದಿಗೆ ${needsAttention.map(n => n.domain).join(', ')} ಕ್ಷೇತ್ರಗಳಲ್ಲಿ ಹೆಚ್ಚಿನ ಗಮನ ಮತ್ತು ಪ್ರೋತ್ಸಾಹದ ಅಗತ್ಯವನ್ನು ಸೂಚಿಸುತ್ತದೆ. ಸೂಕ್ತ ವೈದ್ಯಕೀಯ ಮಾರ್ಗದರ್ಶನಕ್ಕಾಗಿ ದಯವಿಟ್ಟು ಮಕ್ಕಳ ವೈದ್ಯರನ್ನು ಸಂಪರ್ಕಿಸಿ.`;
  } else {
    summary_kn = `ಪೂರ್ವ-ತಪಾಸಣಾ ಅವಧಿಗಳಲ್ಲಿ ಮಗುವಿನ ಬೆಳವಣಿಗೆಯು ಸ್ಥಿರ ಮತ್ತು ನಿರಂತರ ಪ್ರಗತಿಯನ್ನು ತೋರಿಸುತ್ತಿದೆ. ಮಗುವಿನೊಂದಿಗೆ ಆಟವಾಡುವ ಮತ್ತು ಕಥೆ ಹೇಳುವ ದಿನನಿತ್ಯದ ಅಭ್ಯಾಸಗಳನ್ನು ಮುಂದುವರಿಸಿ, ಹಾಗೂ ನಿಯಮಿತ ತಪಾಸಣೆಗಾಗಿ ವೈದ್ಯರನ್ನು ಸಂಪರ್ಕಿಸಿ.`;
  }

  return {
    summary_en,
    summary_kn,
    key_changes: keyChanges.length > 0 ? keyChanges : ['Consistent milestone tracking recorded across screening sessions.'],
    disclaimer: 'This is a pre-screening summary, not a medical diagnosis.',
  };
}

// --- 24-Hour Daily Care & Observation Question Generation ---

export interface DailyCheckinGenerationInput {
  childAgeMonths: number;
  childAgeDisplay: string;
  focusDomains: string[];
  doctorRecommendation?: string;
  previousDaySummary?: string;
}

export interface DailyCheckinGenerationOutput {
  focus_domain: string;
  questions: DailyCheckinQuestion[];
  generated_by: 'ai' | 'fallback';
}

const DAILY_CHECKIN_SYSTEM_PROMPT = `You are a pediatric developmental care & home-activity check-in assistant for PediPulse.
You are NOT a doctor. Never prescribe medications, never diagnose conditions, and NEVER name clinical disorders (such as autism, ADHD, cerebral palsy, etc.).
Your task is to generate 4 short, parent-friendly daily check-in questions (answerable with "Yes", "Sometimes", or "Not today") to help parents track daily home play, communication routines, and pediatric follow-up care activities over a 24-hour window.

Respond ONLY with valid JSON matching this exact schema:
{
  "focus_domain": "Primary developmental focus area (e.g. Communication, Motor Skills, Social/Emotional)",
  "questions": [
    {
      "id": "dq1",
      "domain": "Communication",
      "question": "Short, clear question about today's home routine or child response",
      "activity_tip": "1-sentence practical home activity tip for parents"
    }
  ]
}`;

export async function generateDailyCheckinQuestions(
  input: DailyCheckinGenerationInput
): Promise<DailyCheckinGenerationOutput> {
  const primaryFocus = input.focusDomains[0] || 'Communication';

  if (config.hasGemini) {
    try {
      const genAI = new GoogleGenerativeAI(config.geminiApiKey);
      const model = genAI.getGenerativeModel({
        model: 'gemini-1.5-flash',
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.4,
        },
      });

      const promptText = `
Child Age: ${input.childAgeDisplay} (${input.childAgeMonths} months)
Domains Needing Attention / Focus: ${input.focusDomains.join(', ') || 'General Early Development'}
${input.doctorRecommendation ? `Doctor Follow-up Guidance: ${input.doctorRecommendation}` : ''}
${input.previousDaySummary ? `Previous Check-in Context: ${input.previousDaySummary}` : ''}

Generate 4 supportive, non-diagnostic daily check-in questions for today (24-hour cycle).`;

      const result = await model.generateContent([
        { text: DAILY_CHECKIN_SYSTEM_PROMPT },
        { text: promptText },
      ]);

      const parsed = JSON.parse(result.response.text());
      if (Array.isArray(parsed.questions) && parsed.questions.length > 0) {
        return {
          focus_domain: parsed.focus_domain || primaryFocus,
          questions: parsed.questions.slice(0, 5).map((q: any, idx: number) => ({
            id: String(q.id || `dq${idx + 1}`),
            domain: String(q.domain || primaryFocus),
            question: String(q.question || ''),
            activity_tip: String(q.activity_tip || 'Keep interactions playful and unhurried.'),
          })),
          generated_by: 'ai',
        };
      }
    } catch {
      console.warn('Gemini daily check-in generation failed, using deterministic fallback.');
    }
  }

  return getDeterministicDailyCheckinFallback(input);
}

export function getDeterministicDailyCheckinFallback(
  input: DailyCheckinGenerationInput
): DailyCheckinGenerationOutput {
  const focus = input.focusDomains[0] || 'Communication';
  const recNote = input.doctorRecommendation
    ? ` (aligned with doctor guidance: "${input.doctorRecommendation.slice(0, 70)}")`
    : '';

  const questions: DailyCheckinQuestion[] = [
    {
      id: 'dq1',
      domain: focus,
      question: `Did you spend at least 15 minutes in face-to-face interactive play or reading together today${recNote}?`,
      activity_tip: 'Sit at eye level and pause after speaking to give your child extra time to respond.',
    },
    {
      id: 'dq2',
      domain: 'Communication',
      question: 'Did your child respond to their name, sounds, or simple everyday gestures during play today?',
      activity_tip: 'Use enthusiastic facial expressions and simple, repetitive words during daily routines.',
    },
    {
      id: 'dq3',
      domain: input.focusDomains[1] || 'Gross Motor',
      question: 'Did your child engage in age-appropriate physical movement, reaching, or active play today?',
      activity_tip: 'Encourage safe floor play, reaching for favorite toys, or gentle outdoor movement.',
    },
    {
      id: 'dq4',
      domain: 'Social/Emotional',
      question: 'Did your child share eye contact, smiles, or interest in a toy with a caregiver today?',
      activity_tip: 'Follow your child’s lead during play and celebrate small moments of shared attention.',
    },
  ];

  return {
    focus_domain: focus,
    questions,
    generated_by: 'fallback',
  };
}

// --- 2-Day (48-Hour) Progress Report Generation ---

export interface BiDailyReportInput {
  childAgeDisplay: string;
  periodStart: string;
  periodEnd: string;
  checkins: {
    date: string;
    focus_domain: string;
    adherence_score: number;
    observations?: string;
  }[];
  adherenceAverage: number;
  doctorRecommendation?: string;
}

export interface BiDailyReportOutput {
  report_en: string;
  report_kn: string;
  highlights: string[];
  disclaimer: string;
}

const BI_DAILY_REPORT_SYSTEM_PROMPT = `You are a pediatric developmental care progress assistant for PediPulse.
You are NOT a doctor and must NEVER diagnose medical conditions or name disorders (no autism, ADHD, etc.).
Summarize a child's 2-day (48-hour) daily home-care check-in responses in plain, encouraging language in BOTH English (report_en) and natural Kannada (report_kn).
BOTH summaries MUST end with a clear suggestion to consult a doctor for formal medical guidance.
The disclaimer MUST be: "This is a pre-screening & daily care check-in summary, not a medical diagnosis."

Respond ONLY with valid JSON:
{
  "report_en": "2-day English summary ending with a suggestion to consult a doctor.",
  "report_kn": "2-ದಿನದ ಪ್ರಗತಿಯ ಸಾರಾಂಶ ಕನ್ನಡದಲ್ಲಿ, ಕೊನೆಯಲ್ಲಿ ವೈದ್ಯರನ್ನು ಸಂಪರ್ಕಿಸಲು ಸಲಹೆಯೊಂದಿಗೆ.",
  "highlights": ["Highlight 1", "Highlight 2"],
  "disclaimer": "This is a pre-screening & daily care check-in summary, not a medical diagnosis."
}`;

export async function generateBiDailyProgressReport(
  input: BiDailyReportInput
): Promise<BiDailyReportOutput> {
  const disclaimer = 'This is a pre-screening & daily care check-in summary, not a medical diagnosis.';

  if (config.hasGemini) {
    try {
      const genAI = new GoogleGenerativeAI(config.geminiApiKey);
      const model = genAI.getGenerativeModel({
        model: 'gemini-1.5-flash',
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.3,
        },
      });

      const checkinDetails = input.checkins
        .map(
          (c) =>
            `- ${c.date} (${c.focus_domain}): Activity & Response Score ${c.adherence_score}%${
              c.observations ? ` | Parent Note: "${c.observations}"` : ''
            }`
        )
        .join('\n');

      const promptText = `
Child Age: ${input.childAgeDisplay}
2-Day Period: ${input.periodStart} to ${input.periodEnd}
Average Check-in Engagement Score: ${input.adherenceAverage}%
${input.doctorRecommendation ? `Doctor Follow-up Context: ${input.doctorRecommendation}` : ''}

Daily Check-ins Recorded:
${checkinDetails}

Generate a concise, empathetic 2-day progress report in English and Kannada.`;

      const result = await model.generateContent([
        { text: BI_DAILY_REPORT_SYSTEM_PROMPT },
        { text: promptText },
      ]);

      const parsed = JSON.parse(result.response.text());
      return {
        report_en:
          parsed.report_en ||
          `Over the past 2 days (${input.periodStart} to ${input.periodEnd}), daily care check-ins averaged ${input.adherenceAverage}%. Please consult your doctor to review these observations.`,
        report_kn:
          parsed.report_kn ||
          `ಕಳೆದ 2 ದಿನಗಳಲ್ಲಿ (${input.periodStart} ರಿಂದ ${input.periodEnd}) ದೈನಂದಿನ ಆರೈಕೆ ತಪಾಸಣೆಗಳು ಸರಾಸರಿ ${input.adherenceAverage}% ಪ್ರಗತಿಯನ್ನು ತೋರಿಸಿವೆ. ದಯವಿಟ್ಟು ಹೆಚ್ಚಿನ ಮಾರ್ಗದರ್ಶನಕ್ಕಾಗಿ ವೈದ್ಯರನ್ನು ಸಂಪರ್ಕಿಸಿ.`,
        highlights: Array.isArray(parsed.highlights) ? parsed.highlights : [],
        disclaimer,
      };
    } catch {
      console.warn('Gemini 2-day report generation failed, using deterministic fallback.');
    }
  }

  const highlights: string[] = [
    `Completed ${input.checkins.length} daily check-in${input.checkins.length > 1 ? 's' : ''} between ${input.periodStart} and ${input.periodEnd}.`,
    `Average 2-day home activity & observation score: ${input.adherenceAverage}%.`,
  ];

  const withNotes = input.checkins.filter((c) => c.observations && c.observations.trim());
  if (withNotes.length > 0) {
    highlights.push(`Parent observations logged on ${withNotes.length} day(s) for doctor review.`);
  }

  const toneEn =
    input.adherenceAverage >= 75
      ? 'strong consistency in daily interactive play and milestone routines'
      : input.adherenceAverage >= 50
      ? 'steady participation in daily routines with room for extra encouragement'
      : 'helpful early observations where additional support and structured play may help';

  const report_en = `During the 2-day period (${input.periodStart} to ${input.periodEnd}), your child's daily check-ins showed ${toneEn} with an average engagement score of ${input.adherenceAverage}%. Sharing these 48-hour patterns helps track day-to-day progress between formal screenings. Please consult your doctor to discuss these observations and next steps.`;

  const report_kn = `ಕಳೆದ 2 ದಿನಗಳ ಅವಧಿಯಲ್ಲಿ (${input.periodStart} ರಿಂದ ${input.periodEnd}), ದೈನಂದಿನ ಮನೆ ಚಟುವಟಿಕೆ ಮತ್ತು ಗಮನಿಸುವಿಕೆ ತಪಾಸಣೆಗಳಲ್ಲಿ ಸರಾಸರಿ ${input.adherenceAverage}% ಪ್ರಗತಿ ದಾಖಲಾಗಿದೆ. ಈ 48 ಗಂಟೆಗಳ ಮಾಹಿತಿಯು ಮಗುವಿನ ದೈನಂದಿನ ಬೆಳವಣಿಗೆಯನ್ನು ಅರ್ಥಮಾಡಿಕೊಳ್ಳಲು ಸಹಾಯ ಮಾಡುತ್ತದೆ. ಸೂಕ್ತ ಸಲಹೆಗಾಗಿ ದಯವಿಟ್ಟು ನಿಮ್ಮ ವೈದ್ಯರನ್ನು ಸಂಪರ್ಕಿಸಿ.`;

  return {
    report_en,
    report_kn,
    highlights,
    disclaimer,
  };
}

