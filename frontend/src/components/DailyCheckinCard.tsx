import React, { useEffect, useState } from 'react';
import { api } from '../services/api';
import {
  BiDailyReport,
  DailyCheckinAnswerChoice,
  DailyCheckinSet,
} from '../types';
import {
  Sparkles,
  CheckCircle2,
  Clock,
  Send,
  Globe,
  Calendar,
  Lightbulb,
  FileText,
} from 'lucide-react';

interface DailyCheckinCardProps {
  childId: string;
  childName: string;
  isReadOnly?: boolean;
  onSubmitted?: () => void;
}

export const DailyCheckinCard: React.FC<DailyCheckinCardProps> = ({
  childId,
  childName,
  isReadOnly = false,
  onSubmitted,
}) => {
  const [todaySet, setTodaySet] = useState<DailyCheckinSet | null>(null);
  const [history, setHistory] = useState<DailyCheckinSet[]>([]);
  const [biDaily, setBiDaily] = useState<{
    ready: boolean;
    completed_count?: number;
    required_count?: number;
    message?: string;
    report?: BiDailyReport;
  } | null>(null);

  const [answers, setAnswers] = useState<Record<string, DailyCheckinAnswerChoice>>({});
  const [observations, setObservations] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reportLang, setReportLang] = useState<'en' | 'kn'>('en');

  const loadCheckinData = async () => {
    if (!childId) return;
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const [checkinRes, reportRes] = await Promise.all([
        api.getDailyCheckin(childId),
        api.getBiDailyReport(childId),
      ]);
      setTodaySet(checkinRes.today_set);
      setHistory(checkinRes.history || []);
      setBiDaily(reportRes);
    } catch (err: any) {
      setErrorMsg(err.message || 'Could not load 24-hour check-in questions.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadCheckinData();
  }, [childId]);

  const handleSelectAnswer = (questionId: string, choice: DailyCheckinAnswerChoice) => {
    setAnswers((prev) => ({ ...prev, [questionId]: choice }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!todaySet || isReadOnly) return;

    const allAnswered = todaySet.questions.every((q) => Boolean(answers[q.id]));
    if (!allAnswered) {
      alert('Please answer all check-in questions for today.');
      return;
    }

    setIsSubmitting(true);
    try {
      await api.submitDailyCheckin(childId, {
        checkin_set_id: todaySet.id,
        answers: todaySet.questions.map((q) => ({
          question_id: q.id,
          answer: answers[q.id],
        })),
        parent_observations: observations,
      });
      await loadCheckinData();
      if (onSubmitted) onSubmitted();
    } catch (err: any) {
      alert(err.message || 'Failed to submit daily check-in.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-xs animate-pulse space-y-3">
        <div className="h-5 bg-slate-200 rounded w-1/3" />
        <div className="h-20 bg-slate-100 rounded-2xl" />
      </div>
    );
  }

  if (errorMsg || !todaySet) {
    return null;
  }

  const isCompleted = todaySet.status === 'completed' && todaySet.response;

  return (
    <div className="space-y-6">
      {/* 24-Hour AI Daily Check-in Card */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-teal-800 bg-teal-50 px-2.5 py-1 rounded-full border border-teal-200">
                <Sparkles className="w-3.5 h-3.5 text-teal-600" />
                24-Hour AI Care Check-in
              </span>
              <span className="text-[11px] font-semibold text-slate-500 bg-slate-100 px-2.5 py-0.5 rounded-full">
                Focus: {todaySet.focus_domain}
              </span>
              <span className="text-[11px] font-medium text-slate-400 flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5" />
                {todaySet.target_date}
              </span>
            </div>
            <h3 className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight">
              Today’s Check-in for {childName}
            </h3>
            <p className="text-xs text-slate-500">
              Short daily questions auto-generated every 24 hours to track home play and pediatric follow-up routines.
            </p>
          </div>

          {isCompleted ? (
            <div className="flex items-center gap-2 bg-emerald-50 text-emerald-800 border border-emerald-200 px-3.5 py-2 rounded-2xl text-xs font-bold shrink-0">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>Completed ({todaySet.response?.adherence_score}%)</span>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 bg-amber-50 text-amber-800 border border-amber-200 px-3 py-1.5 rounded-xl text-xs font-bold shrink-0">
              <Clock className="w-3.5 h-3.5 text-amber-600" />
              <span>{isReadOnly ? 'Awaiting Parent Input' : 'Due Today'}</span>
            </div>
          )}
        </div>

        {isCompleted ? (
          <div className="space-y-4">
            <div className="bg-emerald-50/60 border border-emerald-200/80 rounded-2xl p-4 text-xs text-emerald-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <strong className="font-bold">Today’s check-in is recorded!</strong>
                <span className="block text-emerald-700 mt-0.5">
                  A fresh set of tailored questions will automatically generate after 24 hours.
                </span>
              </div>
              <span className="text-xs font-extrabold bg-white px-3 py-1.5 rounded-xl border border-emerald-200 text-emerald-700 shrink-0">
                Daily Score: {todaySet.response?.adherence_score}%
              </span>
            </div>

            {todaySet.response?.parent_observations && (
              <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200/80 text-xs">
                <span className="font-bold text-slate-700 block mb-1">Logged Observation:</span>
                <p className="text-slate-600 italic">"{todaySet.response.parent_observations}"</p>
              </div>
            )}
          </div>
        ) : isReadOnly ? (
          <div className="space-y-3">
            <p className="text-xs text-slate-500 italic">
              Doctor read-only preview of today’s auto-generated parent check-in questions:
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {todaySet.questions.map((q, idx) => (
                <div key={q.id} className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                  <span className="text-[10px] font-bold uppercase text-teal-700">{q.domain}</span>
                  <p className="font-semibold text-slate-800">
                    {idx + 1}. {q.question}
                  </p>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-3">
              {todaySet.questions.map((q, idx) => {
                const selected = answers[q.id];
                return (
                  <div
                    key={q.id}
                    className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/90 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1">
                        <span className="inline-block text-[10px] font-bold uppercase tracking-wider text-teal-700 bg-teal-50 px-2 py-0.5 rounded border border-teal-200/60">
                          {q.domain}
                        </span>
                        <p className="text-xs sm:text-sm font-bold text-slate-900">
                          {idx + 1}. {q.question}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {(
                        [
                          { val: 'yes', label: 'Yes' },
                          { val: 'sometimes', label: 'Sometimes' },
                          { val: 'not_today', label: 'Not today' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.val}
                          type="button"
                          onClick={() => handleSelectAnswer(q.id, opt.val)}
                          className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition ${
                            selected === opt.val
                              ? 'bg-teal-600 text-white border-teal-600 shadow-2xs'
                              : 'bg-white text-slate-700 border-slate-200 hover:border-teal-300'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    {q.activity_tip && (
                      <div className="flex items-start gap-1.5 text-[11px] text-slate-500 pt-1">
                        <Lightbulb className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                        <span>Tip: {q.activity_tip}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                Optional Note for Today (Shared in 2-Day Report)
              </label>
              <input
                type="text"
                value={observations}
                onChange={(e) => setObservations(e.target.value)}
                placeholder="e.g. Practiced 15 mins of picture naming; responded faster in quiet room"
                maxLength={500}
                className="w-full text-xs rounded-xl border border-slate-300 p-2.5 focus:ring-2 focus:ring-teal-500 focus:outline-none"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold transition shadow-sm flex items-center gap-1.5 disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                {isSubmitting ? 'Saving Check-in...' : 'Submit Today’s Check-in'}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* 2-Day (48-Hour) Progress Report Card */}
      <div className="bg-gradient-to-br from-slate-50 via-white to-teal-50/40 rounded-3xl p-6 sm:p-8 border border-teal-200/80 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200/70 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-slate-900 text-white flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-lg font-extrabold text-slate-900 tracking-tight">
                  2-Day (48-Hour) Care & Progress Report
                </h3>
                {biDaily?.report?.cached && (
                  <span className="text-[10px] font-bold text-teal-800 bg-teal-100 px-2 py-0.5 rounded-full">
                    Cached
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500">
                Automatically compiled every 2 days from completed 24-hour check-ins.
              </p>
            </div>
          </div>

          {biDaily?.ready && biDaily.report && (
            <div className="inline-flex rounded-xl p-1 bg-teal-100/60 border border-teal-200/80 w-fit">
              <button
                type="button"
                onClick={() => setReportLang('en')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1 ${
                  reportLang === 'en' ? 'bg-white text-teal-900 shadow-2xs' : 'text-teal-700'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                English
              </button>
              <button
                type="button"
                onClick={() => setReportLang('kn')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1 ${
                  reportLang === 'kn' ? 'bg-white text-teal-900 shadow-2xs' : 'text-teal-700'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                ಕನ್ನಡ
              </button>
            </div>
          )}
        </div>

        {!biDaily?.ready || !biDaily.report ? (
          <div className="p-5 rounded-2xl bg-white border border-dashed border-slate-300 text-center space-y-1">
            <p className="text-xs sm:text-sm font-bold text-slate-800">
              {biDaily?.message || 'Complete 2 daily check-ins (48 hours) to unlock your 2-day report.'}
            </p>
            <p className="text-[11px] text-slate-500">
              Completed check-ins recorded: {biDaily?.completed_count ?? history.filter((h) => h.status === 'completed').length} / 2
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-white px-4 py-2.5 rounded-2xl border border-slate-200">
              <span className="text-slate-600 font-medium">
                Period: <strong className="text-slate-900">{biDaily.report.period_start}</strong> to{' '}
                <strong className="text-slate-900">{biDaily.report.period_end}</strong>
              </span>
              <span className="font-extrabold text-teal-700 bg-teal-50 px-2.5 py-1 rounded-lg border border-teal-200">
                2-Day Avg Engagement: {biDaily.report.adherence_average}%
              </span>
            </div>

            <div className="bg-white rounded-2xl p-5 border border-teal-100 shadow-2xs space-y-2">
              <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                {reportLang === 'en' ? biDaily.report.report_en : biDaily.report.report_kn}
              </p>
            </div>

            {biDaily.report.highlights.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {biDaily.report.highlights.map((h, i) => (
                  <div
                    key={i}
                    className="bg-white rounded-xl p-3 border border-slate-200 text-xs text-slate-700 flex items-start gap-2"
                  >
                    <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                    <span>{h}</span>
                  </div>
                ))}
              </div>
            )}

            <p className="text-[11px] text-slate-500 italic">
              {biDaily.report.disclaimer}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
