// A lone, non-numbered line ending in ":" right before a numbered step opens a
// section (same rule as ingredient headers). Mirrored in backend/parser.py.
const HEADING = /(?:^|\n\s*\n)\s*([^\s\d][^\n]*):\s*$/;

// Split a recipe body into numbered steps, their section headings (index-aligned,
// null when a step opens no section) + an optional closing note (paragraphs after the last step)
export function splitBody(body) {
  const chunks = body.split(/\n(?=\d+\.)/);
  const steps = [];
  const headings = [];
  let heading = null;
  chunks.forEach((chunk, ci) => {
    // A heading trailing any chunk but the last belongs to the next step
    let next = null;
    const m = ci < chunks.length - 1 ? chunk.match(HEADING) : null;
    if (m) { next = m[1].trim(); chunk = chunk.slice(0, m.index); }

    const text = chunk.replace(/^\d+\.\s*/, '').trim();
    if (text) { steps.push(text); headings.push(heading); heading = null; }
    if (next) heading = next;
  });
  if (!steps.length) return { steps: [], headings: [], note: [] };

  // The last step ends at its first blank line; everything after is the note
  const [lastStep, ...note] = steps[steps.length - 1]
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  steps[steps.length - 1] = lastStep;
  return { steps, headings, note };
}
