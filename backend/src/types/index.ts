export type UserRole = 'parent' | 'doctor';

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  created_at: string;
}

export interface Child {
  id: string;
  parent_id: string;
  name: string;
  dob: string; // YYYY-MM-DD
  gender: string;
  location: string;
  guardian_name: string;
  guardian_phone: string;
  created_at: string;
}

export type ScreeningDomain =
  | 'Communication'
  | 'Gross Motor'
  | 'Fine Motor'
  | 'Cognitive'
  | 'Social/Emotional'
  | 'Adaptive';

export interface ScreeningQuestion {
  id: string;
  age_min_months: number;
  age_max_months: number;
  domain: ScreeningDomain;
  question: string;
  display_order: number;
  active: boolean;
}

export type AnswerChoice = 'yes' | 'sometimes' | 'not_yet' | 'unsure';

export interface ScreeningAnswer {
  id: string;
  screening_id: string;
  question_id: string;
  answer: AnswerChoice;
  score: number;
  created_at: string;
}

export type DomainStatus = 'Age Appropriate' | 'Monitor' | 'Possible Concern';

export interface DomainScore {
  score: number;
  max: number;
  percentage: number;
  status: DomainStatus;
  questions_answered?: number;
}

export type RiskLevel =
  | 'Low Concern'
  | 'Monitor'
  | 'Professional Assessment Recommended';

export interface Screening {
  id: string;
  child_id: string;
  completed_by: string;
  overall_score: number;
  risk_level: RiskLevel;
  domain_scores: Record<string, DomainScore>;
  created_at: string;
  child?: Child;
}

export interface Specialist {
  id: string;
  name: string;
  specialization: string;
  location: string;
  bio: string;
  is_active: boolean;
  type: 'individual' | 'camp';
  organization?: string;
  phone?: string;
  email?: string;
}

export interface AvailabilitySlot {
  id: string;
  specialist_id: string;
  date: string;
  start_time: string;
  end_time: string;
  available_slots: number;
}

export type ReferralStatus = 'Requested' | 'Confirmed' | 'Completed' | 'Cancelled';

export interface Referral {
  id: string;
  child_id: string;
  screening_id: string;
  specialist_id: string;
  doctor_id?: string;
  availability_id?: string;
  status: ReferralStatus;
  notes?: string;
  consent_granted?: boolean;
  created_at: string;
  child?: Child;
  specialist?: Specialist;
  availability?: AvailabilitySlot;
}

export type FollowupStatus = 'Pending' | 'Completed' | 'Overdue';

export interface Followup {
  id: string;
  child_id: string;
  referral_id?: string;
  followup_date: string;
  status: FollowupStatus;
  notes?: string;
  created_at: string;
  child?: Child;
}

export interface AIExplanation {
  id: string;
  screening_id: string;
  summary: string;
  areas_of_attention: string[];
  recommended_next_steps: string[];
  questions_for_doctor: string[];
  disclaimer: string;
  created_at: string;
}

export type TrendDirection = 'improved' | 'unchanged' | 'needs_attention';

export interface DomainTrend {
  domain: string;
  previous_percentage: number;
  latest_percentage: number;
  previous_status: DomainStatus;
  latest_status: DomainStatus;
  trend: TrendDirection;
  label: string;
  delta_percentage: number;
}

export interface AIProgressSummary {
  id: string;
  child_id: string;
  session_ids: string[];
  session_hash: string;
  summary_en: string;
  summary_kn: string;
  key_changes: string[];
  disclaimer: string;
  created_at: string;
}

export interface ChildDoctorNote {
  id: string;
  child_id: string;
  doctor_id: string;
  doctor_name: string;
  note: string;
  recommendations: string;
  created_at: string;
  updated_at: string;
}

export interface ChildProgressData {
  child: Child;
  sessions: {
    id: string;
    date: string;
    age_display: string;
    overall_score: number;
    risk_level: RiskLevel;
    domain_scores: Record<string, DomainScore>;
  }[];
  trends: DomainTrend[];
  consent: {
    is_consented: boolean;
    referral_id?: string;
    doctor_name?: string;
    doctor_id?: string;
  };
  doctor_notes: ChildDoctorNote[];
}

export type DailyCheckinAnswerChoice = 'yes' | 'sometimes' | 'not_today';

export interface DailyCheckinQuestion {
  id: string;
  domain: string;
  question: string;
  activity_tip: string;
}

export interface DailyCheckinSet {
  id: string;
  child_id: string;
  target_date: string;
  focus_domain: string;
  questions: DailyCheckinQuestion[];
  status: 'pending' | 'completed';
  generated_by: 'ai' | 'fallback';
  created_at: string;
  response?: DailyCheckinResponse;
}

export interface DailyCheckinAnswerItem {
  question_id: string;
  answer: DailyCheckinAnswerChoice;
}

export interface DailyCheckinResponse {
  id: string;
  checkin_set_id: string;
  child_id: string;
  answers: DailyCheckinAnswerItem[];
  adherence_score: number;
  parent_observations: string;
  submitted_at: string;
}

export interface BiDailyReport {
  id: string;
  child_id: string;
  period_start: string;
  period_end: string;
  checkin_set_ids: string[];
  session_hash: string;
  adherence_average: number;
  report_en: string;
  report_kn: string;
  highlights: string[];
  disclaimer: string;
  created_at: string;
  cached?: boolean;
}

