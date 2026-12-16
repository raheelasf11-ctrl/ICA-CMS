import { GoogleGenAI } from '@google/genai';
import { readSheet } from 'read-excel-file/browser';
import { ExtractedStudentRow } from '../types/school';
import { clampStr } from './validation';

function fileToBase64(file: File): Promise<{ base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      const base64 = commaIdx >= 0 ? result.slice(commaIdx + 1) : result;
      const mimeType = file.type || 'image/jpeg';
      resolve({ base64, mimeType });
    };
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.readAsDataURL(file);
  });
}

function normalizeGender(val: string | undefined): 'Male' | 'Female' | 'Other' {
  const lower = (val || '').trim().toLowerCase();
  if (lower === 'f' || lower === 'female' || lower === 'girl') return 'Female';
  if (lower === 'other') return 'Other';
  return 'Male';
}

function parseDelimitedText(text: string): string[][] {
  const cleanText = text.replace(/^\uFEFF/, '');
  const firstLine = cleanText.split(/\r?\n/)[0] || '';
  const delimiter =
    firstLine.includes('\t') && !firstLine.includes(',')
      ? '\t'
      : firstLine.includes(';') && !firstLine.includes(',')
        ? ';'
        : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i += 1) {
    const ch = cleanText[i];
    const next = cleanText[i + 1];
    if (ch === '"') {
      if (inQuotes && next === '"') {
        cell += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (!inQuotes && ch === delimiter) {
      row.push(cell.trim());
      cell = '';
    } else if (!inQuotes && (ch === '\n' || ch === '\r')) {
      if (ch === '\r' && next === '\n') i += 1;
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) {
        rows.push(row);
      }
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c.length > 0)) {
    rows.push(row);
  }
  return rows;
}

function mapSpreadsheetRows(rawRows: string[][]): ExtractedStudentRow[] {
  const nonEmptyRows = rawRows.filter((r) => r.some((cell) => cell.trim().length > 0));
  if (nonEmptyRows.length === 0) return [];

  const firstRowLower = nonEmptyRows[0].map((c) => c.toLowerCase().trim());
  const hasHeader = firstRowLower.some(
    (h) =>
      h.includes('name') ||
      h.includes('roll') ||
      h.includes('father') ||
      h.includes('guardian') ||
      h.includes('student'),
  );

  let rollIdx = -1;
  let nameIdx = -1;
  let fatherIdx = -1;
  let admIdx = -1;
  let genderIdx = -1;
  let dataStart = 0;

  if (hasHeader) {
    dataStart = 1;
    firstRowLower.forEach((col, idx) => {
      if (rollIdx === -1 && (col.includes('roll') || col === 'sr' || col === 'sr#' || col === '#')) {
        rollIdx = idx;
      } else if (
        fatherIdx === -1 &&
        (col.includes('father') || col.includes('guardian') || col.includes('parent') || col.includes('f/name'))
      ) {
        fatherIdx = idx;
      } else if (
        nameIdx === -1 &&
        (col.includes('student') || col.includes('name'))
      ) {
        nameIdx = idx;
      } else if (admIdx === -1 && (col.includes('adm') || col.includes('reg'))) {
        admIdx = idx;
      } else if (genderIdx === -1 && col.includes('gender')) {
        genderIdx = idx;
      }
    });
  }

  // Fallback column order if header wasn't present or partial
  if (nameIdx === -1) {
    const sample = nonEmptyRows[dataStart] || nonEmptyRows[0];
    const col0LooksNumeric = /^\d+$/.test((sample[0] || '').trim());
    if (col0LooksNumeric && sample.length >= 2) {
      rollIdx = rollIdx === -1 ? 0 : rollIdx;
      nameIdx = 1;
      fatherIdx = fatherIdx === -1 && sample.length >= 3 ? 2 : fatherIdx;
    } else {
      nameIdx = 0;
      rollIdx = rollIdx === -1 && sample.length >= 2 ? 1 : rollIdx;
      fatherIdx = fatherIdx === -1 && sample.length >= 3 ? 2 : fatherIdx;
    }
  }

  const parsed: ExtractedStudentRow[] = [];
  for (let i = dataStart; i < nonEmptyRows.length; i += 1) {
    const row = nonEmptyRows[i];
    const fullName = clampStr(row[nameIdx] || '', 120);
    if (!fullName) continue;
    const rawRoll = rollIdx >= 0 ? row[rollIdx] || '' : '';
    const rollNo = clampStr(rawRoll || String(parsed.length + 1).padStart(2, '0'), 24);
    const fatherName = clampStr(fatherIdx >= 0 ? row[fatherIdx] || '' : '', 120);
    const admissionNo = admIdx >= 0 ? clampStr(row[admIdx] || '', 40) : undefined;
    const gender = genderIdx >= 0 ? normalizeGender(row[genderIdx]) : 'Male';

    parsed.push({
      tempId: `imp_${Date.now()}_${i}`,
      fullName,
      rollNo,
      fatherName,
      admissionNo,
      gender,
    });
  }

  return parsed;
}

