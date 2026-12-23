import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import styled, { keyframes } from 'styled-components';
import { FiDownload, FiRefreshCw, FiSearch, FiX } from 'react-icons/fi';
import { Dialog, DialogActions, DialogContent, DialogTitle, Button } from '@mui/material';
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
/* Styles — mirror the Students / Attendance pages                     */
/* ------------------------------------------------------------------ */
const pulse = keyframes`
  0% { opacity: 0.6; }
  50% { opacity: 1; }
  100% { opacity: 0.6; }
`;
const spin = keyframes`to { transform: rotate(360deg); }`;

const Container = styled.div`
  background-color: #efefef;
  min-height: 100vh;
  width: 100%;
  box-sizing: border-box;
`;

const TopBar = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 15px;
  margin-top: 4vh;
  margin-bottom: 2.5vh;

  @media (max-width: ${MOBILE}) {
    margin-top: 0;
    margin-bottom: 12px;
    gap: 10px;
  }
`;

const ToolbarLeft = styled.div`
  display: flex;
  align-items: center;
  gap: 15px;
  flex-wrap: wrap;
  flex: 1;
  min-width: 0;

  @media (max-width: ${MOBILE}) {
    gap: 8px;
    > * { flex: 1 1 45%; }
  }
`;

const SearchBar = styled.div`
  display: flex;
  align-items: center;
  background: white;
  border-radius: 5vw;
  padding: 0 1rem;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.05);
  width: 100%;
  max-width: 280px;
  height: 5.5vh;
  min-height: 40px;
  box-sizing: border-box;

  input {
    border: none;
    outline: none;
    padding: 0.5rem;
    font-size: 0.9rem;
    width: 100%;
    background: transparent;
    font-family: 'Roboto', sans-serif;
  }

  button {
    display: flex;
    border: none;
    background: none;
    cursor: pointer;
    color: #888;
    padding: 0;
  }

  @media (max-width: ${MOBILE}) {
    max-width: none;
    flex-basis: 100% !important;
    border-radius: 10px;
  }
`;

const ExamSelectWrap = styled.div`
  min-width: 14vw;
  max-width: 22vw;

  @media (max-width: ${MOBILE}) {
    max-width: none;
  }
