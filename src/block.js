'use strict';

// A managed block is a region between two marker lines. We only ever touch the
// text between our own markers, so a user's own content around it is safe, and
// running again replaces the block instead of duplicating it.

const SH = { start: '# >>> claude-code-setup >>>', end: '# <<< claude-code-setup <<<' };
const MD = { start: '<!-- >>> claude-code-setup >>> -->', end: '<!-- <<< claude-code-setup <<< -->' };

function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

function upsertBlock(text, body, markers) {
  const block = `${markers.start}\n${body.replace(/\s+$/, '')}\n${markers.end}`;
  const re = new RegExp(`${escapeRe(markers.start)}[\\s\\S]*?${escapeRe(markers.end)}`);
  const current = text || '';
  if (re.test(current)) return current.replace(re, () => block);
  const sep = current === '' ? '' : current.endsWith('\n') ? '\n' : '\n\n';
  return `${current}${sep}${block}\n`;
}

module.exports = { SH, MD, upsertBlock };