export async function extractStudentsFromImage(file: File): Promise<ExtractedStudentRow[]> {
  const apiKey = (import.meta.env.VITE_GEMINI_API_KEY as string | undefined)?.trim() || '';
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'Gemini Vision requires VITE_GEMINI_API_KEY in your Vercel Environment Variables (or .env file). You can also upload an Excel (.xlsx) or CSV file right now.',
    );
  }

  const { base64, mimeType } = await fileToBase64(file);
  const ai = new GoogleGenAI({ apiKey });

  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    system_instruction:
      'You are an accurate school registrar OCR assistant. Extract every student row from handwritten or printed class registers, attendance sheets, or admission lists. Preserve exact spelling of Student Names, Roll Numbers, and Father Names. If a field like Father Name is missing or illegible on a row, return an empty string for that field rather than inventing a name.',
    input: [
      {
        type: 'image',
        mime_type: mimeType,
        data: base64,
      },
      {
        type: 'text',
        text: 'Extract all students visible in this image. Return each student with rollNo (string), fullName (string), fatherName (string), and gender ("Male" | "Female" | "Other" if inferable, otherwise "Male").',
      },
    ],
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          students: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                rollNo: { type: 'string', description: 'Student roll number or serial number.' },
                fullName: { type: 'string', description: 'Student full name.' },
                fatherName: { type: 'string', description: "Student father's or guardian's full name." },
                gender: { type: 'string', description: 'Male, Female, or Other.' },
              },
              required: ['rollNo', 'fullName', 'fatherName'],
            },
          },
        },
        required: ['students'],
      },
    },
    store: false,
  });

  const rawText = (interaction.output_text || '').trim();
  if (!rawText) {
    throw new Error('Gemini did not return any text from the uploaded image.');
  }

  const cleanJson = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  let parsedPayload: { students?: Array<Record<string, unknown>> } | Array<Record<string, unknown>>;
  try {
    parsedPayload = JSON.parse(cleanJson) as
      | { students?: Array<Record<string, unknown>> }
      | Array<Record<string, unknown>>;
  } catch {
    throw new Error('Could not parse extracted student list from image. Please try a clearer photo.');
  }

  const list = Array.isArray(parsedPayload)
    ? parsedPayload
    : Array.isArray(parsedPayload.students)
      ? parsedPayload.students
      : [];

  return list
    .map((item, idx): ExtractedStudentRow => {
      const fullName = clampStr(String(item.fullName || item.name || ''), 120);
      const rollNo = clampStr(
        String(item.rollNo || item.roll || String(idx + 1).padStart(2, '0')),
        24,
      );
      const fatherName = clampStr(String(item.fatherName || item.guardianName || ''), 120);
      const gender = normalizeGender(String(item.gender || 'Male'));
      return {
        tempId: `ocr_${Date.now()}_${idx}`,
        fullName,
        rollNo,
        fatherName,
        gender,
      };
    })
    .filter((row) => row.fullName.length > 0);
}

export async function extractStudentsFromSpreadsheet(file: File): Promise<ExtractedStudentRow[]> {
  const lowerName = file.name.toLowerCase();
  if (lowerName.endsWith('.xlsx')) {
    const sheetRows = await readSheet(file);
    const stringRows = sheetRows.map((row) =>
      row.map((cell) => (cell === null || cell === undefined ? '' : String(cell).trim())),
    );
    return mapSpreadsheetRows(stringRows);
  }

  if (lowerName.endsWith('.xls')) {
    // Attempt text/CSV fallback if HTML/tab-exported .xls, otherwise advise .xlsx or .csv
    const text = await file.text();
    if (text.includes('\t') || text.includes(',')) {
      return mapSpreadsheetRows(parseDelimitedText(text));
    }
    throw new Error('Legacy binary .xls format is not supported directly in browser. Please save as .xlsx or .csv and upload again.');
  }

  const text = await file.text();
  return mapSpreadsheetRows(parseDelimitedText(text));
}

export async function extractStudentsFromFile(file: File): Promise<{
  rows: ExtractedStudentRow[];
  source: 'gemini-vision' | 'spreadsheet';
}> {
  const isImage =
    file.type.startsWith('image/') ||
    /\.(png|jpe?g|webp|heic|heif|bmp|gif)$/i.test(file.name);

  if (isImage) {
    const rows = await extractStudentsFromImage(file);
    return { rows, source: 'gemini-vision' };
  }

  const rows = await extractStudentsFromSpreadsheet(file);
  return { rows, source: 'spreadsheet' };
}
