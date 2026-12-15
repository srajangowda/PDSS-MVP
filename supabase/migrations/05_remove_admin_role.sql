-- PediPulse Supabase Schema Migration 05
-- Remove admin role: restrict platform roles strictly to ('parent', 'doctor')

-- 1. Remove any admin profiles
DELETE FROM profiles WHERE role = 'admin';

-- 2. Update profiles role check constraint
ALTER TABLE profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE profiles ADD CONSTRAINT profiles_role_check CHECK (role IN ('parent', 'doctor'));

-- 3. Update RLS policies to remove admin references
DROP POLICY IF EXISTS "Parents and doctors can read children" ON children;
CREATE POLICY "Parents and doctors can read children" ON children
  FOR SELECT USING (
    parent_id = auth.uid()
    OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'doctor')
  );

DROP POLICY IF EXISTS "Parents can insert children" ON children;
CREATE POLICY "Parents can insert children" ON children
  FOR INSERT WITH CHECK (parent_id = auth.uid());

DROP POLICY IF EXISTS "Parents can update their children" ON children;
CREATE POLICY "Parents can update their children" ON children
  FOR UPDATE USING (parent_id = auth.uid());

DROP POLICY IF EXISTS "Screening viewable by parent or doctor" ON screenings;
CREATE POLICY "Screening viewable by parent or doctor" ON screenings
  FOR SELECT USING (
    completed_by = auth.uid()
    OR EXISTS (SELECT 1 FROM children WHERE children.id = screenings.child_id AND children.parent_id = auth.uid())
    OR EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role = 'doctor')
  );

DROP POLICY IF EXISTS "Referrals readable by parent and doctor" ON referrals;
CREATE POLICY "Referrals readable by parent and doctor" ON referrals
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM children WHERE children.id = referrals.child_id AND children.parent_id = auth.uid())
    OR EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role = 'doctor')
  );

DROP POLICY IF EXISTS "Referrals updatable by doctor/admin" ON referrals;
DROP POLICY IF EXISTS "Referrals updatable by doctor" ON referrals;
CREATE POLICY "Referrals updatable by doctor" ON referrals
  FOR UPDATE USING (
    EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role = 'doctor')
  );

DROP POLICY IF EXISTS "Parents can update referral consent" ON referrals;
CREATE POLICY "Parents can update referral consent" ON referrals
  FOR UPDATE USING (
    EXISTS (SELECT 1 FROM children WHERE children.id = referrals.child_id AND children.parent_id = auth.uid())
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM children WHERE children.id = referrals.child_id AND children.parent_id = auth.uid())
  );

DROP POLICY IF EXISTS "Followups readable by parent and doctor" ON followups;
CREATE POLICY "Followups readable by parent and doctor" ON followups
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM children WHERE children.id = followups.child_id AND children.parent_id = auth.uid())
    OR EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role = 'doctor')
  );
