-- PediPulse Supabase Schema Migration 04
-- Automatic 24-Hour AI Daily Check-in Questions & 2-Day Progress Reports

-- 0. Ensure prerequisite columns from Migration 03 exist on referrals
ALTER TABLE referrals
ADD COLUMN IF NOT EXISTS consent_granted BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE referrals
ADD COLUMN IF NOT EXISTS doctor_id UUID REFERENCES profiles(id) ON DELETE SET NULL;

-- 1. Daily Check-in Question Sets (1 generated set per child per 24 hours)
CREATE TABLE IF NOT EXISTS daily_checkin_sets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  child_id UUID NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  target_date DATE NOT NULL,
  focus_domain TEXT NOT NULL DEFAULT 'General Development',
  questions JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed')),
  generated_by TEXT NOT NULL DEFAULT 'ai' CHECK (generated_by IN ('ai', 'fallback')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (child_id, target_date)
);

CREATE INDEX IF NOT EXISTS idx_daily_checkin_sets_child_date ON daily_checkin_sets(child_id, target_date DESC);

-- 2. Daily Check-in Responses
CREATE TABLE IF NOT EXISTS daily_checkin_responses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  checkin_set_id UUID NOT NULL REFERENCES daily_checkin_sets(id) ON DELETE CASCADE,
  child_id UUID NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  answers JSONB NOT NULL DEFAULT '[]'::jsonb,
  adherence_score NUMERIC NOT NULL DEFAULT 0,
  parent_observations TEXT DEFAULT '',
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_daily_checkin_responses_child ON daily_checkin_responses(child_id, submitted_at DESC);

-- 3. 2-Day (48-Hour) Progress Reports Cache
CREATE TABLE IF NOT EXISTS bi_daily_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  child_id UUID NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  checkin_set_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  session_hash TEXT NOT NULL,
  adherence_average NUMERIC NOT NULL DEFAULT 0,
  report_en TEXT NOT NULL,
  report_kn TEXT NOT NULL,
  highlights JSONB NOT NULL DEFAULT '[]'::jsonb,
  disclaimer TEXT NOT NULL DEFAULT 'This is a pre-screening & daily care check-in summary, not a medical diagnosis.',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bi_daily_reports_child ON bi_daily_reports(child_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_bi_daily_reports_hash ON bi_daily_reports(child_id, session_hash);

-- 4. Enable Row Level Security (RLS)
ALTER TABLE daily_checkin_sets ENABLE ROW LEVEL SECURITY;
ALTER TABLE daily_checkin_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE bi_daily_reports ENABLE ROW LEVEL SECURITY;

-- 5. RLS Policies for daily_checkin_sets
DROP POLICY IF EXISTS "Parents and consented doctors read daily check-in sets" ON daily_checkin_sets;
CREATE POLICY "Parents and consented doctors read daily check-in sets" ON daily_checkin_sets
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM children WHERE children.id = daily_checkin_sets.child_id AND children.parent_id = auth.uid())
    OR EXISTS (
      SELECT 1 FROM referrals
      WHERE referrals.child_id = daily_checkin_sets.child_id
        AND referrals.consent_granted = true
        AND (referrals.doctor_id = auth.uid() OR referrals.specialist_id = auth.uid())
    )
    OR EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role = 'admin')
  );

DROP POLICY IF EXISTS "Parents can insert daily check-in sets" ON daily_checkin_sets;
CREATE POLICY "Parents can insert daily check-in sets" ON daily_checkin_sets
  FOR INSERT WITH CHECK (
    EXISTS (SELECT 1 FROM children WHERE children.id = daily_checkin_sets.child_id AND children.parent_id = auth.uid())
    OR EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role = 'admin')
  );

DROP POLICY IF EXISTS "Parents can update daily check-in sets" ON daily_checkin_sets;
CREATE POLICY "Parents can update daily check-in sets" ON daily_checkin_sets
  FOR UPDATE USING (
    EXISTS (SELECT 1 FROM children WHERE children.id = daily_checkin_sets.child_id AND children.parent_id = auth.uid())
    OR EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role = 'admin')
  );

-- 6. RLS Policies for daily_checkin_responses
DROP POLICY IF EXISTS "Parents and consented doctors read daily responses" ON daily_checkin_responses;
CREATE POLICY "Parents and consented doctors read daily responses" ON daily_checkin_responses
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM children WHERE children.id = daily_checkin_responses.child_id AND children.parent_id = auth.uid())
    OR EXISTS (
      SELECT 1 FROM referrals
      WHERE referrals.child_id = daily_checkin_responses.child_id
        AND referrals.consent_granted = true
        AND (referrals.doctor_id = auth.uid() OR referrals.specialist_id = auth.uid())
    )
    OR EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role = 'admin')
  );

DROP POLICY IF EXISTS "Parents can submit daily responses" ON daily_checkin_responses;
CREATE POLICY "Parents can submit daily responses" ON daily_checkin_responses
  FOR INSERT WITH CHECK (
    EXISTS (SELECT 1 FROM children WHERE children.id = daily_checkin_responses.child_id AND children.parent_id = auth.uid())
    OR EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role = 'admin')
  );

-- 7. RLS Policies for bi_daily_reports
DROP POLICY IF EXISTS "Parents and consented doctors read 2-day reports" ON bi_daily_reports;
CREATE POLICY "Parents and consented doctors read 2-day reports" ON bi_daily_reports
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM children WHERE children.id = bi_daily_reports.child_id AND children.parent_id = auth.uid())
    OR EXISTS (
      SELECT 1 FROM referrals
      WHERE referrals.child_id = bi_daily_reports.child_id
        AND referrals.consent_granted = true
        AND (referrals.doctor_id = auth.uid() OR referrals.specialist_id = auth.uid())
    )
    OR EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role = 'admin')
  );

DROP POLICY IF EXISTS "Authenticated insert 2-day reports" ON bi_daily_reports;
CREATE POLICY "Authenticated insert 2-day reports" ON bi_daily_reports
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
