'use strict';
// Passes ChatGPT tab signals to Rachet on this computer only, and brings the tab with
// a finished chat to the front when you click its alert in Rachet. It can show a
// ChatGPT chat; it cannot read, change or close anything.
const RACHET = 'http://127.0.0.1:47823/api/';
const HEADERS = { 'Content-Type': 'application/json', 'X-Ratchet-Local': '1' };
const CHAT = /^https:\/\/chatgpt\.com\/(?:g\/g-p-[0-9a-f]{32}(?:-[A-Za-z0-9-]{1,80})?\/)?c\/([A-Za-z0-9-]{8,80})$/;
const chatId = url => (CHAT.exec(String(url || '')) || [])[1] || '';

// Find the tab that already holds this chat. Tabs are asked one by one; only tabs
// running Rachet's ChatGPT script answer, so no "read your tabs" permission is needed.
async function showChat(url) {
  const wanted = chatId(url);
  if (!wanted) return;
  for (const tab of await chrome.tabs.query({})) {
    let here = '';
    try { here = (await chrome.tabs.sendMessage(tab.id, { type: 'rachet-where' }))?.url; } catch { continue; }
    if (chatId(here) !== wanted) continue;
    await chrome.tabs.update(tab.id, { active: true });
    await chrome.windows.update(tab.windowId, { focused: true });
    return;
  }
  await chrome.tabs.create({ url });
}

// One request stays open with Rachet; Rachet answers it the moment you click an alert.
let listening = false;
async function listen() {
  if (listening) return;
  listening = true;
  try {
    for (;;) {
      const res = await fetch(RACHET + 'browser-focus', { method: 'POST', headers: HEADERS, body: '{}' });
      if (!res.ok) break;
      const { url } = await res.json();
      if (url) await showChat(url).catch(() => { /* tab closed meanwhile */ });
      await chrome.runtime.getPlatformInfo(); // tells the browser this worker is still in use
    }
  } catch { /* Rachet is closed: a ChatGPT tab wakes this up again within 20 seconds. */ }
  listening = false;
}
chrome.runtime.onStartup.addListener(listen);
chrome.runtime.onInstalled.addListener(listen);
listen();

chrome.runtime.onMessage.addListener((msg, sender) => {
  listen();
  if (!msg || msg.type !== 'rachet-chat' || !sender.tab) return;
  fetch(RACHET + 'browser-signal', {
    method: 'POST',
    headers: HEADERS,
    body: JSON.stringify({
      state: msg.state, url: msg.url, title: msg.title,
      visible: msg.visible === true, durationMs: Number(msg.durationMs) || 0
    })
  }).catch(() => { /* Rachet is closed: nothing to do. */ });
});

// "Dodaj do Ratcheta": icon, right-click menu or Alt+Shift+R. Only the tab you clicked is
// sent (address + title). activeTab grants that one tab for that one click; there is no
// access to other tabs or to browsing history.
const ADD_MENU = 'rachet-add-page';
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({ id: ADD_MENU, title: 'Dodaj do Ratcheta', contexts: ['page', 'link'] }, () => void chrome.runtime.lastError);
});
function badge(tabId, text, color) {
  chrome.action.setBadgeBackgroundColor({ tabId, color }).catch(() => {});
  chrome.action.setBadgeText({ tabId, text }).catch(() => {});
  setTimeout(() => chrome.action.setBadgeText({ tabId, text: '' }).catch(() => {}), 2500);
}
async function addPage(tab, url, title) {
  if (!tab || !/^https?:\/\//.test(String(url || ''))) { if (tab) badge(tab.id, '!', '#c0392b'); return; }
  try {
    const res = await fetch(RACHET + 'browser-page', { method: 'POST', headers: HEADERS, body: JSON.stringify({ url, title }) });
    badge(tab.id, res.ok ? '✓' : '!', res.ok ? '#2e7d32' : '#c0392b');
  } catch { badge(tab.id, '!', '#c0392b'); /* Rachet is closed */ }
}
chrome.action.onClicked.addListener(tab => addPage(tab, tab.url, tab.title));
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== ADD_MENU) return;
  // Right-click on a link adds that link (title = its text); elsewhere, the page itself.
  if (info.linkUrl) addPage(tab, info.linkUrl, info.selectionText || '');
  else addPage(tab, tab.url, tab.title);
});
chrome.commands.onCommand.addListener((command, tab) => {
  if (command === 'add-page') addPage(tab, tab?.url, tab?.title);
});
