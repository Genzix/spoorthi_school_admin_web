// Holiday notice SMS (DLT template SPOORTHI_HOLIDAY_NOTICE).
// Formatting mirrors Masters/holiday_notice.py so the live preview matches what parents receive.

export const HOLIDAY_AUDIENCE_OPTIONS = [
  { value: 'ALL', label: 'All Students' },
  { value: 'CLASS', label: 'Specific Classes' },
  { value: 'SECTION', label: 'Specific Section' },
  { value: 'BATCH', label: 'Specific Batch' },
];

export const HOLIDAY_REASON_MAX = 30;
// Mirrors HOLIDAY_MAX_SPAN_DAYS / HOLIDAY_MAX_RESUME_GAP_DAYS in Masters/serializers.py
const MAX_SPAN_DAYS = 60;
const MAX_RESUME_GAP_DAYS = 30;
const REASON_PATTERN = /^[A-Za-z0-9 .,&'()/-]+$/;
const DLT_VAR_MAX = 30;

const pad = (n) => String(n).padStart(2, '0');
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// 'YYYY-MM-DD' <-> local Date without UTC shifting
export const parseISODate = (value) => {
  if (!value) return null;
  const [y, m, d] = value.split('-').map(Number);
  return y && m && d ? new Date(y, m - 1, d) : null;
};
export const toISODate = (date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
export const todayISO = () => toISODate(new Date());

export const daysBetween = (fromISO, toISO) => {
  const from = parseISODate(fromISO);
  const to = parseISODate(toISO);
  if (!from || !to) return null;
  return Math.round((to - from) / 86400000);
};

export const addDaysISO = (value, days) => {
  const date = parseISODate(value);
  if (!date) return '';
  date.setDate(date.getDate() + days);
  return toISODate(date);
};

export const nextWorkingDayISO = (value) => {
  const date = parseISODate(value);
  if (!date) return '';
  date.setDate(date.getDate() + 1);
  while (date.getDay() === 0) date.setDate(date.getDate() + 1); // skip Sunday
  return toISODate(date);
};

const dayMonth = (d) => `${pad(d.getDate())} ${MONTHS[d.getMonth()]}`;
const dayMonthYear = (d) => `${dayMonth(d)} ${d.getFullYear()}`;
const withWeekday = (d) => `${WEEKDAYS[d.getDay()]}, ${dayMonthYear(d)}`;

export const formatHolidayDates = (startISO, endISO) => {
  const start = parseISODate(startISO);
  const end = parseISODate(endISO);
  if (!start) return '';
  if (!end || endISO === startISO) return withWeekday(start);
  if (start.getFullYear() === end.getFullYear()) return `${dayMonth(start)} to ${dayMonthYear(end)}`;
  return `${dayMonthYear(start)} to ${dayMonthYear(end)}`;
};

export const formatResumeDate = (iso) => {
  const date = parseISODate(iso);
  return date ? withWeekday(date) : '';
};

export const buildHolidaySmsPreview = ({ wardName, holidayDate, holidayEndDate, reason, resumeDate }) => {
  const clip = (v, fallback) => (String(v || '').trim() || fallback).slice(0, DLT_VAR_MAX);
  return (
    `Dear Parent, Holiday for your ward ${clip(wardName, '<Student Name>')} ` +
    `on ${clip(formatHolidayDates(holidayDate, holidayEndDate), '<Date>')} ` +
    `due to ${clip(reason, '<Reason>')}. ` +
    `Classes resume on ${clip(formatResumeDate(resumeDate), '<Resume Date>')}. Spoorthi School Management`
  );
};

export const DEFAULT_HOLIDAY_FORM = {
  target_audience: 'ALL',
  classes: [],
  batch: '',
  class_name: '',
  section: '',
  holiday_date: '',
  is_multi_day: false,
  holiday_end_date: '',
  resume_date: '',
  resume_date_touched: false,
  reason: '',
};

export const validateHolidayForm = (form) => {
  const errors = {};
  const reason = form.reason.trim().replace(/\s+/g, ' ');
  const endDate = form.is_multi_day ? form.holiday_end_date : form.holiday_date;

  if (form.target_audience === 'CLASS' && !form.classes.length) {
    errors.classes = 'Select at least one class';
  }
  if (form.target_audience === 'SECTION') {
    if (!form.class_name) errors.class_name = 'Select a class';
    if (!form.section) errors.section = 'Select a section';
  }
  if (form.target_audience === 'BATCH' && !form.batch) {
    errors.batch = 'Select a batch';
  }

  if (!form.holiday_date) {
    errors.holiday_date = 'Select the holiday date';
  } else if (form.holiday_date < todayISO()) {
    errors.holiday_date = 'Holiday date cannot be in the past';
  }
  if (form.is_multi_day) {
    if (!form.holiday_end_date) errors.holiday_end_date = 'Select the last holiday date';
    else if (form.holiday_end_date < form.holiday_date) {
      errors.holiday_end_date = 'Must be on or after the holiday date';
    } else if (daysBetween(form.holiday_date, form.holiday_end_date) >= MAX_SPAN_DAYS) {
      errors.holiday_end_date = `Holiday cannot span more than ${MAX_SPAN_DAYS} days`;
    }
  }
  if (!form.resume_date) {
    errors.resume_date = 'Select when classes resume';
  } else if (endDate && form.resume_date <= endDate) {
    errors.resume_date = 'Must be after the last holiday date';
  } else if (endDate && daysBetween(endDate, form.resume_date) > MAX_RESUME_GAP_DAYS) {
    errors.resume_date = `Must be within ${MAX_RESUME_GAP_DAYS} days of the holiday`;
  }

  if (reason.length < 3) {
    errors.reason = 'Reason should be at least 3 characters';
  } else if (reason.length > HOLIDAY_REASON_MAX) {
    errors.reason = `Reason should not exceed ${HOLIDAY_REASON_MAX} characters`;
  } else if (!REASON_PATTERN.test(reason)) {
    errors.reason = "Use English letters, numbers, spaces and . , & ' ( ) / - only";
  }

  return errors;
};

// Enough filled in to ask the server for a recipient preview
export const isHolidayAudienceReady = (form) => {
  if (!form.holiday_date || !form.resume_date) return false;
  if (form.target_audience === 'CLASS') return form.classes.length > 0;
  if (form.target_audience === 'SECTION') return Boolean(form.section);
  if (form.target_audience === 'BATCH') return Boolean(form.batch);
  return true;
};

const isValidReason = (reason) =>
  reason.length >= 3 && reason.length <= HOLIDAY_REASON_MAX && REASON_PATTERN.test(reason);

export const buildHolidayPayload = (form, { dryRun = false } = {}) => {
  const reason = form.reason.trim().replace(/\s+/g, ' ');
  const payload = {
    target_audience: form.target_audience,
    holiday_date: form.holiday_date,
    holiday_end_date: form.is_multi_day ? form.holiday_end_date : form.holiday_date,
    resume_date: form.resume_date,
    // The recipient preview must not fail while the reason is still being typed
    reason: dryRun && !isValidReason(reason) ? 'Holiday' : reason,
    dry_run: dryRun,
  };

  if (form.target_audience === 'CLASS') {
    payload.classes = form.classes.filter(Boolean);
    if (form.batch) payload.batch = form.batch;
  }
  if (form.target_audience === 'SECTION') {
    payload.class_name = form.class_name;
    payload.section = form.section;
  }
  if (form.target_audience === 'BATCH') {
    payload.batch = form.batch;
  }
  return payload;
};
