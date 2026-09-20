(() => {
  const out = [];
  out.push('hash: ' + location.hash);
  out.push('search: ' + location.search);
  out.push('');
  out.push('=== body.innerText (full) ===');
  out.push(document.body.innerText);
  out.push('');
  out.push('=== top-level child structure ===');
  const walk = (el, depth, max) => {
    if (depth > max) return '';
    const cls = (el.className && typeof el.className === 'string' ? el.className : '').slice(0, 80);
    const txt = (el.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 60);
    let s = '  '.repeat(depth) + `<${el.tagName.toLowerCase()}${el.getAttribute('data-testid') ? ' data-testid=' + el.getAttribute('data-testid') : ''}${cls ? ' class=' + cls : ''}> ${txt}\n`;
    if (depth < max) {
      for (const c of Array.from(el.children).slice(0, 12)) s += walk(c, depth + 1, max);
    }
    return s;
  };
  out.push(walk(document.body, 0, 4));
  return out.join('\n');
})()
