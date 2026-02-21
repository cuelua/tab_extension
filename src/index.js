const setBg = (url) => document.body.style.backgroundImage = url ? `url(${url})` : 'none';
const setPos = (pos) => document.body.style.backgroundPosition = pos ? `${pos.x}% ${pos.y}%` : 'center';

const loadBg = () => chrome.storage.local.get(["bgData", "focusPoint"], (data) => {
  setBg(data.bgData);
  setPos(data.focusPoint);
});

chrome.storage.onChanged.addListener((changes, namespace) => {
  if (namespace !== 'local') return;
  if (changes.bgData) {
    setBg(changes.bgData.newValue);
    changes.bgData.newValue && chrome.storage.local.get("focusPoint", (data) => setPos(data.focusPoint));
  }
  changes.focusPoint?.newValue && setPos(changes.focusPoint.newValue);
});

chrome.runtime.onMessage.addListener((message, sendResponse) => {
  if (message.action === 'updateBackground') {
    loadBg();
    sendResponse({ status: 'success' });
  }
  return true;
});

const reloadFavicon = (() => {
  const favicon = document.querySelector('link[rel="icon"]');
  return () => favicon && (favicon.href = `resources/images/logo.svg?v=${Date.now()}`);
})();

window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', reloadFavicon);

loadBg();
reloadFavicon();