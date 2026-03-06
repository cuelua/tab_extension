let selectedImage = null;
let focusPoint = { x: 50, y: 50 };
let isProcessing = false;
let isDragging = false;
let cachedFocusPoint = null;
let focusListenersAttached = false;
let lastUpdateTime = 0;
const THROTTLE_DELAY = 16;
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
const COMPRESSION_STEPS = [0.9, 0.8, 0.7, 0.6, 0.5];

// 多语言支持函数
function getMessage(key) {
  return chrome.i18n.getMessage(key) || key;
}

// 初始化多语言
function initI18n() {
  // 更新标题
  document.getElementById('title').textContent = getMessage('settings');
  document.getElementById('settings').textContent = getMessage('settings');
  
  // 更新带 i18n 类的元素
  document.querySelectorAll('.i18n').forEach(el => {
    const key = el.getAttribute('data-key');
    if (key) {
      el.textContent = getMessage(key);
    }
  });
}

const elements = {
  previewContent: document.getElementById("previewContent"),
  previewUpload: document.getElementById("previewUpload"),
  saveButton: document.getElementById("save"),
  clearButton: document.getElementById("clear"),
  fileInput: document.getElementById("fileInput"),
  focusIndicator: document.getElementById("focusIndicator")
};

function updatePreview(imageUrl, resetFocus = true) {
  elements.previewContent.innerHTML = `<img src="${imageUrl}" alt="" loading="lazy">`;
  elements.previewUpload.classList.add('has-image');
  if (resetFocus) focusPoint = { x: 50, y: 50 };
  elements.focusIndicator.style.display = 'block';
  cachedFocusPoint = elements.focusIndicator.querySelector('.focus-point');
  updateFocusIndicator();
  setupFocusInteraction();
}

function useImageData(imageData) {
  selectedImage = imageData;
  updatePreview(selectedImage);
  isProcessing = false;
}

function handleFileUpload(file) {
  if (!file || !file.type.startsWith('image/') || isProcessing) return;
  isProcessing = true;
  elements.previewContent.innerHTML = '<div class="placeholder loading"/>';
  const reader = new FileReader();
  reader.onload = (e) => {
    if (file.size > MAX_IMAGE_SIZE) {
      const img = new Image();
      img.onload = () => {
        compressAndUseImage(img);
        URL.revokeObjectURL(img.src);
      };
      img.src = e.target.result;
    } else {
      useImageData(e.target.result);
    }
  };
  reader.readAsDataURL(file);
}

function compressAndUseImage(img) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { alpha: false });
  const maxDimension = 4096;
  let { width, height } = img;
  if (width > maxDimension || height > maxDimension) {
    const ratio = Math.min(maxDimension / width, maxDimension / height);
    width = Math.floor(width * ratio);
    height = Math.floor(height * ratio);
  }
  canvas.width = width;
  canvas.height = height;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, width, height);
  tryOptimalCompression(canvas);
}

function tryOptimalCompression(canvas, stepIndex = 0) {
  canvas.toBlob((blob) => {
    if (blob.size <= MAX_IMAGE_SIZE || stepIndex >= COMPRESSION_STEPS.length - 1) {
      const reader = new FileReader();
      reader.onload = (e) => useImageData(e.target.result);
      reader.readAsDataURL(blob);
    } else {
      tryOptimalCompression(canvas, stepIndex + 1);
    }
  }, 'image/jpeg', COMPRESSION_STEPS[stepIndex]);
}

elements.fileInput.addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (file) handleFileUpload(file);
  // 清空input值，以便可以重复选择同一文件
  e.target.value = '';
});

elements.previewUpload.addEventListener('dragover', (e) => {
  e.preventDefault();
  // 如果正在拖动焦点，则不处理文件拖放
  if (!isDragging) {
    e.dataTransfer.dropEffect = 'copy';
  }
});

elements.previewUpload.addEventListener('drop', (e) => {
  e.preventDefault();
  // 如果正在拖动焦点，则不处理文件拖放
  if (isDragging) return;
  
  const file = e.dataTransfer.files[0];
  if (file) handleFileUpload(file);
});

