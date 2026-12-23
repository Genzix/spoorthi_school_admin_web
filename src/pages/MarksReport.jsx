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
const ALL_EXAMS = '__all__';
const STORAGE_KEY = 'marksReport.filters.v2';
const SORT_OPTIONS = [
  { value: 'rank', label: 'Sort: Rank' },
  { value: 'roll', label: 'Sort: Roll No' },
  { value: 'name', label: 'Sort: Name' },
  { value: 'admission', label: 'Sort: Adm No' },
];

const fmt = (value) => {
  if (value === null || value === undefined || value === '') return '-';
  const n = Number(value);
  if (Number.isNaN(n)) return String(value);
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '');
};

/** "1_Olympiad_Obj-III" → "1 Olympiad Obj-III" (display only; API keeps raw names). */
const prettyExam = (name = '') => name.replace(/_+/g, ' ').replace(/\s+/g, ' ').trim();

const shortDate = (value) => {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? String(value)
    : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
};

/** Colour band for a percentage, relative to the pass mark. */
const band = (pct, pass) => {
  if (pct === null || pct === undefined) return 'none';
  if (pct < pass) return 'low';
  if (pct >= 75) return 'high';
  return 'mid';
};

const isAbort = (error) => error?.name === 'CanceledError' || error?.code === 'ERR_CANCELED';

const loadSaved = () => {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
  } catch {
    return {};
  }
};

const matchesSearch = (row, needle) =>
  !needle ||
  [row.name, row.admission_no, row.roll_number].some((v) => String(v || '').toLowerCase().includes(needle));

/* ------------------------------------------------------------------ */
/* Styles — follow the Students / Attendance look, tightened up        */
/* ------------------------------------------------------------------ */
const pulse = keyframes`
  0% { opacity: 0.6; }
  50% { opacity: 1; }
  100% { opacity: 0.6; }
`;
const spin = keyframes`to { transform: rotate(360deg); }`;

const Container = styled.div`
  background-color: #efefef;
  width: 100%;
  box-sizing: border-box;
  padding-bottom: 24px;
`;

const TopBar = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 4vh;
  margin-bottom: 2vh;

  @media (max-width: 1100px) {
    flex-wrap: wrap;
  }

  @media (max-width: ${MOBILE}) {
    margin-top: 0;
    gap: 8px;
  }
`;

const Filters = styled.div`
  display: grid;
  grid-template-columns: minmax(180px, 1.3fr) minmax(110px, 0.8fr) minmax(120px, 0.8fr) minmax(200px, 1.8fr) minmax(130px, 0.9fr);
  gap: 12px;
  flex: 1;
  min-width: 0;

  /* Make every BrandSelect fill its grid cell so the row lines up evenly. */
  > div {
    width: 100%;
    min-width: 0;
  }

  @media (max-width: 1100px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    > :first-child { grid-column: 1 / -1; }
  }

  @media (max-width: ${MOBILE}) {
    gap: 8px;
  }
`;

const SearchBar = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  background: white;
  border-radius: 5vw;
  padding: 0 14px;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.05);
  height: 5.5vh;
  min-height: 40px;
  box-sizing: border-box;
  color: #888;

  input {
    border: none;
    outline: none;
    font-size: 0.85rem;
    width: 100%;
    min-width: 0;
    background: transparent;
    font-family: 'Roboto', sans-serif;
    color: #111;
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
    box-shadow: 0 0 0 2px var(--color-primary-soft);
  }

  @media (max-width: ${MOBILE}) {
    border-radius: 10px;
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
  transition: background-color 0.2s, transform 0.15s;

  &:hover:not(:disabled) {
    background-color: var(--color-secondary);
  }

  &:active:not(:disabled) {
    transform: scale(0.95);
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`;

