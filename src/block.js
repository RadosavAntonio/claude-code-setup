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

// True when the user's own text already holds the wanted lines, so adding our
// block would only duplicate them. Lines are compared after trimming.
function coversLines(text, wanted, { threshold = 1, ignoreComments = false } = {}) {
  const have = new Set((text || '').split('\n').map((l) => l.trim()).filter(Boolean));
  const lines = wanted.split('\n').map((l) => l.trim()).filter((l) => l && !(ignoreComments && l.startsWith('#')));
  if (lines.length === 0) return true;
  return lines.filter((l) => have.has(l)).length / lines.length >= threshold;
}

module.exports = { SH, MD, upsertBlock, coversLines };
