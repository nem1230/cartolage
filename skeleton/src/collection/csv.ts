/** Quote a field per RFC 4180 when it contains a comma, quote, CR, or LF. */
export function escapeCsvField(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** Join rows into CSV text with CRLF line endings (no trailing newline). */
export function formatCsv(rows: readonly (readonly string[])[]): string {
  return rows.map((r) => r.map(escapeCsvField).join(',')).join('\r\n');
}

/** Small RFC 4180 reader. Handles quoted fields, doubled quotes, CRLF/LF/CR row breaks. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let hasContent = false;

  const endField = (): void => {
    row.push(field);
    field = '';
  };
  const endRow = (): void => {
    endField();
    rows.push(row);
    row = [];
    hasContent = false;
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text.charAt(i);
    if (inQuotes) {
      if (ch === '"') {
        if (text.charAt(i + 1) === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
      hasContent = true;
    } else if (ch === ',') {
      endField();
      hasContent = true;
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text.charAt(i + 1) === '\n') i++;
      endRow();
    } else {
      field += ch;
      hasContent = true;
    }
  }
  if (hasContent || field !== '' || row.length > 0) endRow();
  return rows;
}
