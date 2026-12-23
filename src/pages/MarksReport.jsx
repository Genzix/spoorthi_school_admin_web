import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import styled, { keyframes } from 'styled-components';
import { FiFileText, FiGrid, FiRefreshCw, FiSearch, FiX } from 'react-icons/fi';
import BrandSelect from '../components/BrandSelect';
import { useSchool } from '@/context/SchoolContext';
import { useClassSectionLookup } from '../hooks/useClassSectionLookup';
import { getSectionDisplayLabel, getSectionsForClass } from '../utils/employeeAssignments';
import {
  downloadMarksExcel,
  fetchMarksExams,
  fetchMarksReport,
  formatMarksReportError,
} from '../utils/marksReportApi';
import { downloadMarksPdf, formatReportDate } from '../utils/marksReportPdf';

const MOBILE = '768px';
const SUMMARY_TAB = '__summary__';
const STORAGE_KEY = 'marksReport.filters.v1';
const SORT_OPTIONS = [
  { value: 'rank', label: 'Sort by Rank' },
  { value: 'roll', label: 'Sort by Roll No' },
  { value: 'name', label: 'Sort by Name' },
  { value: 'admission', label: 'Sort by Adm No' },
];

const fmt = (value) => {
  if (value === null || value === undefined || value === '') return '-';
  const n = Number(value);
  if (Number.isNaN(n)) return String(value);
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '');
};

/** "1_Olympiad_Obj-III" → "1 Olympiad Obj-III" (display only; API keeps raw names). */
const prettyExam = (name = '') => name.replace(/_+/g, ' ').replace(/\s+/g, ' ').trim();

const isAbort = (error) => error?.name === 'CanceledError' || error?.code === 'ERR_CANCELED';

const loadSaved = () => {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
  } catch {
    return {};
  }
};

/* ------------------------------------------------------------------ */
/* Styles                                                              */
/* ------------------------------------------------------------------ */
const spin = keyframes`to { transform: rotate(360deg); }`;

const Page = styled.div`
  display: flex;
  flex-direction: column;
  gap: 1.6vh;
  width: 100%;
  box-sizing: border-box;
  padding-bottom: 24px;
  margin-top: 4vh;

  @media (max-width: ${MOBILE}) {
    gap: 14px;
    margin-top: 2vh;
  }
`;

const Card = styled.div`
  background: #ffffff;
  border-radius: 1.2vw;
  padding: 2.2vh 1.6vw;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.06);
  border: 1px solid #f0f0f0;
  box-sizing: border-box;
  min-width: 0;

  @media (max-width: ${MOBILE}) {
    border-radius: 14px;
    padding: 14px;
  }
`;

const TopRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 1.8vh;
`;

const PageTitle = styled.h1`
  margin: 0;
  font-family: 'Comfortaa', sans-serif;
  font-size: 1.3vw;
  font-weight: 700;
  color: #111;

  @media (max-width: ${MOBILE}) {
    font-size: 20px;
  }
`;

const Actions = styled.div`
  display: flex;
  gap: 0.6vw;

  @media (max-width: ${MOBILE}) {
    width: 100%;
    gap: 8px;
  }
`;

const Button = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  background: ${(p) => (p.$secondary ? '#f1f1f1' : 'var(--color-primary)')};
  color: ${(p) => (p.$secondary ? '#111' : 'var(--color-on-primary, #111111)')};
  border: none;
  border-radius: 999px;
  padding: 0 1.2vw;
  height: 40px;
  font-family: 'Roboto', sans-serif;
  font-size: 0.78vw;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.2s ease, opacity 0.2s ease;

  &:hover:not(:disabled) {
    background: ${(p) => (p.$secondary ? '#e5e5e5' : 'var(--color-secondary)')};
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  @media (max-width: ${MOBILE}) {
    flex: 1;
    font-size: 14px;
    padding: 0 14px;
  }
`;

const Toolbar = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr 2fr 1fr auto;
  gap: 0.7vw;
  align-items: end;

  @media (max-width: 1100px) {
    grid-template-columns: 1fr 1fr;
  }

  @media (max-width: ${MOBILE}) {
    grid-template-columns: 1fr;
    gap: 10px;
  }
