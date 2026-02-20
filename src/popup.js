let selectedImage = null;
let isProcessing = false;
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
const COMPRESSION_STEPS = [0.9, 0.8, 0.7, 0.6, 0.5];
const elements = {
  previewContent: document.getElementById("previewContent"),
  previewUpload: document.getElementById("previewUpload"),
  saveButton: document.getElementById("save"),
  clearButton: document.getElementById("clear"),
  fileInput: document.getElementById("fileInput")
};

function updatePreview(imageUrl) {
  elements.previewContent.innerHTML = `<img src="${imageUrl}" alt="背景预览" loading="lazy">`;
  elements.previewUpload.classList.add('has-image');
  selectedImage = imageUrl;
}

function handleFileUpload(file) {
  if (!file || !file.type.startsWith('image/') || isProcessing) return;
  isProcessing = true;
  elements.previewContent.innerHTML = '<div class="placeholder loading"/>';
  if (file.size > MAX_IMAGE_SIZE) {
    processLargeImage(file);
  } else {
    const reader = new FileReader();
    reader.onload = (e) => {
      selectedImage = e.target.result;
      updatePreview(selectedImage);
      isProcessing = false;
    };
    reader.readAsDataURL(file);
  }
}

function processLargeImage(file) {
  const reader = new FileReader();
  reader.onload = (e) => {
    const img = new Image();
    img.onload = () => {
      compressAndUseImage(img);
      URL.revokeObjectURL(img.src);
    };
    img.src = e.target.result;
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
  const format = 'image/jpeg';
  const quality = COMPRESSION_STEPS[stepIndex];
  canvas.toBlob((blob) => {
    if (blob.size <= MAX_IMAGE_SIZE || stepIndex >= COMPRESSION_STEPS.length - 1) {
      const reader = new FileReader();
      reader.onload = (e) => {
        selectedImage = e.target.result;
        updatePreview(selectedImage);
        isProcessing = false;
      };
      reader.readAsDataURL(blob);
    } else {
      tryOptimalCompression(canvas, stepIndex + 1);
    }
  }, format, quality);
}

elements.fileInput.addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (file) handleFileUpload(file);
});

elements.previewUpload.addEventListener('dragover', (e) => e.preventDefault());
elements.previewUpload.addEventListener('drop', (e) => {
  e.preventDefault();
  const file = e.dataTransfer.files[0];
  if (file) handleFileUpload(file);
});

elements.saveButton.addEventListener("click", () => {
  chrome.storage.local.set({
    bgData: selectedImage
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

elements.clearButton.addEventListener("click", () => {
  elements.previewContent.innerHTML = '<div class="placeholder">+</div>';
  selectedImage = null;
  elements.previewUpload.classList.remove('has-image');
});

chrome.storage.local.get("bgData", (data) => {
  if (data.bgData) {
    selectedImage = data.bgData;
    updatePreview(data.bgData);
  }
});