elements.saveButton.addEventListener("click", () => {
  chrome.storage.local.set({
    bgData: selectedImage,
    focusPoint: focusPoint
  }, () => {
    chrome.tabs.query({ url: "*://*/*newtab*" }, (tabs) => {
      tabs.forEach(tab => {
        chrome.tabs.sendMessage(tab.id, { action: 'updateBackground' }, (response) => {
          if (chrome.runtime.lastError) {
            console.log('消息发送失败:', chrome.runtime.lastError.message);
          } else {
            console.log('背景更新成功:', response);
          }
        });
      });
    });
  });
});

function updateFocusIndicator() {
  if (cachedFocusPoint) {
    cachedFocusPoint.style.left = `${focusPoint.x}%`;
    cachedFocusPoint.style.top = `${focusPoint.y}%`;
  }
}

function manageFocusListeners(action) {
  if ((action === 'add' && focusListenersAttached) || (action === 'remove' && !focusListenersAttached)) return;
  const ops = [
    [cachedFocusPoint, 'mousedown', handleMouseDown],
    [cachedFocusPoint, 'touchstart', handleTouchStart],
    [document, 'mousemove', handleMouseMove],
    [document, 'touchmove', handleTouchMove],
    [document, 'mouseup', handleMouseUp],
    [document, 'touchend', handleTouchEnd]
  ];
  ops.forEach(([el, event, handler]) => el?.[`${action}EventListener`](event, handler));
  focusListenersAttached = (action === 'add');
}

const clearFocusListeners = () => manageFocusListeners('remove');
const setupFocusInteraction = () => manageFocusListeners('add');

function toggleDragListeners(enable, isMouse) {
  const events = isMouse ? ['mousemove', 'mouseup'] : ['touchmove', 'touchend'];
  const handlers = isMouse ? [handleMouseMove, handleMouseUp] : [handleTouchMove, handleTouchEnd];
  events.forEach((event, i) => document[`${enable ? 'add' : 'remove'}EventListener`](event, handlers[i]));
}

function startDragging(clientX, clientY, isMouse = true) {
  isDragging = true;
  elements.fileInput.style.pointerEvents = 'none';
  toggleDragListeners(true, isMouse);
  updateFocusPosition(clientX, clientY);
}

function stopDragging(isMouse = true) {
  toggleDragListeners(false, isMouse);
  isDragging = false;
  elements.fileInput.style.pointerEvents = 'auto';
}

function handleMouseDown(e) {
  if (e.button !== 0) return;
  e.preventDefault();
  e.stopPropagation();
  startDragging(e.clientX, e.clientY, true);
}

function handleTouchStart(e) {
  if (e.touches.length !== 1) return;
  e.preventDefault();
  e.stopPropagation();
  const touch = e.touches[0];
  startDragging(touch.clientX, touch.clientY, false);
}

function handleMouseMove(e) {
  if (!isDragging) return;
  e.preventDefault();
  updateFocusPosition(e.clientX, e.clientY);
}

function handleTouchMove(e) {
  if (!isDragging || e.touches.length !== 1) return;
  e.preventDefault();
  const touch = e.touches[0];
  updateFocusPosition(touch.clientX, touch.clientY);
}

const handleMouseUp = () => stopDragging(true);
const handleTouchEnd = () => stopDragging(false);

function updateFocusPosition(clientX, clientY) {
  const now = Date.now();
  if (now - lastUpdateTime < THROTTLE_DELAY) return;
  lastUpdateTime = now;
  const rect = elements.previewContent.getBoundingClientRect();
  const x = ((clientX - rect.left) / rect.width) * 100;
  const y = ((clientY - rect.top) / rect.height) * 100;
  focusPoint.x = Math.max(0, Math.min(100, x));
  focusPoint.y = Math.max(0, Math.min(100, y));
  updateFocusIndicator();
}

const resetPreview = () => {
  elements.previewContent.innerHTML = '<div class="placeholder"></div>';
  selectedImage = null;
  elements.previewUpload.classList.remove('has-image');
  elements.focusIndicator.style.display = 'none';
  focusPoint = { x: 50, y: 50 };
  cachedFocusPoint = null;
  clearFocusListeners();
  isDragging = false;
  elements.fileInput.style.pointerEvents = 'auto';
};

elements.clearButton.addEventListener("click", resetPreview);

chrome.storage.local.get(["bgData", "focusPoint"], (data) => {
  if (data.bgData) {
    selectedImage = data.bgData;
    focusPoint = data.focusPoint || { x: 50, y: 50 };
    updatePreview(data.bgData, false);
  }
});

// 初始化多语言
initI18n();