`;

const Field = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;

  > span {
    font-family: 'Roboto', sans-serif;
    font-size: 0.68vw;
    font-weight: 500;
    color: #7a7a7a;
    padding-left: 4px;
  }

  /* BrandSelect toolbar trigger is white-bordered; give it an outline on white cards. */
  button[aria-haspopup='listbox'] {
    border-color: #e4e4e4;
    min-width: 0;
  }

  @media (max-width: 1100px) {
    grid-column: ${(p) => (p.$wide ? '1 / -1' : 'auto')};
  }

  @media (max-width: ${MOBILE}) {
    > span { font-size: 12px; }
  }
`;

const PassBox = styled.label`
  display: flex;
  align-items: center;
  gap: 4px;
  height: 5.5vh;
  min-height: 40px;
  padding: 0 14px;
  border: 1px solid #e4e4e4;
  border-radius: 999px;
  font-family: 'Roboto', sans-serif;
  font-size: 0.8vw;
  color: #555;
  box-sizing: border-box;

  input {
    width: 36px;
    border: none;
    outline: none;
    font: inherit;
    color: #111;
    text-align: right;
    background: transparent;
  }

  &:focus-within {
    border-color: var(--color-primary);
  }

  @media (max-width: ${MOBILE}) {
    font-size: 14px;
  }
`;

const MetaLine = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 1.4vh;
  font-family: 'Roboto', sans-serif;
  font-size: 0.75vw;
  color: #7a7a7a;

  @media (max-width: ${MOBILE}) {
    font-size: 12px;
  }
`;

const Toggle = styled.label`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  color: #444;
  user-select: none;

  input {
    accent-color: var(--color-primary);
    width: 15px;
    height: 15px;
  }
`;

const Empty = styled.div`
  text-align: center;
  padding: 6vh 1vw;
  font-family: 'Roboto', sans-serif;
  color: #8a8a8a;
  font-size: 0.85vw;

  b {
    display: block;
    color: #333;
    font-size: 1vw;
    margin-bottom: 6px;
  }

  @media (max-width: ${MOBILE}) {
    font-size: 13px;
    b { font-size: 15px; }
  }
`;

const ErrorBox = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  background: #fff1f1;
  color: #b42318;
  border: 1px solid #ffd2d2;
  border-radius: 12px;
  padding: 10px 14px;
  font-family: 'Roboto', sans-serif;
  font-size: 13px;
`;

const PreviewHead = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 1.4vh;
`;

const Tabs = styled.div`
  display: flex;
  gap: 6px;
  overflow-x: auto;
  min-width: 0;
  flex: 1;
  padding-bottom: 2px;
`;

const Tab = styled.button`
  flex-shrink: 0;
  border: 1px solid ${(p) => (p.$active ? 'var(--color-primary)' : '#ececec')};
  border-radius: 999px;
  padding: 6px 14px;
  font-family: 'Roboto', sans-serif;
  font-size: 0.74vw;
  cursor: pointer;
  background: ${(p) => (p.$active ? 'var(--color-primary)' : '#fff')};
  color: #111;
  font-weight: ${(p) => (p.$active ? 600 : 400)};

  @media (max-width: ${MOBILE}) {
    font-size: 13px;
  }
`;

const PreviewTitle = styled.div`
  font-family: 'Roboto', sans-serif;
  font-size: 0.95vw;
  font-weight: 600;
  color: #111;

  small {
    font-weight: 400;
    color: #888;
    margin-left: 8px;
    font-size: 0.75vw;
  }

  @media (max-width: ${MOBILE}) {
    font-size: 15px;
    small { font-size: 12px; }
  }
`;

const SearchBox = styled.label`
  display: flex;
  align-items: center;
  gap: 8px;
  height: 38px;
  padding: 0 12px;
  border: 1px solid #e4e4e4;
  border-radius: 999px;
  width: 16vw;
  min-width: 200px;
  box-sizing: border-box;
  color: #888;

  input {
    flex: 1;
    min-width: 0;
    border: none;
    outline: none;
    font-family: 'Roboto', sans-serif;
    font-size: 13px;
    background: transparent;
  }

  button {
    display: flex;
    border: none;
    background: none;
    cursor: pointer;
    color: #888;
    padding: 0;
  }

  &:focus-within {
    border-color: var(--color-primary);
  }

  @media (max-width: ${MOBILE}) {
    width: 100%;
  }
