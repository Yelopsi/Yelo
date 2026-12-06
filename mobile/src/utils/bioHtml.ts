const HTML_ENTITY_MAP: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  '#39': "'",
  aacute: 'á',
  eacute: 'é',
  iacute: 'í',
  oacute: 'ó',
  uacute: 'ú',
  atilde: 'ã',
  otilde: 'õ',
  ccedil: 'ç',
  acirc: 'â',
  ecirc: 'ê',
  ocirc: 'ô',
  agrave: 'à',
  Aacute: 'Á',
  Eacute: 'É',
  Iacute: 'Í',
  Oacute: 'Ó',
  Uacute: 'Ú',
  Atilde: 'Ã',
  Otilde: 'Õ',
  Ccedil: 'Ç',
  Acirc: 'Â',
  Ecirc: 'Ê',
  Ocirc: 'Ô',
  Agrave: 'À',
  ndash: '–',
  mdash: '—',
  ldquo: '“',
  rdquo: '”',
  lsquo: '‘',
  rsquo: '’',
  bull: '•',
  hellip: '…',
};

function decodeEntitiesOnce(str: string, includeAngles: boolean): string {
  return str
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isNaN(code) ? _ : String.fromCodePoint(code);
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isNaN(code) ? _ : String.fromCodePoint(code);
    })
    .replace(/&([a-zA-Z]+);/g, (full, name) => {
      if (!includeAngles && (name === 'lt' || name === 'gt')) return full;
      return Object.prototype.hasOwnProperty.call(HTML_ENTITY_MAP, name) ? HTML_ENTITY_MAP[name] : full;
    });
}

function decodeHtmlEntitiesDeep(str: string): string {
  let current = str;
  for (let i = 0; i < 5; i++) {
    const next = decodeEntitiesOnce(current, true);
    if (next === current) break;
    current = next;
  }
  return current;
}

/**
 * Converte HTML rico de biografia (ex: Quill) em texto limpo preservando quebras de parágrafo e listas.
 */
export function stripBioHtml(raw?: string | null): string {
  if (!raw) return '';
  let text = decodeHtmlEntitiesDeep(String(raw));

  text = text
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\s*\/\s*(p|div|h[1-6]|blockquote|section|article)\s*>/gi, '\n\n')
    .replace(/<\s*li[^>]*>/gi, '\n• ')
    .replace(/<\s*\/\s*li\s*>/gi, '')
    .replace(/<\s*\/\s*(ul|ol)\s*>/gi, '\n')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/<[^>]*>/g, '');

  // Remove marcadores markdown legados preservando links e snake_case
  text = text
    .replace(/'''([\s\S]*?)'''/g, '$1')
    .replace(/__([^_\n][\s\S]*?)__/g, '$1')
    .replace(/(^|[\s(])\*([^*\n]+?)\*(?=[\s).,!?:;]|$)/gm, '$1$2')
    .replace(/(^|[\s(])_([^_\n]+?)_(?=[\s).,!?:;]|$)/gm, '$1$2')
    .replace(/(^|[\s(])~([^~\n]+?)~(?=[\s).,!?:;]|$)/gm, '$1$2');

  text = decodeEntitiesOnce(text, false);

  return text
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
