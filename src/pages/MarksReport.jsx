import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import styled, { keyframes } from 'styled-components';
import {
  FiAward,
  FiCalendar,
  FiCheckCircle,
  FiFileText,
  FiGrid,
  FiPercent,
  FiRefreshCw,
  FiUsers,
} from 'react-icons/fi';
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
const SORT_OPTIONS = [
  { value: 'rank', label: 'Sort: Rank' },
  { value: 'roll', label: 'Sort: Roll No' },
  { value: 'name', label: 'Sort: Name' },
  { value: 'admission', label: 'Sort: Admission No' },
];

const fmt = (value) => {
  if (value === null || value === undefined || value === '') return '-';
  const n = Number(value);
  if (Number.isNaN(n)) return String(value);
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '');
};

const isAbort = (error) => error?.name === 'CanceledError' || error?.code === 'ERR_CANCELED';

/* ------------------------------------------------------------------ */
/* Styles                                                              */
/* ------------------------------------------------------------------ */
const spin = keyframes`to { transform: rotate(360deg); }`;

const Page = styled.div`
  min-height: 85vh;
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
  padding: 2.2vh 1.8vw;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.08);
  border: 1px solid #f0f0f0;
  box-sizing: border-box;
  min-width: 0;

  @media (max-width: ${MOBILE}) {
    border-radius: 14px;
    padding: 16px;
  }
`;

const HeaderCard = styled(Card)`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
`;

const PageTitle = styled.h1`
  margin: 0;
  font-family: 'Comfortaa', sans-serif;
  font-size: 1.35vw;
  font-weight: 700;
  color: #111;
  line-height: 1.45;

  @media (max-width: ${MOBILE}) {
    font-size: 20px;
  }
`;

const Subtitle = styled.p`
  margin: 0.4vh 0 0;
  font-family: 'Roboto', sans-serif;
  font-size: 0.75vw;
  color: #626060;

  @media (max-width: ${MOBILE}) {
    font-size: 13px;
  }
`;

const Actions = styled.div`
  display: flex;
  gap: 0.6vw;
  flex-wrap: wrap;

  @media (max-width: ${MOBILE}) {
    width: 100%;
    gap: 8px;
  }
`;

