import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  MarkRecord,
  QuestionPaper,
  ReportDocument,
  ResultSummary,
  SchoolGeneralSettings,
  StudyMaterial,
} from '../types/school';

const CREST_URL = '/assets/aistudio/image_12ab9c3b.png';

async function loadLogoDataUrl(): Promise<string | null> {
  try {
    const res = await fetch(CREST_URL);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

async function addInstitutionalHeader(
  doc: jsPDF,
  school: SchoolGeneralSettings | null,
  documentTitle: string,
  subtitle: string,
): Promise<number> {
  const logo = await loadLogoDataUrl();
  if (logo) {
    const format = logo.startsWith('data:image/png') ? 'PNG' : 'JPEG';
    doc.addImage(logo, format, 14, 12, 18, 18);
  }
  const leftX = logo ? 36 : 14;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text(school?.schoolName || 'ICA SECONDARY SCHOOL', leftX, 19);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `${school?.address || 'Campus Road, Education District'}  ·  ${school?.phone || '+1 (555) 234-8910'}`,
    leftX,
    25,
  );
  doc.text(`Academic Session: ${school?.academicYear || '2026-2027'}`, leftX, 30);

  doc.setDrawColor(29, 78, 216);
  doc.setLineWidth(0.7);
  doc.line(14, 34, 196, 34);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(29, 78, 216);
  doc.text(documentTitle, 14, 43);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(subtitle, 14, 49);

  return 56;
}

export async function downloadQuestionPaperPdf(
  paper: QuestionPaper,
  school: SchoolGeneralSettings | null,
): Promise<void> {
  const doc = new jsPDF();
  let y = await addInstitutionalHeader(
    doc,
    school,
    paper.title,
    `${paper.className} · ${paper.subjectName} · Chapter: ${paper.chapter || 'General'} · ${paper.examType}`,
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`Exam Date: ${paper.examDate || 'Scheduled'}`, 14, y);
  doc.text(`Time Allowed: ${paper.durationMinutes} mins`, 84, y);
  doc.text(`Total Marks: ${paper.totalMarks}`, 156, y);
  y += 7;

  if (paper.instructions) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    const lines = doc.splitTextToSize(`Instructions: ${paper.instructions}`, 182);
    doc.text(lines, 14, y);
    y += lines.length * 4.5 + 4;
  }

  if (paper.mcqs.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text('Section A: Multiple Choice Questions', 14, y);
    y += 6;

    paper.mcqs.forEach((mcq, idx) => {
      if (y > 265) {
        doc.addPage();
        y = 20;
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      const qLines = doc.splitTextToSize(`${idx + 1}. ${mcq.question} (${mcq.marks} marks)`, 182);
      doc.text(qLines, 14, y);
      y += qLines.length * 4.5 + 1;

      doc.setFont('helvetica', 'normal');
      const opts = mcq.options.map((opt, oi) => `${String.fromCharCode(65 + oi)}) ${opt}`).join('    ');
      const optLines = doc.splitTextToSize(opts, 176);
      doc.text(optLines, 18, y);
      y += optLines.length * 4.5 + 3;
    });
    y += 4;
  }

  if (paper.shortQuestions.length > 0) {
    if (y > 250) {
      doc.addPage();
      y = 20;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('Section B: Short Answer Questions', 14, y);
    y += 6;

    paper.shortQuestions.forEach((sq, idx) => {
      if (y > 270) {
        doc.addPage();
        y = 20;
      }
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      const lines = doc.splitTextToSize(`${idx + 1}. ${sq.question} [${sq.marks} marks]`, 182);
      doc.text(lines, 14, y);
      y += lines.length * 4.5 + 3;
    });
    y += 4;
  }

  if (paper.longQuestions.length > 0) {
    if (y > 250) {
      doc.addPage();
      y = 20;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('Section C: Long Answer Questions', 14, y);
    y += 6;

    paper.longQuestions.forEach((lq, idx) => {
      if (y > 270) {
        doc.addPage();
        y = 20;
      }
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      const lines = doc.splitTextToSize(`${idx + 1}. ${lq.question} [${lq.marks} marks]`, 182);
      doc.text(lines, 14, y);
      y += lines.length * 4.5 + 4;
    });
  }

  doc.save(`${paper.title.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`);
}

export async function downloadResultCardPdf(
  result: ResultSummary,
  school: SchoolGeneralSettings | null,
): Promise<void> {
  const doc = new jsPDF();
  const y = await addInstitutionalHeader(
    doc,
    school,
    result.title,
    `Term: ${result.term} · Class: ${result.className} · Date: ${new Date().toISOString().slice(0, 10)}`,
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(`Student Name: ${result.studentName}`, 14, y);
  doc.text(`Roll No: ${result.rollNo}`, 110, y);
  doc.text(`Class: ${result.className}`, 156, y);

  autoTable(doc, {
    startY: y + 8,
    head: [['Subject', 'Obtained Marks', 'Maximum Marks', 'Percentage', 'Grade']],
    body: result.subjectBreakdown.map((item) => {
      const pct = item.max > 0 ? ((item.obtained / item.max) * 100).toFixed(1) : '0.0';
      return [item.subjectName, String(item.obtained), String(item.max), `${pct}%`, item.grade];
    }),
    foot: [[
      'Total Aggregate',
      String(result.totalObtained),
      String(result.totalMax),
      `${result.percentage.toFixed(1)}%`,
      result.grade,
    ]],
    theme: 'grid',
    headStyles: { fillColor: [29, 78, 216], textColor: 255 },
    footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 60;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('Teacher Remarks:', 14, finalY + 12);
  doc.setFont('helvetica', 'normal');
  doc.text(doc.splitTextToSize(result.remarks || 'Consistent effort demonstrated.', 182), 14, finalY + 18);

  doc.setDrawColor(148, 163, 184);
  doc.line(14, finalY + 42, 68, finalY + 42);
  doc.line(138, finalY + 42, 196, finalY + 42);
  doc.setFontSize(8.5);
  doc.text('Class Teacher Signature', 14, finalY + 47);
  doc.text('Principal Signature', 138, finalY + 47);

  doc.save(`${result.studentName.replace(/[^a-zA-Z0-9_-]/g, '_')}_Result.pdf`);
}

export async function downloadReportPdf(
  report: ReportDocument,
  school: SchoolGeneralSettings | null,
  relatedMarks?: MarkRecord[],
): Promise<void> {
  const doc = new jsPDF();
  const y = await addInstitutionalHeader(
    doc,
    school,
    `${report.reportType} Report — ${report.title}`,
    `Class: ${report.className} · Period: ${report.periodLabel || 'Current Term'} · Generated: ${new Date().toISOString().slice(0, 10)}`,
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  if (report.studentName) {
    doc.text(`Student: ${report.studentName}`, 14, y);
  }
  doc.text(`Prepared By: ${report.generatedByName}`, report.studentName ? 110 : 14, y);

  const statsRows = [
    ['Report Type', report.reportType],
    ['Class', report.className],
    ['Period', report.periodLabel || 'N/A'],
  ];
  if (report.summaryStats.obtainedMarks !== undefined && report.summaryStats.totalMarks !== undefined) {
    statsRows.push(['Marks Summary', `${report.summaryStats.obtainedMarks} / ${report.summaryStats.totalMarks}`]);
  }
  if (report.summaryStats.percentage !== undefined) {
    statsRows.push(['Score Percentage', `${report.summaryStats.percentage}%`]);
  }
  if (report.summaryStats.attendanceRate !== undefined) {
    statsRows.push(['Attendance Rate', `${report.summaryStats.attendanceRate}%`]);
  }
  if (report.summaryStats.grade) {
    statsRows.push(['Grade Standing', report.summaryStats.grade]);
  }

  autoTable(doc, {
    startY: y + 7,
    head: [['Metric', 'Value']],
    body: statsRows,
    theme: 'striped',
    headStyles: { fillColor: [29, 78, 216], textColor: 255 },
  });

  let nextY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 50) + 10;

  if (relatedMarks && relatedMarks.length > 0) {
    autoTable(doc, {
      startY: nextY,
      head: [['Student / Test', 'Subject', 'Obtained', 'Total', '%', 'Grade']],
      body: relatedMarks.slice(0, 35).map((m) => [
        `${m.studentName} (${m.testTitle})`,
        m.subjectName,
        String(m.obtainedMarks),
        String(m.totalMarks),
        `${m.percentage}%`,
        m.grade,
      ]),
      theme: 'grid',
      headStyles: { fillColor: [30, 41, 59], textColor: 255 },
    });
    nextY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? nextY + 40) + 10;
  }

  if (nextY > 250) {
    doc.addPage();
    nextY = 20;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('Performance Summary', 14, nextY);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  const summaryLines = doc.splitTextToSize(report.summaryText || 'No additional notes.', 182);
  doc.text(summaryLines, 14, nextY + 6);

  const remarkY = nextY + 10 + summaryLines.length * 4.5;
  doc.setFont('helvetica', 'bold');
  doc.text('Teacher Remarks', 14, remarkY);
  doc.setFont('helvetica', 'normal');
  doc.text(doc.splitTextToSize(report.teacherRemarks || 'Good academic conduct.', 182), 14, remarkY + 6);

  doc.save(`${report.reportType.replace(/\s+/g, '_')}_${report.className.replace(/\s+/g, '_')}.pdf`);
}

export async function downloadStudyMaterialPdf(
  material: StudyMaterial,
  school: SchoolGeneralSettings | null,
): Promise<void> {
  const doc = new jsPDF();
  const y = await addInstitutionalHeader(
    doc,
    school,
    material.title,
    `${material.materialType} · ${material.className} · ${material.subjectName} · Chapter: ${material.chapter || 'General'}`,
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(`Prepared By: ${material.teacherName}`, 14, y);

  let cursorY = y + 8;
  if (material.description) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9.5);
    const descLines = doc.splitTextToSize(material.description, 182);
    doc.text(descLines, 14, cursorY);
    cursorY += descLines.length * 4.5 + 6;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  const bodyLines = doc.splitTextToSize(material.contentPreview || 'Refer to attached class handout.', 182);
  bodyLines.forEach((line: string) => {
    if (cursorY > 278) {
      doc.addPage();
      cursorY = 20;
    }
    doc.text(line, 14, cursorY);
    cursorY += 5;
  });

  doc.save(`${material.title.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`);
}