const StatsRow = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 1.6vh;
`;

const Chip = styled.div`
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
  background: #fff;
  border-radius: 999px;
  padding: 7px 14px;
  font-family: 'Roboto', sans-serif;
  font-size: 0.75vw;
  color: #666;
  letter-spacing: 0.3px;
  max-width: 100%;

  b {
    color: ${(p) => p.$color || '#111'};
    font-weight: 500;
    font-size: 0.82vw;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  @media (max-width: ${MOBILE}) {
    font-size: 11px;
    padding: 6px 10px;
    b { font-size: 12px; }
  }
`;

const ChipTitle = styled(Chip)`
  background: transparent;
  padding-left: 2px;
  color: #111;
  font-weight: 500;
  font-size: 0.9vw;

  @media (max-width: ${MOBILE}) {
    font-size: 14px;
    width: 100%;
  }
`;

const TableScroll = styled.div`
  overflow: auto;
  max-height: calc(100vh - 30vh);
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.04);

  &::-webkit-scrollbar { height: 8px; width: 8px; }
  &::-webkit-scrollbar-track { background: transparent; }
  &::-webkit-scrollbar-thumb { background: #d6d6d6; border-radius: 4px; }
  &::-webkit-scrollbar-thumb:hover { background: var(--color-primary); }

  @media (max-width: ${MOBILE}) {
    max-height: none;
  }
`;

const Table = styled.table`
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  font-family: 'Roboto', sans-serif;
  font-size: 0.78vw;
  letter-spacing: 0.4px;

  th, td {
    padding: 1.1vh 0.8vw;
    text-align: center;
    border-bottom: 1px solid #eeeeee;
    white-space: nowrap;
    background: #fff;
  }

  thead th {
    position: sticky;
    top: 0;
    z-index: 2;
    background: #f7f7f7;
    color: #444;
    font-weight: 500;
    font-size: 0.72vw;
    vertical-align: bottom;
    border-bottom: 1px solid #e2e2e2;
  }

  /* Sticky student column */
  .student {
    position: sticky;
    left: 0;
    z-index: 1;
    text-align: left;
    padding-left: 1vw;
    min-width: 15vw;
    box-shadow: 1px 0 0 #eeeeee;
  }
  thead .student { z-index: 3; }

  tbody tr:hover td { background: var(--color-row-hover); }
  tbody tr:last-child td { border-bottom: none; }

  .muted { color: #b5b5b5; }
  .fail { color: #d00000; font-weight: 500; }
  .absent { color: #a0a0a0; font-style: italic; }
  .strong { font-weight: 600; color: #111; }

  @media (max-width: ${MOBILE}) {
    font-size: 12px;
    th, td { padding: 9px 10px; }
    thead th { font-size: 11px; }
    .student { min-width: 160px; }
  }
`;

const ExamHead = styled.button`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  margin: 0 auto;
  width: 7.5vw;
  min-width: 96px;
  border: none;
  background: none;
  padding: 0;
  font: inherit;
  color: inherit;
  cursor: pointer;
  white-space: normal;

  span {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    line-height: 1.3;
  }

  small {
    color: #999;
    font-weight: 400;
    font-size: 0.62vw;
  }

  &:hover span {
    color: #000;
    text-decoration: underline;
    text-decoration-color: var(--color-primary);
    text-underline-offset: 3px;
  }

  @media (max-width: ${MOBILE}) {
    small { font-size: 10px; }
  }
`;

const SubHead = styled.small`
  display: block;
  color: #999;
  font-weight: 400;
  font-size: 0.62vw;

  @media (max-width: ${MOBILE}) {
    font-size: 10px;
  }
`;

const StudentInfo = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
`;

const Avatar = styled.div`
  width: 32px;
  height: 32px;
  border-radius: 8px;
  background-color: var(--color-primary);
  color: var(--color-on-primary, #111111);
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: 'Comfortaa', sans-serif;
  font-size: 13px;
  font-weight: 700;
  flex-shrink: 0;
`;

const StudentText = styled.div`
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.3;
  color: #111;

  span {
    color: #8a8a8a;
    font-size: 0.66vw;
  }

  @media (max-width: ${MOBILE}) {
    span { font-size: 10.5px; }
  }
`;

const Pct = styled.span`
  display: inline-block;
  min-width: 44px;
  padding: 3px 8px;
  border-radius: 6px;
  font-weight: 500;
  background: ${(p) => ({ high: '#E7F7EC', mid: '#FFF6DB', low: '#FDECEA' }[p.$band] || 'transparent')};
  color: ${(p) => ({ high: '#1E7A43', mid: '#8A6100', low: '#C62828' }[p.$band] || '#b5b5b5')};
`;

const RankBadge = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 26px;
  height: 26px;
  padding: 0 6px;
  border-radius: 999px;
  box-sizing: border-box;
  font-weight: 600;
  background: ${(p) => ({ 1: '#FFE48A', 2: '#E6EAF0', 3: '#F4DCC6' }[p.$rank] || 'transparent')};
`;

const StatusBadge = styled.span`
  padding: 4px 12px;
  border-radius: 999px;
  background: ${(p) => ({ Pass: '#BEFFB6', Fail: '#FEA592' }[p.$status] || '#EAEAEA')};
  color: #000;
  font-size: 0.72vw;
  letter-spacing: 0.4px;
  display: inline-block;

  @media (max-width: ${MOBILE}) {
    font-size: 11px;
  }
`;

const SkeletonRow = styled.div`
  width: 100%;
  height: 52px;
  background: linear-gradient(90deg, #f0f0f0 25%, #e0e0e0 50%, #f0f0f0 75%);
  background-size: 200% 100%;
  animation: ${pulse} 1.5s ease-in-out infinite;
  margin-bottom: 8px;
  border-radius: 8px;
`;

const EmptyState = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 64px 24px 96px;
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
  padding: 14px 20px;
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
  margin: 4px 0 14px;
`;

const ExportOptions = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
  margin-bottom: 18px;
`;

const ExportOption = styled.button`
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  padding: 12px 14px;
  background-color: ${(p) => (p.$active ? 'var(--color-primary-light)' : '#f7f7f7')};
  border: 1.5px solid ${(p) => (p.$active ? 'var(--color-primary)' : 'transparent')};
  color: #111;
  border-radius: 10px;
  cursor: pointer;
  font-family: 'Roboto', sans-serif;
  text-align: left;

  b { font-weight: 600; font-size: 0.95rem; }
  span { font-size: 0.75rem; color: #666; }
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
/* Tables                                                              */
/* ------------------------------------------------------------------ */
const StudentCell = ({ row, showSection }) => (
  <td className="student">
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
  </td>
);

const ExamTable = ({ exam, rows, showSection, pass }) => (
  <TableScroll>
    <Table>
      <thead>
        <tr>
          <th className="student">Student</th>
          {exam.subjects.map((s) => (
            <th key={s.name}>
              {s.name}
              <SubHead>out of {fmt(s.max_marks)}</SubHead>
            </th>
          ))}
          <th>
            Total<SubHead>out of {fmt(exam.max_total)}</SubHead>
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
            <tr key={row.student_id}>
              <StudentCell row={row} showSection={showSection} />
              {exam.subjects.map((s) => {
                const cell = row.marks?.[s.name];
                if (!cell) return <td key={s.name} className="muted">–</td>;
                if (cell.absent) return <td key={s.name} className="absent">AB</td>;
                return (
                  <td key={s.name} className={cell.passed ? '' : 'fail'}>
                    {fmt(cell.marks)}
                  </td>
                );
              })}
              <td className="strong">{missing ? '–' : fmt(row.obtained)}</td>
              <td>
                {missing ? <span className="muted">–</span> : <Pct $band={band(row.percentage, pass)}>{fmt(row.percentage)}</Pct>}
              </td>
              <td>{row.rank ? <RankBadge $rank={row.rank}>{row.rank}</RankBadge> : <span className="muted">–</span>}</td>
              <td>
                <StatusBadge $status={row.result}>{missing ? 'No marks' : row.result}</StatusBadge>
              </td>
            </tr>
          );
        })}
      </tbody>
    </Table>
  </TableScroll>
);

const SummaryTable = ({ summary, rows, showSection, pass, onOpenExam }) => (
  <TableScroll>
    <Table>
      <thead>
        <tr>
          <th className="student">Student</th>
          {summary.exams.map((e) => (
            <th key={e.name}>
              <ExamHead type="button" title={`${e.name} — open this exam`} onClick={() => onOpenExam(e.name)}>
                <span>{prettyExam(e.name)}</span>
                <small>{shortDate(e.date)}</small>
              </ExamHead>
            </th>
          ))}
          <th>Exams</th>
          <th>Average</th>
          <th>Rank</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((s) => (
          <tr key={s.student_id}>
            <StudentCell row={s} showSection={showSection} />
            {summary.exams.map((e) => {
              const entry = s.exams?.[e.name];
              if (!entry || entry.status === 'no_record') return <td key={e.name} className="muted">–</td>;
              if (entry.status === 'absent') return <td key={e.name} className="absent">AB</td>;
              return <td key={e.name}>{fmt(entry.percentage)}</td>;
            })}
            <td className="muted">{s.exams_appeared}/{summary.exams.length}</td>
            <td>
              {s.average_percentage === null ? (
                <span className="muted">–</span>
              ) : (
                <Pct $band={band(s.average_percentage, pass)}>{fmt(s.average_percentage)}</Pct>
              )}
            </td>
            <td>{s.rank ? <RankBadge $rank={s.rank}>{s.rank}</RankBadge> : <span className="muted">–</span>}</td>
          </tr>
        ))}
      </tbody>
    </Table>
  </TableScroll>
);

const LoadingRows = () => (
  <div>
    {[...Array(7)].map((_, i) => (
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
  // '' = not chosen yet (waiting for exam list); ALL_EXAMS = summary of every exam.
  const [exam, setExam] = useState('');
  const [sort, setSort] = useState(saved.sort || 'rank');
  const [passPercentage, setPassPercentage] = useState(saved.passPercentage ?? 35);
  const [showMissing, setShowMissing] = useState(saved.showMissing ?? false);
  const pendingExam = useRef(saved.exam || null);

  const [examsData, setExamsData] = useState(null);
  const [examsLoading, setExamsLoading] = useState(false);
  const [report, setReport] = useState(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [error, setError] = useState('');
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
        JSON.stringify({ classId, sectionId, exam, sort, passPercentage, showMissing })
      );
    } catch {
      /* storage disabled */
    }
  }, [classId, sectionId, exam, sort, passPercentage, showMissing]);

  // Exams that have marks for this class / section.
  useEffect(() => {
    setExam('');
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
        // Restore the remembered exam once; otherwise default to the latest one.
        const remembered = pendingExam.current;
        pendingExam.current = null;
        if ((remembered === ALL_EXAMS && names.length > 1) || names.includes(remembered)) {
          setExam(remembered);
        } else {
          setExam(names[0] || ALL_EXAMS);
        }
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
      exams: exam && exam !== ALL_EXAMS ? [exam] : [],
      sort,
      passPercentage,
      includeMissing: showMissing,
    }),
    [classId, sectionId, exam, sort, passPercentage, showMissing]
  );

  // Live preview.
  useEffect(() => {
    if (!classId || !exams.length || !exam) return undefined;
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
  }, [query, exams.length, classId, exam, reportReload]);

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

  const isAll = exam === ALL_EXAMS;
  const showSection = !sectionId;
  const activeExam = !isAll ? report?.exams.find((e) => e.name === exam) : null;
  const canDownload = Boolean(report?.exams.length && !reportLoading);

  const className = classes.find((c) => String(c.id) === String(classId))?.name || '';
  const sectionName = classSections.find((s) => String(s.id) === String(sectionId))?.name || '';
  const scopeText = className ? `${className}${sectionName ? ` - ${sectionName}` : ' · All sections'}` : '';

  const needle = search.trim().toLowerCase();
  const examRows = useMemo(
    () => (activeExam?.students || []).filter((r) => matchesSearch(r, needle)),
    [activeExam, needle]
  );
  const summaryRows = useMemo(
    () => (isAll && report ? report.summary.students : []).filter((r) => matchesSearch(r, needle)),
    [isAll, report, needle]
  );

  const examOptions = [
    ...(exams.length > 1 ? [{ value: ALL_EXAMS, label: `All exams · summary (${exams.length})` }] : []),
    ...exams.map((e) => ({
      value: e.name,
      label: `${prettyExam(e.name)} · ${shortDate(e.last_date)}`,
    })),
  ];

  const renderStats = () => {
    if (!report || reportLoading) return null;
    if (isAll) {
      const top = report.summary.students.find((s) => s.rank === 1);
      return (
        <StatsRow>
          <ChipTitle>All exams · {scopeText}</ChipTitle>
          <Chip>Exams <b>{report.summary.exams.length}</b></Chip>
          <Chip>Students <b>{report.summary.students.length}</b></Chip>
          {top && <Chip title={top.name}>Topper <b>{top.name} · {fmt(top.average_percentage)}%</b></Chip>}
        </StatsRow>
      );
    }
    if (!activeExam) return null;
    const { stats } = activeExam;
    return (
      <StatsRow>
        <ChipTitle title={activeExam.name}>
          {prettyExam(activeExam.name)} · {formatReportDate(activeExam.date)}
        </ChipTitle>
        <Chip>
          With marks <b>{stats.appeared + stats.absent}/{examsData?.students_count ?? stats.total_students}</b>
        </Chip>
        <Chip $color="#1e7a43">Passed <b>{stats.passed}</b></Chip>
        <Chip $color="#c62828">Failed <b>{stats.failed}</b></Chip>
        <Chip>Average <b>{fmt(stats.average_percentage)}%</b></Chip>
        {stats.highest && (
          <Chip title={stats.highest.name}>
            Topper <b>{stats.highest.name} · {fmt(stats.highest.percentage)}%</b>
          </Chip>
        )}
      </StatsRow>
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
    if (examsLoading || reportLoading || (exams.length && !report)) return <LoadingRows />;
    if (examsData && !exams.length) {
      return (
        <EmptyState>
          No marks found
          <p>No marks have been uploaded for {scopeText} yet.</p>
        </EmptyState>
      );
    }
    if (!report) return null;

    const rowsShown = isAll ? summaryRows.length : examRows.length;
    if (!rowsShown) {
      return (
        <EmptyState>
          No students found
          <p>{needle ? 'Try a different search.' : 'No student has marks for this exam.'}</p>
        </EmptyState>
      );
    }
    return isAll ? (
      <SummaryTable
        summary={report.summary}
        rows={summaryRows}
        showSection={showSection}
        pass={passPercentage}
        onOpenExam={setExam}
      />
    ) : (
      activeExam && <ExamTable exam={activeExam} rows={examRows} showSection={showSection} pass={passPercentage} />
    );
  };

  const examLabel = isAll ? `All ${exams.length} exams (summary + each exam)` : prettyExam(exam);

  return (
    <Container>
      <TopBar>
        <Filters>
          <SearchBar>
            <FiSearch />
            <input
              type="text"
              placeholder="Search name, adm no, roll"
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
            placeholder={mastersLoading ? 'Loading…' : 'Class'}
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
          <BrandSelect
            aria-label="Exam"
            placeholder={!classId ? 'Exam' : examsLoading ? 'Loading exams…' : exams.length ? 'Select exam' : 'No exams'}
            value={exam}
            onChange={(event) => setExam(event.target.value)}
            disabled={!exams.length}
            options={examOptions}
          />
          <BrandSelect
            aria-label="Sort order"
            value={sort}
            onChange={(event) => setSort(event.target.value)}
            options={SORT_OPTIONS}
          />
        </Filters>
        <CircleIconButton
          type="button"
          onClick={openDialog}
          disabled={!canDownload}
          title="Download Excel / PDF"
          aria-label="Download marks"
        >
          <FiDownload size={20} strokeWidth={1.4} />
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

      {renderStats()}
      {renderContent()}

      <ExportDialog open={dialogOpen} onClose={() => !downloading && setDialogOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontFamily: 'Roboto, sans-serif', fontSize: '1.2rem', color: '#333', pb: 0.5 }}>
          Download Marks
        </DialogTitle>
        <DialogContent>
          <DialogLabel>
            {scopeText} · {examLabel}
          </DialogLabel>
          <ExportOptions>
            <ExportOption type="button" $active={exportType === 'excel'} onClick={() => setExportType('excel')}>
              <b>Excel</b>
              <span>Editable sheet{isAll ? ', one tab per exam' : ''}</span>
            </ExportOption>
            <ExportOption type="button" $active={exportType === 'pdf'} onClick={() => setExportType('pdf')}>
              <b>PDF</b>
              <span>Print-ready, A4 landscape</span>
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
            {downloading ? 'Preparing…' : `Download ${exportType === 'excel' ? 'Excel' : 'PDF'}`}
          </Button>
        </DialogActions>
      </ExportDialog>
    </Container>
  );
};

export default MarksReport;
