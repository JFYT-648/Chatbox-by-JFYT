(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = [];

  const clickNav = async (label) => {
    const links = Array.from(document.querySelectorAll('a[href*="/settings/"]'));
    const hit = links.find((a) => (a.innerText || '').trim() === label);
    if (!hit) return 'NAV NOT FOUND: ' + label;
    hit.click();
    await sleep(1500);
    return 'ok';
  };

  // ---- 1. Model provider list ----
  out.push('=== 模型提供方 (Model Provider) ===');
  out.push(await clickNav('模型提供方'));
  const providerItems = Array.from(document.querySelectorAll('[data-testid="settings-provider-item"]')).map((el) =>
    (el.innerText || '').trim()
  );
  out.push('provider rows: ' + JSON.stringify(providerItems, null, 1));
  out.push('has Chatbox AI row: ' + providerItems.some((t) => t.includes('Chatbox AI')));

  // ---- 2. Chat settings: the metadata switch + its expandable help ----
  out.push('');
  out.push('=== 对话设置 (Chat Settings) ===');
  out.push(await clickNav('对话设置'));

  const switches = Array.from(document.querySelectorAll('input[type="checkbox"]')).map((el) => {
    const wrap = el.closest('label') || el.parentElement?.parentElement;
    return (wrap?.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 120);
  });
  out.push('switches found: ' + switches.length);
  out.push(JSON.stringify(switches, null, 1));

  // The collapsed help toggle, and its expanded content.
  const buttons = Array.from(document.querySelectorAll('button'));
  const helpToggle = buttons.find((b) => (b.innerText || '').includes('具体注入了什么') || (b.innerText || '').includes('What gets injected'));
  out.push('help toggle found: ' + Boolean(helpToggle));
  if (helpToggle) {
    out.push('toggle label (collapsed): ' + helpToggle.innerText.trim());
    helpToggle.click();
    await sleep(900);
    const lang = document.documentElement.lang || 'zh';
    const bodyText = document.body.innerText;
    const start = bodyText.indexOf('收起说明') >= 0 ? bodyText.indexOf('收起说明') : bodyText.indexOf('Hide details');
    out.push('--- expanded help text ---');
    out.push(bodyText.slice(start, start + 700));
  }

  return out.join('\n');
})()
