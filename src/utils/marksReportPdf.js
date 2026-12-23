import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

const HEADER_COLOR = [31, 58, 95];
const FAIL_COLOR = [198, 40, 40];
const MUTED_COLOR = [150, 150, 150];
const TOP_FILLS = { 1: [255, 244, 194], 2: [232, 238, 245], 3: [247, 230, 215] };

const fmt = (value) => {
  if (value === null || value === undefined || value === '') return '-';
  const n = Number(value);
  if (Number.isNaN(n)) return String(value);
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '');
};

export const formatReportDate = (value) => {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

const scopeLabel = (report) =>
  report.section ? `${report.class.name} - ${report.section.name}` : `${report.class.name} (All Sections)`;

const drawPageChrome = (doc, schoolName) => {
  const pageCount = doc.getNumberOfPages();
  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();
  const stamp = `Generated ${new Date().toLocaleString('en-IN')}`;
  for (let i = 1; i <= pageCount; i += 1) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(120);
    doc.text(schoolName || 'Marks Report', 10, height - 6);
    doc.text(stamp, width / 2, height - 6, { align: 'center' });
    doc.text(`Page ${i} of ${pageCount}`, width - 10, height - 6, { align: 'right' });
  }
};

const drawHeading = (doc, { schoolName, title, subtitle }) => {
  const width = doc.internal.pageSize.getWidth();
  doc.setTextColor(17);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(schoolName || 'Marks Report', width / 2, 14, { align: 'center' });
  doc.setFontSize(11.5);
  doc.text(title, width / 2, 21, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(90);
  doc.text(subtitle, width / 2, 27, { align: 'center', maxWidth: width - 20 });
  return 32;
};

const addExamSection = (doc, report, exam, schoolName, showSection) => {
  const { stats } = exam;
  const startY = drawHeading(doc, {
    schoolName,
    title: `${scopeLabel(report)}  |  ${exam.name}`,
    subtitle: [
      `Exam date: ${formatReportDate(exam.date)}`,
      `Appeared: ${stats.appeared}/${stats.total_students}`,
      `Pass: ${stats.passed}`,
      `Fail: ${stats.failed}`,
      `Class avg: ${fmt(stats.average_percentage)}%`,
      `Pass mark: ${fmt(report.pass_percentage)}%`,
    ].join('   •   '),
  });

  const head = [
    'S.No', 'Adm No', 'Roll', 'Student Name',
    ...(showSection ? ['Sec'] : []),
    ...exam.subjects.map((s) => `${s.name}\n(${fmt(s.max_marks)})`),
    `Total\n(${fmt(exam.max_total)})`, '%', 'Rank',
    ...(exam.has_uploaded_rank ? ['Upl. Rank'] : []),
    'Result',
  ];
  const firstSubjectCol = showSection ? 5 : 4;
  const resultCol = head.length - 1;

  const body = exam.students.map((row) => {
    const missing = row.status === 'no_record';
    return [
      row.s_no, row.admission_no || '-', row.roll_number || '-', row.name,
      ...(showSection ? [row.section || '-'] : []),
      ...exam.subjects.map((s) => {
        const cell = row.marks?.[s.name];
        if (!cell) return '-';
        return cell.absent ? 'AB' : fmt(cell.marks);
      }),
      missing ? '-' : fmt(row.obtained),
      missing ? '-' : fmt(row.percentage),
      row.rank ?? '-',
      ...(exam.has_uploaded_rank ? [row.uploaded_rank ?? '-'] : []),
      row.result,
    ];
  });

  autoTable(doc, {
    startY,
    head: [head],
    body,
    theme: 'grid',
    margin: { left: 8, right: 8, bottom: 14 },
    styles: { fontSize: 7.5, cellPadding: 1.4, halign: 'center', valign: 'middle', lineColor: [220, 220, 220] },
    headStyles: { fillColor: HEADER_COLOR, textColor: 255, fontStyle: 'bold', fontSize: 7.5 },
    columnStyles: { 3: { halign: 'left', cellWidth: 'auto', minCellWidth: 30 } },
    alternateRowStyles: { fillColor: [247, 249, 252] },
    didParseCell: (data) => {
      if (data.section !== 'body') return;
      const row = exam.students[data.row.index];
      if (TOP_FILLS[row.rank]) data.cell.styles.fillColor = TOP_FILLS[row.rank];
      const col = data.column.index;
      if (col >= firstSubjectCol && col < firstSubjectCol + exam.subjects.length) {
        const cell = row.marks?.[exam.subjects[col - firstSubjectCol].name];
        if (cell?.absent) {
          data.cell.styles.textColor = MUTED_COLOR;
          data.cell.styles.fontStyle = 'italic';
        } else if (cell && !cell.passed) {
          data.cell.styles.textColor = FAIL_COLOR;
          data.cell.styles.fontStyle = 'bold';
        }
      }
      if (col === resultCol) {
        if (row.result === 'Fail') {
          data.cell.styles.textColor = FAIL_COLOR;
          data.cell.styles.fontStyle = 'bold';
        } else if (row.result !== 'Pass') {
          data.cell.styles.textColor = MUTED_COLOR;
        }
      }
    },
  });

  if (exam.subjects.length) {
    autoTable(doc, {
      startY: doc.lastAutoTable.finalY + 6,
      head: [['Subject', 'Max', 'Appeared', 'Absent', 'Average', 'Highest', 'Lowest', 'Passed', 'Failed', 'Pass %']],
      body: stats.subjects.map((s) => [
        s.name, fmt(s.max_marks), s.appeared, s.absent, fmt(s.average),
        fmt(s.highest), fmt(s.lowest), s.passed, s.failed, fmt(s.pass_rate),
      ]),
      theme: 'grid',
      margin: { left: 8, right: 8, bottom: 14 },
      pageBreak: 'avoid',
      styles: { fontSize: 7.5, cellPadding: 1.4, halign: 'center' },
      headStyles: { fillColor: [90, 110, 140], textColor: 255 },
      columnStyles: { 0: { halign: 'left', fontStyle: 'bold' } },
    });
  }
};

const addSummarySection = (doc, report, schoolName, showSection) => {
  const { summary } = report;
  const startY = drawHeading(doc, {
    schoolName,
    title: `${scopeLabel(report)}  |  All Exams Summary`,
    subtitle: `${summary.exams.length} exams  •  Percentage per exam, ranked by average %`,
  });
  const head = [
    'S.No', 'Adm No', 'Roll', 'Student Name',
    ...(showSection ? ['Sec'] : []),
    ...summary.exams.map((e) => `${e.name}\n(%)`),
    'Taken', 'Avg %', 'Rank',
  ];
  const body = summary.students.map((s, index) => [
    index + 1, s.admission_no || '-', s.roll_number || '-', s.name,
    ...(showSection ? [s.section || '-'] : []),
    ...summary.exams.map((e) => {
      const entry = s.exams?.[e.name];
      if (!entry || entry.status === 'no_record') return '-';
      if (entry.status === 'absent') return 'AB';
      return fmt(entry.percentage);
    }),
    s.exams_appeared, fmt(s.average_percentage), s.rank ?? '-',
  ]);
  autoTable(doc, {
    startY,
    head: [head],
    body,
    theme: 'grid',
    margin: { left: 8, right: 8, bottom: 14 },
    styles: { fontSize: 7.5, cellPadding: 1.4, halign: 'center' },
    headStyles: { fillColor: HEADER_COLOR, textColor: 255 },
    columnStyles: { 3: { halign: 'left', minCellWidth: 30 } },
    alternateRowStyles: { fillColor: [247, 249, 252] },
    didParseCell: (data) => {
      if (data.section !== 'body') return;
      const rank = summary.students[data.row.index]?.rank;
      if (TOP_FILLS[rank]) data.cell.styles.fillColor = TOP_FILLS[rank];
    },
  });
};

/**
 * Build and download a landscape PDF: an optional all-exams summary page,
 * then one section (marks table + subject analysis) per exam.
 */
export const downloadMarksPdf = (report, { schoolName } = {}) => {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const showSection = !report.section;
  let first = true;
  const nextPage = () => {
    if (!first) doc.addPage();
    first = false;
  };

  if (report.exams.length > 1) {
    nextPage();
    addSummarySection(doc, report, schoolName, showSection);
  }
  report.exams.forEach((exam) => {
    nextPage();
    addExamSection(doc, report, exam, schoolName, showSection);
  });
  if (first) {
    drawHeading(doc, { schoolName, title: scopeLabel(report), subtitle: 'No marks found for the selected filters.' });
  }

  drawPageChrome(doc, schoolName);

  const scope = `${report.class.name}-${report.section ? report.section.name : 'All'}`;
  const examPart = report.exams.length === 1 ? report.exams[0].name : 'All-Exams';
  const filename = `Marks_${scope}_${examPart}`.replace(/[^A-Za-z0-9._-]+/g, '_') + '.pdf';
  doc.save(filename);
  return filename;
};