`;

const Stats = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 1.4vh;
`;

const Stat = styled.div`
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
  padding: 6px 12px;
  border-radius: 10px;
  background: #f6f7f9;
  font-family: 'Roboto', sans-serif;
  font-size: 0.74vw;
  color: #777;
  max-width: 100%;

  b {
    color: ${(p) => p.$color || '#111'};
    font-weight: 600;
    font-size: 0.82vw;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  @media (max-width: ${MOBILE}) {
    font-size: 12px;
    b { font-size: 13px; }
  }
`;

const TableWrap = styled.div`
  overflow: auto;
  max-height: 64vh;
  border: 1px solid #eee;
  border-radius: 12px;
`;

const Table = styled.table`
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  font-family: 'Roboto', sans-serif;
  font-size: 0.74vw;

  th, td {
    padding: 1vh 0.7vw;
    text-align: center;
    border-bottom: 1px solid #f2f2f2;
    white-space: nowrap;
  }

  th {
    position: sticky;
    top: 0;
    z-index: 2;
    background: #fafafa;
    color: #555;
    font-weight: 600;
    font-size: 0.7vw;
    border-bottom: 1px solid #e8e8e8;
  }

  th small {
    display: block;
    font-weight: 400;
    color: #999;
  }

  .name {
    text-align: left;
    position: sticky;
    left: 0;
    background: inherit;
  }

  th.name { z-index: 3; background: #fafafa; }
  td.name { z-index: 1; font-weight: 500; color: #111; }
  td.name small { display: block; font-weight: 400; color: #999; font-size: 0.64vw; }

  tbody tr { background: #fff; }
  tbody tr:hover { background: #fafbfd; }
  tbody tr.muted td { color: #b0b0b0; }

  .fail { color: #c62828; font-weight: 600; }
  .absent { color: #aaa; font-style: italic; }
  .total { font-weight: 600; color: #111; }

  @media (max-width: ${MOBILE}) {
    font-size: 12px;
    th { font-size: 11px; }
    th, td { padding: 8px 10px; }
    td.name small { font-size: 10px; }
  }
`;

const RankBadge = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 24px;
  height: 24px;
  padding: 0 6px;
  border-radius: 999px;
  font-weight: 600;
  box-sizing: border-box;
  background: ${(p) => ({ 1: '#ffe48a', 2: '#e3e8ef', 3: '#f3d9c3' }[p.$rank] || 'transparent')};
`;

const ResultPill = styled.span`
  display: inline-block;
  padding: 2px 10px;
  border-radius: 999px;
  font-size: 0.68vw;
  font-weight: 600;
  background: ${(p) => ({ Pass: '#e6f6ec', Fail: '#fdecec' }[p.$result] || '#f2f2f2')};
  color: ${(p) => ({ Pass: '#1e7a43', Fail: '#c62828' }[p.$result] || '#999')};

  @media (max-width: ${MOBILE}) {
    font-size: 11px;
  }
`;

const Spinner = styled(FiRefreshCw)`
  animation: ${spin} 0.9s linear infinite;
`;

const Toast = styled.div`
  position: fixed;
  right: 24px;
  bottom: 24px;
  z-index: 2000;
  background: ${(p) => (p.$error ? '#b42318' : '#1f2937')};
  color: #fff;
  padding: 12px 18px;
  border-radius: 10px;
  font-family: 'Roboto', sans-serif;
  font-size: 13px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.18);
