(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // The desktop settings surface opens as a modal driven by a ?settings= search
  // param rather than by pathname, so drive it through the sidebar trigger.
  const trigger = document.querySelector('[data-testid="settings-trigger"]');
  if (!trigger) return 'settings trigger NOT FOUND';
  trigger.click();
  await sleep(1500);

  const text = document.body.innerText;
  const out = [];
  out.push('--- search params ---');
  out.push(location.search || '(none)');

  out.push('');
  out.push('--- settings nav items (rendered) ---');
  const navTexts = Array.from(document.querySelectorAll('a[href*="/settings/"]'))
    .map((a) => (a.innerText || '').trim())
    .filter(Boolean);
  out.push(JSON.stringify(navTexts, null, 1));

  out.push('');
  out.push('--- does "Chatbox AI" appear anywhere in the settings DOM? ---');
  const hasChatboxAi = text.includes('Chatbox AI');
  out.push('innerText contains "Chatbox AI": ' + hasChatboxAi);

  out.push('');
  out.push('--- full settings innerText (first 2000 chars) ---');
  out.push(text.slice(0, 2000));

  return out.join('\n');
})()
