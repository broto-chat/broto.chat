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
5. **Limits:** 25 MB per document, 50 MB unpacked, 300 PDF pages, 2 million characters of text, 30 s
   and 1 GB of memory per extraction. The memory limit does not apply on Windows. At most 2 extractions run at once and the others wait;
   the 30 s count from when the process starts.
6. Command line brains without a machine keep their own file tools and also get this one.

## Consequences

- The text is content from outside and is wrapped as such, like any file.
- Layout, images, charts and scanned text are not read. There is no OCR.
- A spreadsheet shows the stored values: dates are converted, other number formats are not.
- Extraction runs in a separate process, so a heavy document does not take the engine down with it.