`;

/* ------------------------------------------------------------------ */
/* Tables                                                              */
/* ------------------------------------------------------------------ */
const StudentCell = ({ row, showSection }) => (
  <td className="name">
    {row.name}
    <small>
      {[row.admission_no, row.roll_number && `Roll ${row.roll_number}`, showSection && row.section && `Sec ${row.section}`]
        .filter(Boolean)
        .join(' · ')}
    </small>
  </td>
);

const ExamTable = ({ exam, rows, showSection }) => (
  <TableWrap>
    <Table>
      <thead>
        <tr>
          <th>#</th>
          <th className="name">Student</th>
          {exam.subjects.map((s) => (
            <th key={s.name}>
              {s.name}
              <small>out of {fmt(s.max_marks)}</small>
            </th>
          ))}
          <th>
            Total<small>out of {fmt(exam.max_total)}</small>
          </th>
          <th>%</th>
          <th>Rank</th>
          <th>Result</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const missing = row.status === 'no_record';
          return (
            <tr key={row.student_id} className={missing ? 'muted' : ''}>
              <td>{row.s_no}</td>
              <StudentCell row={row} showSection={showSection} />
              {exam.subjects.map((s) => {
                const cell = row.marks?.[s.name];
                if (!cell) return <td key={s.name}>-</td>;
                if (cell.absent) return <td key={s.name} className="absent">AB</td>;
                return (
                  <td key={s.name} className={cell.passed ? '' : 'fail'}>
                    {fmt(cell.marks)}
                  </td>
                );
              })}
              <td className="total">{missing ? '-' : fmt(row.obtained)}</td>
              <td>{missing ? '-' : fmt(row.percentage)}</td>
              <td>{row.rank ? <RankBadge $rank={row.rank}>{row.rank}</RankBadge> : '-'}</td>
              <td>
                <ResultPill $result={row.result}>{missing ? 'No marks' : row.result}</ResultPill>
              </td>
            </tr>
          );
        })}
      </tbody>
    </Table>
  </TableWrap>
);

const SummaryTable = ({ summary, rows, showSection }) => (
  <TableWrap>
    <Table>
      <thead>
        <tr>
          <th>#</th>
          <th className="name">Student</th>
          {summary.exams.map((e) => (
            <th key={e.name} title={e.name}>
              {prettyExam(e.name)}
              <small>%</small>
            </th>
          ))}
          <th>Average %</th>
          <th>Rank</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((s, index) => (
          <tr key={s.student_id} className={s.exams_appeared ? '' : 'muted'}>
            <td>{index + 1}</td>
            <StudentCell row={s} showSection={showSection} />
            {summary.exams.map((e) => {
              const entry = s.exams?.[e.name];
              if (!entry || entry.status === 'no_record') return <td key={e.name}>-</td>;
              if (entry.status === 'absent') return <td key={e.name} className="absent">AB</td>;
              return <td key={e.name}>{fmt(entry.percentage)}</td>;
            })}
            <td className="total">{fmt(s.average_percentage)}</td>
            <td>{s.rank ? <RankBadge $rank={s.rank}>{s.rank}</RankBadge> : '-'}</td>
          </tr>
        ))}
      </tbody>
    </Table>
  </TableWrap>
);

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */
const MarksReport = () => {
  const { school } = useSchool();
  const schoolName = school?.legalName || school?.displayName || '';
  const { classes, sectionsByClass, loading: mastersLoading } = useClassSectionLookup();

  const saved = useRef(loadSaved()).current;
  const [classId, setClassId] = useState(saved.classId || '');
  const [sectionId, setSectionId] = useState(saved.sectionId || '');
  // null = not chosen yet (wait for exam list); [] = all exams.
  const [selectedExams, setSelectedExams] = useState(null);
  const [sort, setSort] = useState(saved.sort || 'rank');
  const [passInput, setPassInput] = useState(String(saved.passPercentage ?? 35));
  const [passPercentage, setPassPercentage] = useState(saved.passPercentage ?? 35);
  const [showMissing, setShowMissing] = useState(saved.showMissing ?? false);
  const pendingExams = useRef(saved.exams || null);

  const [examsData, setExamsData] = useState(null);
  const [examsLoading, setExamsLoading] = useState(false);
  const [report, setReport] = useState(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState('');
  const [search, setSearch] = useState('');
  const [downloading, setDownloading] = useState(null);
  const [toast, setToast] = useState(null);
  const [examsReload, setExamsReload] = useState(0);
  const [reportReload, setReportReload] = useState(0);

  const classSections = useMemo(
    () => getSectionsForClass(classId, sectionsByClass),
    [classId, sectionsByClass]
  );
  const exams = useMemo(() => examsData?.exams || [], [examsData]);

  // Drop a remembered class / section that no longer exists.
  useEffect(() => {
    if (mastersLoading) return;
    if (classId && !classes.some((c) => String(c.id) === String(classId))) {
      setClassId('');
      setSectionId('');
    } else if (sectionId && classId && !classSections.some((s) => String(s.id) === String(sectionId))) {
      setSectionId('');
    }
  }, [mastersLoading, classes, classSections, classId, sectionId]);

  // Remember filters between visits.
  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ classId, sectionId, exams: selectedExams, sort, passPercentage, showMissing })
      );
    } catch {
      /* storage full / disabled */
    }
  }, [classId, sectionId, selectedExams, sort, passPercentage, showMissing]);

  const toastTimer = useRef(null);
  const showToast = useCallback((message, isError = false) => {
    setToast({ message, isError });
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3500);
  }, []);
  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  // Debounce pass-mark typing.
  useEffect(() => {
    const timer = setTimeout(() => {
      const value = Number(passInput);
      if (passInput !== '' && !Number.isNaN(value) && value >= 0 && value <= 100) {
        setPassPercentage(value);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [passInput]);

  // Load the exams that have marks for this class / section.
  useEffect(() => {
    setSelectedExams(null);
    setReport(null);
    setExamsData(null);
    setError('');
    if (!classId) return undefined;

    const controller = new AbortController();
    setExamsLoading(true);
    fetchMarksExams({ classId, sectionId }, { signal: controller.signal })
      .then((data) => {
        setExamsData(data);
        const names = (data.exams || []).map((e) => e.name);
        // Restore a remembered selection once; otherwise default to the latest exam.
        const remembered = pendingExams.current;
        pendingExams.current = null;
        if (Array.isArray(remembered)) {
          const valid = remembered.filter((n) => names.includes(n));
          if (remembered.length === 0 || valid.length) {
            setSelectedExams(valid);
            return;
          }
        }
        setSelectedExams(names.length ? [names[0]] : []);
      })
      .catch(async (err) => {
        if (!isAbort(err)) setError(await formatMarksReportError(err, 'Could not load exams.'));
      })
      .finally(() => {
        if (!controller.signal.aborted) setExamsLoading(false);
      });
    return () => controller.abort();
  }, [classId, sectionId, examsReload]);

  const query = useMemo(
    () => ({
      classId,
      sectionId,
      exams: selectedExams || [],
      sort,
      passPercentage,
      includeMissing: showMissing,
    }),
    [classId, sectionId, selectedExams, sort, passPercentage, showMissing]
  );

  // Live preview.
  useEffect(() => {
    if (!classId || !exams.length || selectedExams === null) return undefined;
    const controller = new AbortController();
    setReportLoading(true);
    setError('');
    fetchMarksReport(query, { signal: controller.signal })
      .then(setReport)
      .catch(async (err) => {
        if (!isAbort(err)) setError(await formatMarksReportError(err, 'Could not load marks.'));
      })
      .finally(() => {
        if (!controller.signal.aborted) setReportLoading(false);
      });
    return () => controller.abort();
  }, [query, exams.length, classId, selectedExams, reportReload]);

  // Keep the active tab valid as the report changes.
  useEffect(() => {
    if (!report) return;
    const names = report.exams.map((e) => e.name);
    const validTabs = report.exams.length > 1 ? [SUMMARY_TAB, ...names] : names;
    if (!validTabs.includes(activeTab)) setActiveTab(validTabs[0] || '');
  }, [report, activeTab]);

  const handleExamsChange = (event) => {
    const next = event.target.value || [];
    // Selecting every exam is the same as "All exams".
    setSelectedExams(next.length === exams.length ? [] : next);
  };

  const handleExcel = async () => {
    setDownloading('xlsx');
    try {
      const filename = await downloadMarksExcel(query, { schoolName });
      showToast(`Downloaded ${filename}`);
    } catch (err) {
      showToast(await formatMarksReportError(err, 'Excel download failed.'), true);
    } finally {
      setDownloading(null);
    }
  };

  const handlePdf = () => {
    if (!report) return;
    setDownloading('pdf');
    setTimeout(() => {
      try {
        const filename = downloadMarksPdf(report, { schoolName });
        showToast(`Downloaded ${filename}`);
      } catch (err) {
        console.error('PDF generation failed', err);
        showToast('PDF generation failed.', true);
      } finally {
        setDownloading(null);
      }
    }, 30);
  };

  const showSection = !sectionId;
  const activeExam = report?.exams.find((e) => e.name === activeTab);
  const isSummary = activeTab === SUMMARY_TAB && report?.exams.length > 1;
  const canDownload = Boolean(report?.exams.length && !reportLoading && !downloading);

  const className = classes.find((c) => String(c.id) === String(classId))?.name || '';
  const sectionName = classSections.find((s) => String(s.id) === String(sectionId))?.name || '';
  const scopeText = className ? `${className}${sectionName ? ` - ${sectionName}` : ' · All sections'}` : '';

  const needle = search.trim().toLowerCase();
  const matches = (row) =>
    !needle ||
    [row.name, row.admission_no, row.roll_number].some((v) => String(v || '').toLowerCase().includes(needle));
  const examRows = useMemo(
    () => (activeExam ? activeExam.students.filter(matches) : []),
    [activeExam, needle] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const summaryRows = useMemo(
    () => (report ? report.summary.students.filter(matches) : []),
    [report, needle] // eslint-disable-line react-hooks/exhaustive-deps
  );

  const examOptions = exams.map((exam) => ({
    value: exam.name,
    label: `${prettyExam(exam.name)}  ·  ${formatReportDate(exam.last_date)}`,
  }));

  const renderStats = () => {
    if (isSummary) {
      const top = report.summary.students.find((s) => s.rank === 1);
      return (
        <Stats>
          <Stat>Exams <b>{report.summary.exams.length}</b></Stat>
          <Stat>Students <b>{report.summary.students.filter((s) => s.exams_appeared).length}</b></Stat>
          {top && <Stat>Overall topper <b title={top.name}>{top.name} · {fmt(top.average_percentage)}%</b></Stat>}
        </Stats>
      );
    }
    if (!activeExam) return null;
    const { stats } = activeExam;
    const totalStudents = examsData?.students_count ?? stats.total_students;
    return (
      <Stats>
        <Stat>Date <b>{formatReportDate(activeExam.date)}</b></Stat>
        <Stat>With marks <b>{stats.appeared + stats.absent} / {totalStudents}</b></Stat>
        <Stat $color="#1e7a43">Passed <b>{stats.passed}</b></Stat>
        <Stat $color="#c62828">Failed <b>{stats.failed}</b></Stat>
        <Stat>Class avg <b>{fmt(stats.average_percentage)}%</b></Stat>
        {stats.highest && (
          <Stat>Topper <b title={stats.highest.name}>{stats.highest.name} · {fmt(stats.highest.percentage)}%</b></Stat>
        )}
      </Stats>
    );
  };

  const renderBody = () => {
    if (!classId) {
      return (
        <Empty>
          <b>Select a class to get started</b>
          Choose a class and section above to see marks for every exam.
        </Empty>
      );
    }
    if (examsLoading) return <Empty><Spinner /></Empty>;
    if (examsData && !exams.length) {
      return (
        <Empty>
          <b>No marks yet</b>
          Nothing has been uploaded for {scopeText}.
        </Empty>
      );
    }
    if (!report) return <Empty><Spinner /></Empty>;

    const rowsShown = isSummary ? summaryRows.length : examRows.length;
    return (
      <>
        <PreviewHead>
          {report.exams.length > 1 ? (
            <Tabs>
              <Tab type="button" $active={isSummary} onClick={() => setActiveTab(SUMMARY_TAB)}>
                Summary
              </Tab>
              {report.exams.map((exam) => (
                <Tab
                  key={exam.name}
                  type="button"
                  title={exam.name}
                  $active={activeTab === exam.name}
                  onClick={() => setActiveTab(exam.name)}
                >
                  {prettyExam(exam.name)}
                </Tab>
              ))}
            </Tabs>
          ) : (
            <PreviewTitle>
              {activeExam ? prettyExam(activeExam.name) : ''}
              <small>{scopeText}</small>
              {reportLoading && <Spinner style={{ marginLeft: 8, verticalAlign: 'middle' }} />}
            </PreviewTitle>
          )}
          <SearchBox>
            <FiSearch />
            <input
              placeholder="Search name, adm no, roll"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            {search && (
              <button type="button" aria-label="Clear search" onClick={() => setSearch('')}>
                <FiX />
              </button>
            )}
          </SearchBox>
        </PreviewHead>

        {renderStats()}

        {rowsShown === 0 ? (
          <Empty>
            <b>No students found</b>
            {needle ? 'Try a different search.' : 'No student has marks for this exam.'}
          </Empty>
        ) : isSummary ? (
          <SummaryTable summary={report.summary} rows={summaryRows} showSection={showSection} />
        ) : (
          activeExam && <ExamTable exam={activeExam} rows={examRows} showSection={showSection} />
        )}
      </>
    );
  };

  return (
    <Page>
      <Card>
        <TopRow>
          <PageTitle>Marks</PageTitle>
          <Actions>
            <Button $secondary type="button" onClick={handleExcel} disabled={!canDownload}>
              {downloading === 'xlsx' ? <Spinner /> : <FiGrid />} Excel
            </Button>
            <Button type="button" onClick={handlePdf} disabled={!canDownload}>
              {downloading === 'pdf' ? <Spinner /> : <FiFileText />} PDF
            </Button>
          </Actions>
        </TopRow>

        <Toolbar>
          <Field>
            <span>Class</span>
            <BrandSelect
              aria-label="Class"
              placeholder={mastersLoading ? 'Loading…' : 'Select class'}
              value={String(classId)}
              onChange={(event) => {
                setClassId(event.target.value);
                setSectionId('');
              }}
              disabled={mastersLoading}
              options={classes.map((cls) => ({ value: String(cls.id), label: cls.name }))}
            />
          </Field>
          <Field>
            <span>Section</span>
            <BrandSelect
              aria-label="Section"
              placeholder={classId ? 'All sections' : 'Select class first'}
              value={String(sectionId)}
              onChange={(event) => setSectionId(event.target.value)}
              disabled={!classId}
              options={[
                { value: '', label: 'All sections' },
                ...classSections.map((section) => ({
                  value: String(section.id),
                  label: getSectionDisplayLabel(section, classSections),
                })),
              ]}
            />
          </Field>
          <Field $wide>
            <span>Exams{exams.length ? ` (${exams.length})` : ''}</span>
            <BrandSelect
              multiple
              aria-label="Exams"
              placeholder={!classId ? 'Select class first' : exams.length ? 'All exams' : 'No exams'}
              value={selectedExams || []}
              onChange={handleExamsChange}
              disabled={!exams.length}
              options={examOptions}
            />
          </Field>
          <Field>
            <span>Order</span>
            <BrandSelect
              aria-label="Sort order"
              value={sort}
              onChange={(event) => setSort(event.target.value)}
              options={SORT_OPTIONS}
            />
          </Field>
          <Field>
            <span>Pass mark</span>
            <PassBox title="Minimum % in each subject to pass">
              <input
                type="number"
                min="0"
                max="100"
                value={passInput}
                onChange={(event) => setPassInput(event.target.value)}
              />
              %
            </PassBox>
          </Field>
        </Toolbar>

        {classId && exams.length > 0 && (
          <MetaLine>
            <span>
              {selectedExams?.length === 0
                ? `All ${exams.length} exams — Excel/PDF include a summary plus one page per exam`
                : `${selectedExams?.length || 0} of ${exams.length} exams selected`}
              {' · '}
              {examsData?.students_count ?? 0} students in {scopeText}
            </span>
            <Toggle>
              <input
                type="checkbox"
                checked={showMissing}
                onChange={(event) => setShowMissing(event.target.checked)}
              />
              Include students without marks
            </Toggle>
          </MetaLine>
        )}
      </Card>

      {error && (
        <ErrorBox>
          <span>{error}</span>
          <Button $secondary type="button" onClick={() => (examsData ? setReportReload((k) => k + 1) : setExamsReload((k) => k + 1))}>
            Retry
          </Button>
        </ErrorBox>
      )}

      <Card>{renderBody()}</Card>

      {toast && <Toast $error={toast.isError}>{toast.message}</Toast>}
    </Page>
  );
};

export default MarksReport;
