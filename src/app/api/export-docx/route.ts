import { NextRequest, NextResponse } from 'next/server';
import HTMLtoDOCX from 'html-to-docx';
import { errorResponse, MAX, readJson, text, tooMany } from '@/lib/api-input';
import { clientIp, consumeLocal, LOCAL_LIMITS } from '@/lib/limits';
import { cleanExportHtml } from '@/lib/sanitize';

function wrapInDocumentStructure(html: string): string {
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  body {
    font-family: Calibri, 'Segoe UI', Arial, sans-serif;
    font-size: 11pt;
    line-height: 1.4;
    color: #000000;
    margin: 0;
    padding: 0;
  }
  h1 {
    font-size: 20pt;
    font-weight: bold;
    text-align: center;
    margin-bottom: 4pt;
    color: #000000;
  }
  h2 {
    font-size: 13pt;
    font-weight: bold;
    border-bottom: 1px solid #000000;
    padding-bottom: 2pt;
    margin-top: 12pt;
    margin-bottom: 6pt;
    color: #000000;
    text-transform: uppercase;
  }
  h3 {
    font-size: 11pt;
    font-weight: bold;
    margin-top: 8pt;
    margin-bottom: 2pt;
    color: #000000;
  }
  p { margin: 4pt 0; }
  ul { margin: 2pt 0 8pt 0; padding-left: 18pt; }
  li { margin-bottom: 2pt; }
</style>
</head>
<body>
${html}
</body>
</html>`;
}

export async function POST(req: NextRequest) {
  try {
    if (!(await consumeLocal(LOCAL_LIMITS.exportDocx, clientIp(req)))) {
      return tooMany('That is a lot of downloads in one hour. Please try again a bit later.');
    }
    const body = await readJson(req, 600_000);
    const html = cleanExportHtml(text(body, 'html', 'The document', MAX.resumeHtml));

    const wrappedHtml = wrapInDocumentStructure(html);

    const blob = await HTMLtoDOCX(wrappedHtml, null, {
      margin: {
        top: 720,
        right: 720,
        bottom: 720,
        left: 720,
      },
      header: false,
      footer: false,
      font: 'Calibri',
      fontSize: 22,
    });

    // The library gives a Buffer on the server and a Blob in browsers.
    const buffer = new Uint8Array(Buffer.isBuffer(blob) ? blob : await blob.arrayBuffer());

    return new NextResponse(buffer, {
      headers: {
        'Content-Type':
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'Content-Disposition': 'attachment; filename="resume.docx"',
      },
    });
  } catch (error) {
    return errorResponse(error, 'POST /api/export-docx');
  }
}
