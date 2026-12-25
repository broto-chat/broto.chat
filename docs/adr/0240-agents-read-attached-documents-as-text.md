# 0240. Agents read attached documents as text

- Status: accepted
- Date: 2026-12-25

## Context

Attachments reach the agent's folder, but the file reading tool treated everything as UTF-8. A PDF or
an Office file came out as unreadable bytes with no warning, and the machine image has no reader for
them.

## Decision

1. **The same reading tool returns the text** of PDF, DOCX, XLSX and PPTX, and the list of entries of
   a ZIP. No new tool in the prompt.
2. **Extraction happens in the engine**, on the bytes it already gets from the agent's folder, so it
   works with and without a machine and nothing is installed there.
3. **Two dependencies:** `unpdf` for PDF and `fflate` for the ZIP container. The Office XML is read
   by our own small parser.
4. **Never bytes.** A format without a reader, a damaged or protected file returns a sentence saying
   why.
5. **Limits:** 25 MB per document, 50 MB unpacked and 300 PDF pages.
6. Command line brains without a machine keep their own file tools and also get this one.

## Consequences

- The text is content from outside and is wrapped as such, like any file.
- Layout, images, charts and scanned text are not read. There is no OCR.
- A spreadsheet shows the stored values: dates are converted, other number formats are not.
- Extraction runs in the server process.
