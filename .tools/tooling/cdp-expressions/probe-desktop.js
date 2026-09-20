(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = [];

  out.push('viewport: ' + window.innerWidth + 'x' + window.innerHeight + '  DPR=' + window.devicePixelRatio);
  out.push('small-screen layout active: ' + window.matchMedia('(max-width: 599.95px)').matches);

  const clickLabel = async (label) => {
    const all = Array.from(document.querySelectorAll('a,button,[role="button"]'));
    const hit =
      all.find((el) => (el.innerText || '').trim() === label) ||
      all.find((el) => (el.innerText || '').trim().startsWith(label));
    if (!hit) return 'NOT FOUND: ' + label;
    hit.click();
    await sleep(1600);
    return 'clicked';
  };

  // Go back to the settings root so the nav renders, if we are on a sub-route.
  location.hash = '#/settings';
  await sleep(1600);

  out.push('');
  out.push('=== [1] settings nav (desktop layout) ===');
  const nav = Array.from(document.querySelectorAll('a[href*="/settings/"]'))
    .map((a) => (a.innerText || '').trim())
    .filter(Boolean);
  out.push(JSON.stringify(nav, null, 1));
  out.push('nav contains "Chatbox AI": ' + nav.some((t) => t.includes('Chatbox AI')));

  out.push('');
  out.push('=== [2] model provider list ===');
  out.push(await clickLabel('模型提供方'));
  const rows = Array.from(document.querySelectorAll('[data-testid="settings-provider-item"]')).map((el) =>
    (el.innerText || '').trim()
  );
  out.push('rows: ' + JSON.stringify(rows));
  out.push('contains Chatbox AI: ' + rows.some((t) => t.includes('Chatbox AI')));

  out.push('');
  out.push('=== [3] chat settings pane ===');
  out.push(await clickLabel('对话设置'));
  const switches = Array.from(document.querySelectorAll('input[type="checkbox"]')).map((el) => {
    const wrap = el.closest('label') || el.parentElement?.parentElement;
    return (wrap?.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 100);
  });
  out.push('switch count=' + switches.length);
  out.push(JSON.stringify(switches, null, 1));

  out.push('');
  out.push('=== [4] metadata help expander ===');
  const buttons = Array.from(document.querySelectorAll('button'));
  const toggle = buttons.find((b) => /具体注入了什么|What gets injected|收起说明|Hide details/.test(b.innerText || ''));
  out.push('toggle present: ' + Boolean(toggle));
  if (toggle) {
    out.push('collapsed: ' + JSON.stringify(toggle.innerText.trim()));
    toggle.click();
    await sleep(900);
    out.push('expanded : ' + JSON.stringify(toggle.innerText.trim()));
    const txt = document.body.innerText;
    const anchor = txt.indexOf('收起说明') >= 0 ? txt.indexOf('收起说明') : txt.indexOf('Hide details');
    out.push('');
    out.push('--- expanded content ---');
    out.push(txt.slice(anchor, anchor + 900));
  }

  return out.join('\n');
})()
