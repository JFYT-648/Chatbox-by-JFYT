(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = [];

  out.push('=== nav link hrefs currently rendered ===');
  const links = Array.from(document.querySelectorAll('a'));
  out.push(JSON.stringify(links.map((a) => ({ href: a.getAttribute('href'), text: (a.innerText || '').trim() })), null, 1));

  // Click by exact visible label, falling back to any ancestor that is clickable.
  const clickLabel = async (label) => {
    const all = Array.from(document.querySelectorAll('a,button,[role="button"]'));
    const hit =
      all.find((el) => (el.innerText || '').trim() === label) ||
      all.find((el) => (el.innerText || '').trim().startsWith(label));
    if (!hit) return 'NOT FOUND: ' + label;
    hit.click();
    await sleep(1600);
    return 'clicked -> ' + location.hash + location.search;
  };

  out.push('');
  out.push('=== click 对话设置 ===');
  out.push(await clickLabel('对话设置'));

  out.push('');
  out.push('=== switches on the Chat Settings pane ===');
  const switches = Array.from(document.querySelectorAll('input[type="checkbox"]')).map((el) => {
    const wrap = el.closest('label') || el.parentElement?.parentElement;
    return (wrap?.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 110);
  });
  out.push('count=' + switches.length);
  out.push(JSON.stringify(switches, null, 1));

  out.push('');
  out.push('=== metadata help toggle ===');
  const buttons = Array.from(document.querySelectorAll('button'));
  const toggle = buttons.find((b) => {
    const t = (b.innerText || '');
    return t.includes('具体注入了什么') || t.includes('What gets injected') || t.includes('收起说明') || t.includes('Hide details');
  });
  out.push('toggle found: ' + Boolean(toggle));
  if (toggle) {
    out.push('collapsed label: ' + JSON.stringify(toggle.innerText.trim()));
    toggle.click();
    await sleep(900);
    out.push('expanded label : ' + JSON.stringify(toggle.innerText.trim()));
    out.push('');
    out.push('--- expanded help content ---');
    const container = toggle.closest('div')?.parentElement || document.body;
    const txt = document.body.innerText;
    const anchor = txt.indexOf('收起说明');
    out.push(txt.slice(anchor, anchor + 800));
  }

  return out.join('\n');
})()
