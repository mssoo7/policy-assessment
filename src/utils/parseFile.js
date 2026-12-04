import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { parse } from 'csv-parse/sync';
import * as XLSX from 'xlsx';

// Returns the sheet as an array of objects keyed by the header row.
export async function parseFile(filePath) {
  const extension = path.extname(filePath).toLowerCase();
  const content = await readFile(filePath);

  if (extension === '.csv') {
    return parse(content, { columns: true, skip_empty_lines: true, trim: true, bom: true, relax_column_count: true });
  }

  if (extension === '.xlsx' || extension === '.xls') {
    const workbook = XLSX.read(content, { cellDates: true });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    // raw: false keeps phone/zip as text (leading zeros stay)
    return XLSX.utils.sheet_to_json(sheet, { defval: '', raw: false, dateNF: 'yyyy-mm-dd' });
  }

  throw new Error(`Unsupported file type "${extension}"`);
}
