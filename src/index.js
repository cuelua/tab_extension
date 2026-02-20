function loadBackground() {
  chrome.storage.local.get("bgData", (data) => {
    if (data.bgData) {
      document.body.style.backgroundImage = `url(${data.bgData})`;
    }
  });
}

chrome.storage.onChanged.addListener((changes, namespace) => {
  if (namespace === 'local' && changes.bgData) {
    if (changes.bgData.newValue) {
      document.body.style.backgroundImage = `url(${changes.bgData.newValue})`;
    } else {
      document.body.style.backgroundImage = 'none';
    }
  }
});

chrome.runtime.onMessage.addListener((message, sendResponse) => {
  if (message.action === 'updateBackground') {
    loadBackground();
    sendResponse({ status: 'success' });
  }
  return true;
});

function setupThemeListener() {
  const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
  function reloadFavicon() {
    const favicon = document.querySelector('link[rel="icon"]');
    if (favicon) {
      const timestamp = new Date().getTime();
      favicon.href = `resources/images/logo.svg?v=${timestamp}`;
    }
  }
  mediaQuery.addEventListener('change', reloadFavicon);
  reloadFavicon();
}

loadBackground();
setupThemeListener();