`;

const CircleIconButton = styled.button`
  width: 5.5vh;
  height: 5.5vh;
  min-width: 40px;
  min-height: 40px;
  flex-shrink: 0;
  border-radius: 50%;
  border: none;
  background-color: var(--color-primary);
  color: var(--color-on-primary, #111);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background-color 0.2s;

  &:hover:not(:disabled) {
    background-color: var(--color-secondary);
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`;

const InfoRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 2vh;
`;

const ExamTabs = styled.div`
  display: flex;
  gap: 10px;
  overflow-x: auto;
  min-width: 0;
  padding-bottom: 2px;
`;

const ExamTab = styled.button`
  flex-shrink: 0;
  padding: 1vh 1.2vw;
  border-radius: 5vw;
  border: none;
  background: ${(p) => (p.$active ? 'var(--color-primary)' : '#ffffff')};
  color: #000;
  font-family: 'Roboto', sans-serif;
  font-size: 0.8vw;
  letter-spacing: 0.5px;
  cursor: pointer;
  transition: background 0.2s;

  &:hover {
    background: ${(p) => (p.$active ? 'var(--color-primary)' : 'var(--color-primary-light)')};
  }

  @media (max-width: ${MOBILE}) {
    font-size: 13px;
    padding: 8px 14px;
  }
`;

const Summary = styled.div`
  font-family: 'Roboto', sans-serif;
  font-size: 0.8vw;
  letter-spacing: 0.5px;
  color: #555;

  b {
    color: #000;
    font-weight: 500;
  }

  .pass { color: #1e7a43; }
  .fail { color: #d00000; }

  @media (max-width: ${MOBILE}) {
    font-size: 12px;
    line-height: 1.6;
  }
`;

const TableContainer = styled.div`
  background: #efefef;
  overflow-x: auto;

  &::-webkit-scrollbar { height: 8px; }
  &::-webkit-scrollbar-track { background: #f1f1f1; border-radius: 4px; }
  &::-webkit-scrollbar-thumb { background: var(--color-primary); border-radius: 4px; }
`;

const Table = styled.table`
  min-width: 100%;
  width: 100%;
  border-collapse: collapse;
`;

const Th = styled.th`
  background: #efefef;
  padding: 1.8vh 0.6vw;
  text-align: ${(p) => (p.$left ? 'left' : 'center')};
  font-family: 'Roboto', sans-serif;
  font-size: 0.8vw;
  letter-spacing: 0.7px;
  font-weight: 400;
  color: #000;
  border-bottom: 1px solid #a7a7a7;
  white-space: nowrap;
  ${(p) => p.$left && 'padding-left: 16px;'}

  small {
    display: block;
    color: #777;
    font-size: 0.65vw;
  }

  @media (max-width: ${MOBILE}) {
    font-size: 12px;
    small { font-size: 10px; }
  }
`;

const Tr = styled.tr`
  border-bottom: 1px solid #a7a7a7;
  transition: background-color 0.2s;

  &:hover {
    background-color: var(--color-row-hover);
  }

  &:last-child {
    border-bottom: none;
  }
`;

const Td = styled.td`
  padding: 1.6vh 0.6vw;
  text-align: ${(p) => (p.$left ? 'left' : 'center')};
  color: ${(p) => p.$color || '#000'};
  font-family: 'Roboto', sans-serif;
  font-size: 0.8vw;
  letter-spacing: 0.7px;
  font-weight: ${(p) => (p.$bold ? 500 : 400)};
  font-style: ${(p) => (p.$italic ? 'italic' : 'normal')};
  vertical-align: middle;
  white-space: nowrap;
  ${(p) => p.$left && 'padding-left: 16px;'}

  @media (max-width: ${MOBILE}) {
    font-size: 12px;
    padding: 10px 8px;
  }
`;

const StudentInfo = styled.div`
  display: flex;
  align-items: center;
  gap: 0.8vw;
  min-width: 0;
`;

const Avatar = styled.div`
  width: 5.2vh;
  height: 5.2vh;
  min-width: 34px;
  min-height: 34px;
  border-radius: 0.7vw;
  background-color: var(--color-primary);
  color: var(--color-on-primary, #111111);
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: 'Comfortaa', sans-serif;
  font-size: 1vw;
  font-weight: 700;
  flex-shrink: 0;

  @media (max-width: ${MOBILE}) {
    border-radius: 8px;
    font-size: 14px;
  }
`;

const StudentText = styled.div`
  display: flex;
  flex-direction: column;
  min-width: 0;

  span {
    color: #777;
    font-size: 0.7vw;
  }

  @media (max-width: ${MOBILE}) {
    span { font-size: 11px; }
  }
`;

const StatusBadge = styled.span`
  padding: 0.8vh 0.8vw;
  border-radius: 1vw;
  background: ${(p) => ({ Pass: '#BEFFB6', Fail: '#FEA592' }[p.$status] || '#E0E0E0')};
  color: #000;
  font-family: 'Roboto', sans-serif;
  font-size: 0.75vw;
  letter-spacing: 0.5px;
  display: inline-block;

  @media (max-width: ${MOBILE}) {
    font-size: 11px;
    padding: 4px 10px;
    border-radius: 10px;
  }
`;

const SkeletonRow = styled.div`
  width: 100%;
  height: 64px;
  background: linear-gradient(90deg, #f0f0f0 25%, #e0e0e0 50%, #f0f0f0 75%);
  background-size: 200% 100%;
  animation: ${pulse} 1.5s ease-in-out infinite;
  margin-bottom: 10px;
  border-radius: 8px;
`;

const EmptyState = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 48px 24px 96px;
  text-align: center;
  font-family: 'Comfortaa', sans-serif;
  font-weight: 700;
  font-size: 1.05rem;
  color: #333;

  p {
    margin: 0;
    font-family: 'Roboto', sans-serif;
    font-weight: 400;
    font-size: 0.95rem;
    color: #666;
  }
`;

const ErrorMessage = styled.div`
  padding: 16px 20px;
  background-color: #fea592;
  color: white;
  border-radius: 8px;
  margin-bottom: 2vh;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  font-family: 'Roboto', sans-serif;
`;

const RetryButton = styled.button`
  padding: 8px 16px;
  background-color: white;
  color: #ff6745;
  border: none;
  border-radius: 20px;
  cursor: pointer;
  font-weight: 500;
  display: flex;
  align-items: center;
  gap: 8px;
`;

const Spin = styled(FiRefreshCw)`
  animation: ${spin} 0.9s linear infinite;
`;

/* Download dialog — same look as the Attendance export dialog. */
const ExportDialog = styled(Dialog)`
  .MuiDialog-paper {
    border-radius: 12px;
    padding: 12px;
  }
`;

const DialogLabel = styled.div`
  font-family: 'Roboto', sans-serif;
  font-size: 0.9rem;
  color: #555;
  margin: 4px 0 10px;
`;

const ExportOptions = styled.div`
  display: flex;
  gap: 12px;
  margin-bottom: 22px;
`;

const ExportOption = styled.button`
  padding: 10px 22px;
  background-color: ${(p) => (p.$active ? 'var(--color-primary)' : '#f5f5f5')};
  color: ${(p) => (p.$active ? 'var(--color-on-primary, #111)' : '#333')};
  border: none;
  border-radius: 8px;
  cursor: pointer;
  font-weight: 500;
  font-family: 'Roboto', sans-serif;

  &:hover {
    background-color: ${(p) => (p.$active ? 'var(--color-secondary)' : '#e0e0e0')};
  }
`;

const OptionRow = styled.label`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 0;
  border-top: 1px solid #eee;
  font-family: 'Roboto', sans-serif;
  font-size: 0.9rem;
  color: #333;
  cursor: pointer;

  small {
    display: block;
    color: #888;
    font-size: 0.78rem;
    margin-top: 2px;
  }

  input[type='number'] {
    width: 64px;
    padding: 6px 8px;
    border: 1px solid #ddd;
    border-radius: 6px;
    font: inherit;
    text-align: right;
  }

  input[type='checkbox'] {
    width: 18px;
    height: 18px;
    accent-color: var(--color-primary);
  }
`;

/* ------------------------------------------------------------------ */
/* Table rows                                                          */
/* ------------------------------------------------------------------ */
const StudentCell = ({ row, showSection }) => (
  <Td $left>
    <StudentInfo>
      <Avatar>{(row.name || '?').charAt(0).toUpperCase()}</Avatar>
      <StudentText>
        {row.name}
        <span>
          {[row.admission_no, row.roll_number && `Roll ${row.roll_number}`, showSection && row.section && `Sec ${row.section}`]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </StudentText>
    </StudentInfo>
  </Td>
);

const ExamTable = ({ exam, rows, showSection }) => (
  <TableContainer>
    <Table>
      <thead>
        <tr>
          <Th $left>Student</Th>
          {exam.subjects.map((s) => (
            <Th key={s.name}>
              {s.name}
              <small>/ {fmt(s.max_marks)}</small>
            </Th>
          ))}
          <Th>
            Total<small>/ {fmt(exam.max_total)}</small>
          </Th>
          <Th>%</Th>
          <Th>Rank</Th>
          <Th>Result</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const missing = row.status === 'no_record';
          return (
            <Tr key={row.student_id}>
              <StudentCell row={row} showSection={showSection} />
              {exam.subjects.map((s) => {
                const cell = row.marks?.[s.name];
                if (!cell) return <Td key={s.name} $color="#999">-</Td>;
                if (cell.absent) return <Td key={s.name} $color="#999" $italic>AB</Td>;
                return (
                  <Td key={s.name} $color={cell.passed ? '#000' : '#d00000'} $bold={!cell.passed}>
                    {fmt(cell.marks)}
                  </Td>
                );
              })}
              <Td $bold>{missing ? '-' : fmt(row.obtained)}</Td>
              <Td>{missing ? '-' : fmt(row.percentage)}</Td>
              <Td $bold={row.rank && row.rank <= 3}>{row.rank ?? '-'}</Td>
              <Td>
                <StatusBadge $status={row.result}>{missing ? 'No marks' : row.result}</StatusBadge>
              </Td>
            </Tr>
          );
        })}
      </tbody>
    </Table>
  </TableContainer>
);

const SummaryTable = ({ summary, rows, showSection }) => (
  <TableContainer>
    <Table>
      <thead>
        <tr>
          <Th $left>Student</Th>
          {summary.exams.map((e) => (
            <Th key={e.name} title={e.name}>
              {prettyExam(e.name)}
              <small>%</small>
            </Th>
          ))}
          <Th>Average %</Th>
          <Th>Rank</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((s) => (
          <Tr key={s.student_id}>
            <StudentCell row={s} showSection={showSection} />
            {summary.exams.map((e) => {
              const entry = s.exams?.[e.name];
              if (!entry || entry.status === 'no_record') return <Td key={e.name} $color="#999">-</Td>;
              if (entry.status === 'absent') return <Td key={e.name} $color="#999" $italic>AB</Td>;
              return <Td key={e.name}>{fmt(entry.percentage)}</Td>;
            })}
            <Td $bold>{fmt(s.average_percentage)}</Td>
            <Td $bold={s.rank && s.rank <= 3}>{s.rank ?? '-'}</Td>
          </Tr>
        ))}
      </tbody>
    </Table>
  </TableContainer>
);

const LoadingRows = () => (
  <div>
    {[...Array(6)].map((_, i) => (
      <SkeletonRow key={i} />
    ))}
  </div>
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
  const [examsReload, setExamsReload] = useState(0);
  const [reportReload, setReportReload] = useState(0);

  // Download dialog
  const [dialogOpen, setDialogOpen] = useState(false);
  const [exportType, setExportType] = useState('excel');
  const [passInput, setPassInput] = useState(String(saved.passPercentage ?? 35));
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState('');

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
      /* storage disabled */
    }
  }, [classId, sectionId, selectedExams, sort, passPercentage, showMissing]);

  // Exams that have marks for this class / section.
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
        // Restore the remembered selection once; otherwise default to the latest exam.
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
    setSelectedExams(next.length === exams.length ? [] : next);
  };

  const openDialog = () => {
    setPassInput(String(passPercentage));
    setDownloadError('');
    setDialogOpen(true);
  };

  const handlePassBlur = () => {
    const value = Number(passInput);
    if (passInput !== '' && !Number.isNaN(value) && value >= 0 && value <= 100) {
      setPassPercentage(value);
    } else {
      setPassInput(String(passPercentage));
    }
  };

  const handleDownload = useCallback(async () => {
    const value = Number(passInput);
    if (passInput === '' || Number.isNaN(value) || value < 0 || value > 100) {
      setDownloadError('Pass mark must be between 0 and 100.');
      return;
    }
    setDownloading(true);
    setDownloadError('');
    const downloadQuery = { ...query, passPercentage: value };
    setPassPercentage(value);
    try {
      if (exportType === 'excel') {
        await downloadMarksExcel(downloadQuery, { schoolName });
      } else {
        // Build the PDF from fresh data so it always matches the chosen options.
        const data = await fetchMarksReport(downloadQuery);
        downloadMarksPdf(data, { schoolName });
      }
      setDialogOpen(false);
    } catch (err) {
      console.error('Marks download failed', err);
      setDownloadError(await formatMarksReportError(err, 'Download failed. Please try again.'));
    } finally {
      setDownloading(false);
    }
  }, [exportType, passInput, query, schoolName]);

  const showSection = !sectionId;
  const activeExam = report?.exams.find((e) => e.name === activeTab);
  const isSummary = activeTab === SUMMARY_TAB && report?.exams.length > 1;
  const canDownload = Boolean(report?.exams.length);

  const className = classes.find((c) => String(c.id) === String(classId))?.name || '';
  const sectionName = classSections.find((s) => String(s.id) === String(sectionId))?.name || '';
  const scopeText = className ? `${className}${sectionName ? ` - ${sectionName}` : ' (all sections)'}` : '';

  const needle = search.trim().toLowerCase();
  const examRows = useMemo(() => {
    const list = activeExam?.students || [];
    if (!needle) return list;
    return list.filter((r) =>
      [r.name, r.admission_no, r.roll_number].some((v) => String(v || '').toLowerCase().includes(needle))
    );
  }, [activeExam, needle]);
  const summaryRows = useMemo(() => {
    const list = report?.summary.students || [];
    if (!needle) return list;
    return list.filter((r) =>
      [r.name, r.admission_no, r.roll_number].some((v) => String(v || '').toLowerCase().includes(needle))
    );
  }, [report, needle]);

  const examOptions = exams.map((exam) => ({
    value: exam.name,
    label: `${prettyExam(exam.name)} · ${formatReportDate(exam.last_date)}`,
  }));

  const renderSummaryLine = () => {
    if (!report) return null;
    if (isSummary) {
      const top = report.summary.students.find((s) => s.rank === 1);
      return (
        <Summary>
          <b>{report.summary.exams.length} exams</b> · {scopeText}
          {top && (
            <>
              {' '}· Overall topper <b>{top.name}</b> ({fmt(top.average_percentage)}%)
            </>
          )}
        </Summary>
      );
    }
    if (!activeExam) return null;
    const { stats } = activeExam;
    return (
      <Summary>
        <b>{prettyExam(activeExam.name)}</b> · {formatReportDate(activeExam.date)} · {scopeText} ·{' '}
        <b>{stats.appeared + stats.absent}</b>/{examsData?.students_count ?? stats.total_students} with marks ·{' '}
        <b className="pass">{stats.passed} passed</b> · <b className="fail">{stats.failed} failed</b> · Avg{' '}
        <b>{fmt(stats.average_percentage)}%</b>
        {stats.highest && (
          <>
            {' '}· Topper <b>{stats.highest.name}</b>
          </>
        )}
      </Summary>
    );
  };

  const renderContent = () => {
    if (!classId) {
      return (
        <EmptyState>
          Select a class
          <p>Choose a class and section to view marks.</p>
        </EmptyState>
      );
    }
    if (examsLoading || (exams.length && !report)) return <LoadingRows />;
    if (examsData && !exams.length) {
      return (
        <EmptyState>
          No marks found
          <p>No marks have been uploaded for {scopeText} yet.</p>
        </EmptyState>
      );
    }
    if (!report) return null;
    if (reportLoading) return <LoadingRows />;

    const rowsShown = isSummary ? summaryRows.length : examRows.length;
    if (!rowsShown) {
      return (
        <EmptyState>
          No students found
          <p>{needle ? 'Try a different search.' : 'No student has marks for this exam.'}</p>
        </EmptyState>
      );
    }
    return isSummary ? (
      <SummaryTable summary={report.summary} rows={summaryRows} showSection={showSection} />
    ) : (
      activeExam && <ExamTable exam={activeExam} rows={examRows} showSection={showSection} />
    );
  };

  return (
    <Container>
      <TopBar>
        <ToolbarLeft>
          <SearchBar>
            <FiSearch />
            <input
              type="search"
              placeholder="Search students"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              autoComplete="off"
            />
            {search && (
              <button type="button" aria-label="Clear search" onClick={() => setSearch('')}>
                <FiX />
              </button>
            )}
          </SearchBar>
          <BrandSelect
            aria-label="Class"
            placeholder={mastersLoading ? 'Loading…' : 'Select Class'}
            value={String(classId)}
            onChange={(event) => {
              setClassId(event.target.value);
              setSectionId('');
            }}
            disabled={mastersLoading}
            options={classes.map((cls) => ({ value: String(cls.id), label: cls.name }))}
          />
          <BrandSelect
            aria-label="Section"
            placeholder="All Sections"
            value={String(sectionId)}
            onChange={(event) => setSectionId(event.target.value)}
            disabled={!classId}
            options={[
              { value: '', label: 'All Sections' },
              ...classSections.map((section) => ({
                value: String(section.id),
                label: getSectionDisplayLabel(section, classSections),
              })),
            ]}
          />
          <ExamSelectWrap>
            <BrandSelect
              multiple
              aria-label="Exams"
              placeholder={exams.length ? 'All Exams' : 'Select Exam'}
              value={selectedExams || []}
              onChange={handleExamsChange}
              disabled={!exams.length}
              options={examOptions}
            />
          </ExamSelectWrap>
          <BrandSelect
            aria-label="Sort order"
            value={sort}
            onChange={(event) => setSort(event.target.value)}
            options={SORT_OPTIONS}
          />
        </ToolbarLeft>
        <CircleIconButton
          type="button"
          onClick={openDialog}
          disabled={!canDownload}
          title="Download marks"
          aria-label="Download marks"
        >
          <FiDownload size={20} strokeWidth={1.3} />
        </CircleIconButton>
      </TopBar>

      {error && (
        <ErrorMessage>
          <FiX size={20} />
          {error}
          <RetryButton
            type="button"
            onClick={() => (examsData ? setReportReload((k) => k + 1) : setExamsReload((k) => k + 1))}
          >
            <FiRefreshCw size={16} /> Retry
          </RetryButton>
        </ErrorMessage>
      )}

      {report && (
        <InfoRow>
          {report.exams.length > 1 ? (
            <ExamTabs>
              <ExamTab type="button" $active={isSummary} onClick={() => setActiveTab(SUMMARY_TAB)}>
                Summary
              </ExamTab>
              {report.exams.map((exam) => (
                <ExamTab
                  key={exam.name}
                  type="button"
                  title={exam.name}
                  $active={activeTab === exam.name}
                  onClick={() => setActiveTab(exam.name)}
                >
                  {prettyExam(exam.name)}
                </ExamTab>
              ))}
            </ExamTabs>
          ) : (
            renderSummaryLine()
          )}
        </InfoRow>
      )}
      {report && report.exams.length > 1 && <InfoRow>{renderSummaryLine()}</InfoRow>}

      {renderContent()}

      <ExportDialog open={dialogOpen} onClose={() => !downloading && setDialogOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontFamily: 'Roboto, sans-serif', fontSize: '1.2rem', color: '#333' }}>
          Download Marks
        </DialogTitle>
        <DialogContent>
          <DialogLabel>
            {scopeText} ·{' '}
            {selectedExams?.length
              ? selectedExams.length === 1
                ? prettyExam(selectedExams[0])
                : `${selectedExams.length} exams`
              : `All ${exams.length} exams`}
          </DialogLabel>
          <ExportOptions>
            <ExportOption type="button" $active={exportType === 'excel'} onClick={() => setExportType('excel')}>
              Excel
            </ExportOption>
            <ExportOption type="button" $active={exportType === 'pdf'} onClick={() => setExportType('pdf')}>
              PDF
            </ExportOption>
          </ExportOptions>
          <OptionRow>
            <div>
              Pass mark (%)
              <small>Minimum in each subject to pass</small>
            </div>
            <input
              type="number"
              min="0"
              max="100"
              value={passInput}
              onChange={(event) => setPassInput(event.target.value)}
              onBlur={handlePassBlur}
            />
          </OptionRow>
          <OptionRow>
            <div>
              Include students without marks
              <small>List every student in the section</small>
            </div>
            <input
              type="checkbox"
              checked={showMissing}
              onChange={(event) => setShowMissing(event.target.checked)}
            />
          </OptionRow>
          {downloadError && <DialogLabel style={{ color: '#d00000' }}>{downloadError}</DialogLabel>}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)} disabled={downloading}>
            Cancel
          </Button>
          <Button
            onClick={handleDownload}
            variant="contained"
            disabled={downloading}
            startIcon={downloading ? <Spin size={16} /> : <FiDownload size={16} />}
            sx={{
              backgroundColor: 'var(--color-primary)',
              color: 'var(--color-on-primary, #111)',
              boxShadow: 'none',
              '&:hover': { backgroundColor: 'var(--color-secondary)', boxShadow: 'none' },
            }}
          >
            {downloading ? 'Preparing…' : 'Download'}
          </Button>
        </DialogActions>
      </ExportDialog>
    </Container>
  );
};

export default MarksReport;
