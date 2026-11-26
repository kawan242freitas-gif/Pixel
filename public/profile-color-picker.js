(() => {
  const picker = document.querySelector('#colorPicker');
  const square = document.querySelector('#colorPickerSquare');
  const point = document.querySelector('#colorPickerPoint');
  const hueInput = document.querySelector('#colorPickerHue');
  const hexInput = document.querySelector('#colorPickerHex');
  let activeKey = null;
  let hsv = { h: 0, s: 0, v: 0 };

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const normalizeHex = value => {
    const match = String(value).trim().replace(/^#/, '').match(/^([\da-f]{3}|[\da-f]{6})$/i);
    if (!match) return null;
    const digits = match[1].length === 3 ? [...match[1]].map(char => char + char).join('') : match[1];
    return `#${digits.toLowerCase()}`;
  };
  function hexToHsv(hex) {
    const value = normalizeHex(hex) || '#000000';
    const [r, g, b] = [1, 3, 5].map(index => parseInt(value.slice(index, index + 2), 16) / 255);
    const max = Math.max(r, g, b), min = Math.min(r, g, b), delta = max - min;
    let h = 0;
    if (delta) {
      if (max === r) h = ((g - b) / delta) % 6;
      else if (max === g) h = (b - r) / delta + 2;
      else h = (r - g) / delta + 4;
      h = (h * 60 + 360) % 360;
    }
    return { h, s: max ? delta / max : 0, v: max };
  }
  function hsvToHex({ h, s, v }) {
    const c = v * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = v - c;
    const sectors = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]];
    return '#' + sectors[Math.floor(h / 60) % 6].map(channel => Math.round((channel + m) * 255).toString(16).padStart(2, '0')).join('');
  }
  function renderControls() {
    square.style.background = `linear-gradient(to top,#000,transparent),linear-gradient(to right,#fff,hsl(${hsv.h} 100% 50%))`;
    point.style.left = `${hsv.s * 100}%`;
    point.style.top = `${(1 - hsv.v) * 100}%`;
    square.setAttribute('aria-valuetext', `Saturação ${Math.round(hsv.s * 100)}%, brilho ${Math.round(hsv.v * 100)}%`);
    hueInput.value = String(Math.round(hsv.h));
    hexInput.value = (normalizeHex(state[activeKey]) || '#000000').slice(1);
  }
  function applyColor(hex) {
    if (!activeKey) return;
    const normalized = normalizeHex(hex);
    if (!normalized) return;
    state[activeKey] = normalized;
    commit();
    renderControls();
  }
  function closePicker() {
    picker.hidden = true;
    activeKey = null;
  }
  function openPicker(key) {
    if (!picker.hidden && activeKey === key) { closePicker(); return; }
    hidePopup();
    activeKey = key;
    hsv = hexToHsv(state[key]);
    picker.setAttribute('aria-label', key === 'banner' ? 'Selecionar cor do banner' : 'Selecionar cor do fundo');
    picker.hidden = false;
    renderControls();
    const previewLeft = document.querySelector('#sidebar').getBoundingClientRect().right;
    picker.style.left = `${clamp(previewLeft + 8, 8, Math.max(8, innerWidth - picker.offsetWidth - 8))}px`;
    hexInput.focus();
    hexInput.select();
  }
  function updateFromPointer(event) {
    const rect = square.getBoundingClientRect();
    hsv.s = clamp((event.clientX - rect.left) / rect.width, 0, 1);
    hsv.v = 1 - clamp((event.clientY - rect.top) / rect.height, 0, 1);
    applyColor(hsvToHex(hsv));
  }

  document.addEventListener('click', event => {
    const themeButton = event.target.closest('[data-action="theme"]');
    if (themeButton) {
      event.preventDefault();
      event.stopImmediatePropagation();
      let key = event.target.closest('[data-color]')?.dataset.color || themeButton.dataset.color;
      if (!key && themeButton.classList.contains('mini-theme')) {
        const rect = themeButton.getBoundingClientRect();
        key = event.clientY < rect.top + rect.height / 2 ? 'banner' : 'theme';
      }
      openPicker(key || 'theme');
      return;
    }
    if (!picker.hidden && !picker.contains(event.target)) closePicker();
  }, true);
  square.addEventListener('pointerdown', event => {
    square.setPointerCapture(event.pointerId);
    updateFromPointer(event);
  });
  square.addEventListener('pointermove', event => {
    if (event.buttons) updateFromPointer(event);
  });
  square.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    if (event.key === 'ArrowLeft') hsv.s = clamp(hsv.s - .02, 0, 1);
    if (event.key === 'ArrowRight') hsv.s = clamp(hsv.s + .02, 0, 1);
    if (event.key === 'ArrowUp') hsv.v = clamp(hsv.v + .02, 0, 1);
    if (event.key === 'ArrowDown') hsv.v = clamp(hsv.v - .02, 0, 1);
    applyColor(hsvToHex(hsv));
  });
  hueInput.addEventListener('input', () => {
    hsv.h = Number(hueInput.value) % 360;
    applyColor(hsvToHex(hsv));
  });
  hexInput.addEventListener('input', () => {
    const hex = normalizeHex(hexInput.value);
    if (hex) { hsv = hexToHsv(hex); applyColor(hex); }
  });
  hexInput.addEventListener('blur', () => { if (activeKey) renderControls(); });
  picker.querySelectorAll('[data-hex]').forEach(button => button.addEventListener('click', () => {
    hsv = hexToHsv(button.dataset.hex);
    applyColor(button.dataset.hex);
  }));
  document.querySelector('#colorPickerEye').addEventListener('click', async () => {
    if (!window.EyeDropper) return;
    try {
      const { sRGBHex } = await new EyeDropper().open();
      hsv = hexToHsv(sRGBHex);
      applyColor(sRGBHex);
    } catch (_) { /* O usuário cancelou a seleção. */ }
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !picker.hidden) { event.stopImmediatePropagation(); closePicker(); }
  }, true);
  window.addEventListener('resize', closePicker);
})();