const Button = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.45vw;
  background: ${(p) => (p.$secondary ? '#efefef' : 'var(--color-primary)')};
  color: ${(p) => (p.$secondary ? '#111' : 'var(--color-on-primary, #111111)')};
  border: none;
  border-radius: 0.7vw;
  padding: 1vh 1.1vw;
  font-family: 'Roboto', sans-serif;
  font-size: 0.78vw;
  font-weight: 500;
  cursor: pointer;
  min-height: 38px;
  transition: background 0.2s ease, opacity 0.2s ease;

  &:hover:not(:disabled) {
    background: ${(p) => (p.$secondary ? '#e2e2e2' : 'var(--color-secondary)')};
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  @media (max-width: ${MOBILE}) {
    flex: 1;
    border-radius: 10px;
    font-size: 14px;
    gap: 8px;
  }
`;

const SectionLabel = styled.div`
  font-family: 'Roboto', sans-serif;
  font-size: 0.72vw;
  font-weight: 600;
  letter-spacing: 0.4px;
  text-transform: uppercase;
  color: #7a7a7a;
  margin-bottom: 1vh;
  display: flex;
  align-items: center;
  gap: 8px;

  @media (max-width: ${MOBILE}) {
    font-size: 12px;
  }
`;

const StepBadge = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: var(--color-primary);
  color: var(--color-on-primary, #111);
  font-size: 11px;
`;

const FiltersRow = styled.div`
  display: flex;
  align-items: center;
  gap: 0.7vw;
  flex-wrap: wrap;
  padding: 1.2vh 1vw;
  background: #f7f7f7;
  border-radius: 0.9vw;

  @media (max-width: ${MOBILE}) {
    flex-direction: column;
    align-items: stretch;
    gap: 10px;
    padding: 12px;
    border-radius: 12px;
  }
`;

const PassInput = styled.label`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: #fff;
  border-radius: 999px;
  padding: 0 14px;
  height: 5.5vh;
  min-height: 40px;
  font-family: 'Roboto', sans-serif;
  font-size: 0.78vw;
  color: #444;
  box-sizing: border-box;

  input {
    width: 44px;
    border: none;
    outline: none;
    font: inherit;
    color: #111;
    text-align: right;
    background: transparent;
  }

  @media (max-width: ${MOBILE}) {
    font-size: 14px;
    border-radius: 12px;
  }
`;

const ExamChips = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
`;

const ExamChip = styled.button`
  display: inline-flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  padding: 0.9vh 0.9vw;
  border-radius: 0.8vw;
  border: 1.5px solid ${(p) => (p.$active ? 'var(--color-primary)' : '#e6e6e6')};
  background: ${(p) => (p.$active ? 'var(--color-primary-light)' : '#fff')};
  cursor: pointer;
  font-family: 'Roboto', sans-serif;
  text-align: left;
  transition: border-color 0.2s ease, background 0.2s ease;

  strong {
    font-size: 0.8vw;
    font-weight: 600;
    color: #111;
  }

  span {
    font-size: 0.65vw;
    color: #6b6b6b;
  }

  &:hover {
    border-color: var(--color-primary);
  }

  @media (max-width: ${MOBILE}) {
    border-radius: 10px;
    padding: 8px 12px;
    strong { font-size: 13px; }
    span { font-size: 11px; }
  }
`;

const Hint = styled.div`
  font-family: 'Roboto', sans-serif;
  font-size: 0.78vw;
  color: #7a7a7a;
  padding: 1.4vh 0;

  @media (max-width: ${MOBILE}) {
    font-size: 13px;
  }
`;

const ErrorBox = styled.div`
  background: #fff1f1;
  color: #b42318;
  border: 1px solid #ffd2d2;
  border-radius: 10px;
  padding: 10px 14px;
  font-family: 'Roboto', sans-serif;
  font-size: 13px;
`;

const StatsGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 0.8vw;

  @media (max-width: 1100px) {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  @media (max-width: ${MOBILE}) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }
`;

const StatCard = styled.div`
  background: #f8f9fb;
  border-radius: 0.9vw;
  padding: 1.4vh 1vw;
  display: flex;
  gap: 10px;
  align-items: center;
  min-width: 0;

  svg {
    flex-shrink: 0;
    width: 30px;
    height: 30px;
    padding: 7px;
    border-radius: 50%;
    background: var(--color-primary-light);
    color: #111;
    box-sizing: border-box;
  }

  div {
    min-width: 0;
  }

  small {
    display: block;
    font-family: 'Roboto', sans-serif;
    font-size: 0.66vw;
    color: #7a7a7a;
  }

  b {
    display: block;
    font-family: 'Roboto', sans-serif;
    font-size: 0.95vw;
    color: #111;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  @media (max-width: ${MOBILE}) {
    border-radius: 12px;
    padding: 10px;
    small { font-size: 11px; }
    b { font-size: 14px; }
  }
`;

const Tabs = styled.div`
  display: flex;
  gap: 6px;
  overflow-x: auto;
  padding-bottom: 4px;
  margin: 1.6vh 0 1.2vh;
`;

const Tab = styled.button`
  flex-shrink: 0;
  border: none;
  border-radius: 999px;
  padding: 0.8vh 1vw;
  font-family: 'Roboto', sans-serif;
  font-size: 0.75vw;
  cursor: pointer;
  background: ${(p) => (p.$active ? 'var(--color-primary)' : '#f0f0f0')};
  color: #111;
  font-weight: ${(p) => (p.$active ? 600 : 400)};

  @media (max-width: ${MOBILE}) {
    font-size: 13px;
    padding: 7px 12px;
  }
`;

const TableWrap = styled.div`
  overflow: auto;
  max-height: 62vh;
  border: 1px solid #eee;
  border-radius: 10px;
`;

const Table = styled.table`
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  font-family: 'Roboto', sans-serif;
  font-size: 0.74vw;

  th, td {
    padding: 0.9vh 0.6vw;
    text-align: center;
    border-bottom: 1px solid #f0f0f0;
    white-space: nowrap;
  }

  th {
    position: sticky;
    top: 0;
    z-index: 2;
    background: #1f3a5f;
    color: #fff;
    font-weight: 600;
    line-height: 1.25;
  }

  th small {
    display: block;
    font-weight: 400;
    opacity: 0.8;
  }

  td.name, th.name {
    text-align: left;
    position: sticky;
    left: 0;
  }

  th.name { z-index: 3; }
  td.name { background: inherit; z-index: 1; font-weight: 500; }

  tbody tr { background: #fff; }
  tbody tr:nth-child(even) { background: #f9fafc; }
  tbody tr.rank-1 { background: #fff4c2; }
  tbody tr.rank-2 { background: #e8eef5; }
  tbody tr.rank-3 { background: #f7e6d7; }
  tbody tr.muted td { color: #9e9e9e; }

  .fail { color: #c62828; font-weight: 600; }
  .absent { color: #9e9e9e; font-style: italic; }

  @media (max-width: ${MOBILE}) {
    font-size: 12px;
    th, td { padding: 8px 10px; }
  }
`;

const ResultPill = styled.span`
  display: inline-block;
  padding: 2px 10px;
  border-radius: 999px;
  font-size: 0.68vw;
  font-weight: 600;
  background: ${(p) =>
    ({ Pass: '#e6f6ec', Fail: '#fdecec' }[p.$result] || '#f0f0f0')};
  color: ${(p) => ({ Pass: '#1e7a43', Fail: '#c62828' }[p.$result] || '#888')};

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
  background: ${(p) => (p.$error ? '#b42318' : '#1f3a5f')};
  color: #fff;
  padding: 12px 18px;
  border-radius: 10px;
  font-family: 'Roboto', sans-serif;
  font-size: 13px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.18);
`;

/* ------------------------------------------------------------------ */
/* Sub-components                                                      */
/* ------------------------------------------------------------------ */
const ExamTable = ({ exam, showSection }) => (
  <TableWrap>
    <Table>
      <thead>
        <tr>
          <th>#</th>
          <th>Adm No</th>
          <th>Roll</th>
          <th className="name">Student</th>
          {showSection && <th>Sec</th>}
          {exam.subjects.map((s) => (
            <th key={s.name}>
              {s.name}
              <small>/{fmt(s.max_marks)}</small>
            </th>
          ))}
          <th>
            Total<small>/{fmt(exam.max_total)}</small>
          </th>
          <th>%</th>
          <th>Rank</th>
          {exam.has_uploaded_rank && <th>Upl. Rank</th>}
          <th>Result</th>
        </tr>
      </thead>
      <tbody>
        {exam.students.map((row) => {
          const missing = row.status === 'no_record';
          const cls = [row.rank && row.rank <= 3 ? `rank-${row.rank}` : '', missing ? 'muted' : '']
            .filter(Boolean)
            .join(' ');
          return (
            <tr key={row.student_id} className={cls}>
              <td>{row.s_no}</td>
              <td>{row.admission_no || '-'}</td>
              <td>{row.roll_number || '-'}</td>
              <td className="name">{row.name}</td>
              {showSection && <td>{row.section || '-'}</td>}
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
              <td><b>{missing ? '-' : fmt(row.obtained)}</b></td>
              <td>{missing ? '-' : fmt(row.percentage)}</td>
              <td>{row.rank ?? '-'}</td>
              {exam.has_uploaded_rank && <td>{row.uploaded_rank ?? '-'}</td>}
              <td><ResultPill $result={row.result}>{row.result}</ResultPill></td>
            </tr>
          );
        })}
      </tbody>
    </Table>
  </TableWrap>
);

const SummaryTable = ({ summary, showSection }) => (
  <TableWrap>
    <Table>
      <thead>
        <tr>
          <th>#</th>
          <th>Adm No</th>
          <th>Roll</th>
          <th className="name">Student</th>
          {showSection && <th>Sec</th>}
          {summary.exams.map((e) => (
            <th key={e.name}>
              {e.name}
              <small>%</small>
            </th>
          ))}
          <th>Taken</th>
          <th>Avg %</th>
          <th>Rank</th>
        </tr>
      </thead>
      <tbody>
        {summary.students.map((s, index) => (
          <tr key={s.student_id} className={s.rank && s.rank <= 3 ? `rank-${s.rank}` : ''}>
            <td>{index + 1}</td>
            <td>{s.admission_no || '-'}</td>
            <td>{s.roll_number || '-'}</td>
            <td className="name">{s.name}</td>
            {showSection && <td>{s.section || '-'}</td>}
            {summary.exams.map((e) => {
              const entry = s.exams?.[e.name];
              if (!entry || entry.status === 'no_record') return <td key={e.name}>-</td>;
              if (entry.status === 'absent') return <td key={e.name} className="absent">AB</td>;
              return <td key={e.name}>{fmt(entry.percentage)}</td>;
            })}
            <td>{s.exams_appeared}</td>
            <td><b>{fmt(s.average_percentage)}</b></td>
            <td>{s.rank ?? '-'}</td>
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

  const [classId, setClassId] = useState('');
  const [sectionId, setSectionId] = useState('');
  const [selectedExams, setSelectedExams] = useState([]); // [] = all exams
  const [sort, setSort] = useState('rank');
  const [passInput, setPassInput] = useState('35');
  const [passPercentage, setPassPercentage] = useState(35);

  const [examsData, setExamsData] = useState(null);
  const [examsLoading, setExamsLoading] = useState(false);
  const [report, setReport] = useState(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState('');
  const [downloading, setDownloading] = useState(null);
  const [toast, setToast] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  const classSections = useMemo(
    () => getSectionsForClass(classId, sectionsByClass),
    [classId, sectionsByClass]
  );
  const exams = examsData?.exams || [];
  const query = useMemo(
    () => ({ classId, sectionId, exams: selectedExams, sort, passPercentage }),
    [classId, sectionId, selectedExams, sort, passPercentage]
  );

  const toastTimer = useRef(null);
  const showToast = useCallback((message, isError = false) => {
    setToast({ message, isError });
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3500);
  }, []);
  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  // Debounce the pass-mark input so typing doesn't refetch on every key.
  useEffect(() => {
    const timer = setTimeout(() => {
      const value = Number(passInput);
      if (passInput !== '' && !Number.isNaN(value) && value >= 0 && value <= 100) {
        setPassPercentage(value);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [passInput]);

  // Step 2: exams available for the chosen class / section.
  useEffect(() => {
    setSelectedExams([]);
    setReport(null);
    setExamsData(null);
    setError('');
    if (!classId) return undefined;

    const controller = new AbortController();
    setExamsLoading(true);
    fetchMarksExams({ classId, sectionId }, { signal: controller.signal })
      .then(setExamsData)
      .catch(async (err) => {
        if (!isAbort(err)) setError(await formatMarksReportError(err, 'Could not load exams.'));
      })
      .finally(() => {
        if (!controller.signal.aborted) setExamsLoading(false);
      });
    return () => controller.abort();
  }, [classId, sectionId]);

  // Step 3: live preview of the report for the current filters.
  useEffect(() => {
    if (!classId || !exams.length) return undefined;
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
  }, [query, exams.length, classId, reloadKey]);

  // Keep the active tab valid as the report changes.
  useEffect(() => {
    if (!report) return;
    const names = report.exams.map((e) => e.name);
    const validTabs = report.exams.length > 1 ? [SUMMARY_TAB, ...names] : names;
    if (!validTabs.includes(activeTab)) setActiveTab(validTabs[0] || '');
  }, [report, activeTab]);

  const handleClassChange = (event) => {
    setClassId(event.target.value);
    setSectionId('');
  };

  const toggleExam = (name) => {
    setSelectedExams((prev) => {
      const next = prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name];
      // Selecting every exam is the same as "All exams".
      return next.length === exams.length ? [] : next;
    });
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
    // Let the button state paint before the synchronous PDF build.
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
  const overallTopper = report?.summary.students.find((s) => s.rank === 1);
  const canDownload = Boolean(report && report.exams.length && !reportLoading && !downloading);
  const scopeText = classId
    ? `${classes.find((c) => String(c.id) === String(classId))?.name || ''}${
        sectionId
          ? ` - ${classSections.find((s) => String(s.id) === String(sectionId))?.name || ''}`
          : ' (All Sections)'
      }`
    : '';

  return (
    <Page>
      <HeaderCard>
        <div>
          <PageTitle>Marks</PageTitle>
          <Subtitle>
            Pick a class and section, choose the exams you want, then download an Excel sheet or a PDF.
          </Subtitle>
        </div>
        <Actions>
          <Button $secondary type="button" onClick={handleExcel} disabled={!canDownload}>
            {downloading === 'xlsx' ? <Spinner /> : <FiGrid />} Download Excel
          </Button>
          <Button type="button" onClick={handlePdf} disabled={!canDownload}>
            {downloading === 'pdf' ? <Spinner /> : <FiFileText />} Download PDF
          </Button>
        </Actions>
      </HeaderCard>

      <Card>
        <SectionLabel><StepBadge>1</StepBadge> Class &amp; section</SectionLabel>
        <FiltersRow>
          <BrandSelect
            aria-label="Class"
            placeholder={mastersLoading ? 'Loading classes…' : 'Select class'}
            value={String(classId)}
            onChange={handleClassChange}
            disabled={mastersLoading}
            options={classes.map((cls) => ({ value: String(cls.id), label: cls.name }))}
          />
          <BrandSelect
            aria-label="Section"
            placeholder={classId ? 'All Sections' : 'Select class first'}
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
            aria-label="Sort order"
            value={sort}
            onChange={(event) => setSort(event.target.value)}
            options={SORT_OPTIONS}
          />
          <PassInput title="Minimum % per subject to pass">
            <FiPercent /> Pass mark
            <input
              type="number"
              min="0"
              max="100"
              value={passInput}
              onChange={(event) => setPassInput(event.target.value)}
            />
            %
          </PassInput>
        </FiltersRow>

        <div style={{ marginTop: '2vh' }}>
          <SectionLabel>
            <StepBadge>2</StepBadge> Exams
            {examsData && (
              <span style={{ textTransform: 'none', fontWeight: 400 }}>
                · {exams.length} found · {examsData.students_count} students
              </span>
            )}
          </SectionLabel>
          {!classId && <Hint>Select a class to see its exams.</Hint>}
          {classId && examsLoading && <Hint>Loading exams…</Hint>}
          {classId && !examsLoading && examsData && !exams.length && (
            <Hint>No marks have been uploaded for {scopeText} yet.</Hint>
          )}
          {exams.length > 0 && (
            <ExamChips>
              <ExamChip
                type="button"
                $active={selectedExams.length === 0}
                onClick={() => setSelectedExams([])}
              >
                <strong>All exams</strong>
                <span>{exams.length} exams · summary + each exam</span>
              </ExamChip>
              {exams.map((exam) => (
                <ExamChip
                  key={exam.name}
                  type="button"
                  $active={selectedExams.includes(exam.name)}
                  onClick={() => toggleExam(exam.name)}
                >
                  <strong>{exam.name}</strong>
                  <span>
                    {formatReportDate(exam.last_date)} · {exam.students_count} students ·{' '}
                    {exam.subjects_count} subjects
                  </span>
                </ExamChip>
              ))}
            </ExamChips>
          )}
        </div>
      </Card>

      {error && (
        <ErrorBox>
          {error}{' '}
          <Button $secondary type="button" onClick={() => setReloadKey((k) => k + 1)} style={{ marginLeft: 8 }}>
            Retry
          </Button>
        </ErrorBox>
      )}

      {classId && exams.length > 0 && (
        <Card>
          <SectionLabel>
            <StepBadge>3</StepBadge> Preview · {scopeText}
            {reportLoading && <Spinner style={{ marginLeft: 6 }} />}
          </SectionLabel>

          {report && (
            <>
              {activeExam ? (
                <StatsGrid>
                  <StatCard>
                    <FiUsers />
                    <div>
                      <small>Appeared</small>
                      <b>{activeExam.stats.appeared} / {activeExam.stats.total_students}</b>
                    </div>
                  </StatCard>
                  <StatCard>
                    <FiCheckCircle />
                    <div>
                      <small>Pass rate</small>
                      <b>
                        {fmt(activeExam.stats.pass_rate)}% ({activeExam.stats.passed}/{activeExam.stats.appeared})
                      </b>
                    </div>
                  </StatCard>
                  <StatCard>
                    <FiPercent />
                    <div>
                      <small>Class average</small>
                      <b>{fmt(activeExam.stats.average_percentage)}%</b>
                    </div>
                  </StatCard>
                  <StatCard>
                    <FiAward />
                    <div>
                      <small>Topper</small>
                      <b title={activeExam.stats.highest?.name}>
                        {activeExam.stats.highest
                          ? `${activeExam.stats.highest.name} (${fmt(activeExam.stats.highest.percentage)}%)`
                          : '-'}
                      </b>
                    </div>
                  </StatCard>
                  <StatCard>
                    <FiCalendar />
                    <div>
                      <small>Exam date</small>
                      <b>{formatReportDate(activeExam.date)}</b>
                    </div>
                  </StatCard>
                </StatsGrid>
              ) : (
                <StatsGrid>
                  <StatCard>
                    <FiFileText />
                    <div>
                      <small>Exams</small>
                      <b>{report.summary.exams.length}</b>
                    </div>
                  </StatCard>
                  <StatCard>
                    <FiUsers />
                    <div>
                      <small>Students</small>
                      <b>{report.summary.students.length}</b>
                    </div>
                  </StatCard>
                  <StatCard>
                    <FiAward />
                    <div>
                      <small>Overall topper</small>
                      <b>
                        {overallTopper
                          ? `${overallTopper.name} (${fmt(overallTopper.average_percentage)}%)`
                          : '-'}
                      </b>
                    </div>
                  </StatCard>
                </StatsGrid>
              )}

              <Tabs>
                {report.exams.length > 1 && (
                  <Tab type="button" $active={activeTab === SUMMARY_TAB} onClick={() => setActiveTab(SUMMARY_TAB)}>
                    Summary
                  </Tab>
                )}
                {report.exams.map((exam) => (
                  <Tab
                    key={exam.name}
                    type="button"
                    $active={activeTab === exam.name}
                    onClick={() => setActiveTab(exam.name)}
                  >
                    {exam.name}
                  </Tab>
                ))}
              </Tabs>

              {activeTab === SUMMARY_TAB && (
                <SummaryTable summary={report.summary} showSection={showSection} />
              )}
              {activeExam && <ExamTable exam={activeExam} showSection={showSection} />}
            </>
          )}
          {!report && reportLoading && <Hint>Building report…</Hint>}
        </Card>
      )}

      {toast && <Toast $error={toast.isError}>{toast.message}</Toast>}
    </Page>
  );
};

export default MarksReport;
