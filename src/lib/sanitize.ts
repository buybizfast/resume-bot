import 'server-only';
import sanitizeHtml from 'sanitize-html';

const LINKS = { allowedSchemes: ['http', 'https', 'mailto', 'tel'], allowedAttributes: { a: ['href'] } };

/** Plain structure only. Used on resumes going to the AI and on what comes back. */
export function cleanResumeHtml(html: string): string {
  return sanitizeHtml(html, {
    ...LINKS,
    allowedTags: ['h1', 'h2', 'h3', 'p', 'ul', 'ol', 'li', 'a', 'br'],
    transformTags: { h4: 'h3', h5: 'h3', h6: 'h3', div: 'p' },
  }).trim();
}

/** Keeps the editor's formatting. No images, because the Word converter would fetch them. */
export function cleanExportHtml(html: string): string {
  const size = [/^\d{1,3}(?:\.\d+)?(?:px|pt|em|rem|%)$/];
  const color = [/^#[0-9a-f]{3,8}$/i, /^rgba?\([\d\s,.%]+\)$/i, /^[a-z]{3,20}$/i];
  return sanitizeHtml(html, {
    allowedTags: ['h1', 'h2', 'h3', 'h4', 'p', 'div', 'span', 'ul', 'ol', 'li', 'a', 'br', 'hr', 'strong', 'b', 'em', 'i', 'u', 's', 'mark',
      'blockquote', 'table', 'thead', 'tbody', 'tr', 'td', 'th'],
    allowedAttributes: { a: ['href'], '*': ['style'] },
    allowedSchemes: LINKS.allowedSchemes,
    allowedStyles: {
      '*': {
        color, 'background-color': color, 'font-size': size, 'line-height': [/^\d(?:\.\d+)?$/, ...size],
        'text-align': [/^(?:left|right|center|justify)$/], 'font-weight': [/^(?:bold|normal|\d{3})$/],
        'font-style': [/^(?:italic|normal)$/], 'text-decoration': [/^[a-z -]+$/],
        'font-family': [/^[\w\s,'"-]{1,120}$/],
      },
    },
  });
}
