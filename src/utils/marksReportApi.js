import { apiClient } from '@/api/client';

const BASE = '/masters/test-marks/report/';

/** Build query params; `exams` is sent as repeated `exam=` keys. */
const buildParams = ({ classId, sectionId, exams = [], sort, passPercentage, includeMissing } = {}) => {
  const params = new URLSearchParams();
  if (classId) params.append('class_id', classId);
  if (sectionId) params.append('section_id', sectionId);
  exams.filter(Boolean).forEach((name) => params.append('exam', name));
  if (sort) params.append('sort', sort);
  if (passPercentage !== undefined && passPercentage !== '') {
    params.append('pass_percentage', String(passPercentage));
  }
  if (includeMissing === false) params.append('include_missing', 'false');
  return params;
};

/** Flatten DRF errors ({field: ["msg"]}, {message}, {detail}) into one line. */
const flattenErrorPayload = (data) => {
  if (!data) return '';
  if (typeof data === 'string') return data;
  if (typeof data.message === 'string') return data.message;
  if (typeof data.detail === 'string') return data.detail;
  return Object.values(data)
    .flat()
    .filter((v) => typeof v === 'string')
    .join(' ');
};

export const formatMarksReportError = async (error, fallback = 'Something went wrong') => {
  const status = error?.response?.status;
  let data = error?.response?.data;
  // Blob downloads return the error body as a Blob.
  if (data instanceof Blob) {
    try {
      data = JSON.parse(await data.text());
    } catch {
      data = null;
    }
  }
  if (status === 403) {
    return flattenErrorPayload(data) || 'You do not have permission to view marks for this class.';
  }
  return flattenErrorPayload(data) || error?.message || fallback;
};

export const fetchMarksExams = async ({ classId, sectionId }, { signal } = {}) => {
  const response = await apiClient.get(`${BASE}exams/`, {
    params: buildParams({ classId, sectionId }),
    signal,
  });
  return response.data?.data || { exams: [], students_count: 0 };
};

export const fetchMarksReport = async (query, { signal } = {}) => {
  const response = await apiClient.get(BASE, { params: buildParams(query), signal });
  return response.data?.data || null;
};

const filenameFromDisposition = (header, fallback) => {
  const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(header || '');
  return match ? decodeURIComponent(match[1]) : fallback;
};

/** Download the server-generated, styled Excel workbook. */
export const downloadMarksExcel = async (query, { schoolName, fallbackName = 'Marks.xlsx' } = {}) => {
  const params = buildParams(query);
  params.append('export', 'xlsx');
  if (schoolName) params.append('school_name', schoolName);

  const response = await apiClient.get(BASE, { params, responseType: 'blob' });
  const filename = filenameFromDisposition(response.headers?.['content-disposition'], fallbackName);
  const url = URL.createObjectURL(response.data);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
};
