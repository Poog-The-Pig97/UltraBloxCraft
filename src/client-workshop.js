import './client-workshop.css';

const DRAFT_KEY = 'ultrabloxcraft-patcher-draft-v1';
const appearanceControls = {
  accent: document.getElementById('accent-color'),
  scale: document.getElementById('ui-scale'),
  coordinates: document.getElementById('show-coordinates'),
  hotbar: document.getElementById('show-hotbar')
};
const scriptName = document.getElementById('script-name');
const scriptSource = document.getElementById('script-source');
const scripts = [];
let editingId = null;

function setStatus(message, kind = '') {
  const status = document.getElementById('build-status');
  status.textContent = message;
  status.className = `build-status ${kind}`;
}

function appearanceFromControls() {
  return {
    accent: appearanceControls.accent.value,
    scale: Number(appearanceControls.scale.value),
    coordinates: appearanceControls.coordinates.checked,
    hotbar: appearanceControls.hotbar.checked
  };
}

function applyPreview() {
  const accent = appearanceControls.accent.value;
  document.documentElement.style.setProperty('--accent', accent);
  document.getElementById('accent-value').textContent = accent.toUpperCase();
  document.getElementById('scale-value').value = `${appearanceControls.scale.value}%`;
}

function persistDraft() {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({
      appearance: appearanceFromControls(),
      scripts
    }));
  } catch (error) {
    console.error('Unable to save patcher draft', error);
    setStatus('Could not save your draft in this browser.', 'error');
  }
}

function restoreDraft() {
  try {
    const saved = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
    if (!saved) return;
    const appearance = saved.appearance || {};
    if (/^#[0-9a-f]{6}$/i.test(appearance.accent)) appearanceControls.accent.value = appearance.accent;
    if (Number.isFinite(appearance.scale)) appearanceControls.scale.value = String(Math.max(80, Math.min(125, appearance.scale)));
    appearanceControls.coordinates.checked = appearance.coordinates !== false;
    appearanceControls.hotbar.checked = appearance.hotbar !== false;
    if (Array.isArray(saved.scripts)) {
      for (const script of saved.scripts) {
        if (typeof script.name === 'string' && typeof script.code === 'string') {
          scripts.push({
            id: crypto.randomUUID(),
            name: script.name.slice(0, 40),
            code: script.code,
            enabled: script.enabled !== false
          });
        }
      }
    }
  } catch (error) {
    console.error('Unable to restore patcher draft', error);
    setStatus('Saved draft could not be read; starting with defaults.', 'error');
  }
}

function renderScripts() {
  const list = document.getElementById('script-list');
  list.replaceChildren();
  if (!scripts.length) {
    const empty = document.createElement('p');
    empty.className = 'empty-scripts';
    empty.textContent = 'No scripts added yet.';
    list.append(empty);
    return;
  }
  for (const script of scripts) {
    const entry = document.createElement('div');
    entry.className = 'script-entry';
    const enabled = document.createElement('input');
    enabled.type = 'checkbox';
    enabled.checked = script.enabled;
    enabled.setAttribute('aria-label', `Include ${script.name}`);
    enabled.addEventListener('change', () => {
      script.enabled = enabled.checked;
      persistDraft();
    });
    const name = document.createElement('strong');
    name.textContent = script.name;
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.textContent = 'Edit';
    edit.addEventListener('click', () => {
      editingId = script.id;
      scriptName.value = script.name;
      scriptSource.value = script.code;
      document.getElementById('add-script').textContent = 'Update script';
    });
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = 'Remove';
    remove.addEventListener('click', () => {
      const index = scripts.findIndex(item => item.id === script.id);
      if (index >= 0) scripts.splice(index, 1);
      if (editingId === script.id) clearEditor();
      renderScripts();
      persistDraft();
    });
    entry.append(enabled, name, edit, remove);
    list.append(entry);
  }
}

function clearEditor() {
  editingId = null;
  scriptName.value = '';
  scriptSource.value = '';
  document.getElementById('add-script').textContent = 'Add script';
}

function addOrUpdateScript() {
  const name = scriptName.value.trim();
  const code = scriptSource.value.trim();
  if (!name || !code) {
    setStatus('Enter a script name and JavaScript source first.', 'error');
    return;
  }
  try {
    new Function('game', `"use strict";\n${code}`);
  } catch (error) {
    setStatus(`Script syntax error: ${error.message}`, 'error');
    return;
  }
  const existing = scripts.find(script => script.id === editingId);
  if (existing) {
    existing.name = name;
    existing.code = code;
  } else {
    scripts.push({ id: crypto.randomUUID(), name, code, enabled: true });
  }
  renderScripts();
  persistDraft();
  clearEditor();
  setStatus('Script added to your patch.', 'success');
}

function escapeScriptJson(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

async function buildClient() {
  const file = document.getElementById('client-file').files[0];
  if (!file) {
    setStatus('Choose the UltraBloxCraft offline HTML file first.', 'error');
    return;
  }
  const button = document.getElementById('build-client');
  button.disabled = true;
  setStatus('Patching your standalone client…');
  try {
    let html = await file.text();
    if (!html.includes('<title>UltraBloxCraft</title>') || !html.includes('<script type="module">')) {
      throw new Error('That file is not a supported UltraBloxCraft standalone client.');
    }
    html = html.replace(/<script id="ultrabloxcraft-client-patch">[\s\S]*?<\/script>/g, '');
    const configuration = {
      appearance: appearanceFromControls(),
      scripts: scripts.filter(script => script.enabled).map(({ name, code }) => ({ name, code }))
    };
    const injected = `<script id="ultrabloxcraft-client-patch">window.__ULTRABLOXCRAFT_PATCH__=${escapeScriptJson(configuration)};</script>`;
    const moduleScript = '<script type="module">';
    if (!html.includes(moduleScript)) throw new Error('Could not find the game module entry in this HTML file.');
    html = html.replace(moduleScript, `${injected}${moduleScript}`);

    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'UltraBloxCraft-custom.html';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    persistDraft();
    setStatus('Patched client built and downloaded. Open the downloaded HTML file to play.', 'success');
  } catch (error) {
    console.error('Unable to build patched client', error);
    setStatus(error.message || 'Could not build the patched client.', 'error');
  } finally {
    button.disabled = false;
  }
}

appearanceControls.accent.addEventListener('input', applyPreview);
appearanceControls.scale.addEventListener('input', applyPreview);
for (const control of Object.values(appearanceControls)) {
  control.addEventListener('change', persistDraft);
}
document.getElementById('add-script').addEventListener('click', addOrUpdateScript);
document.getElementById('clear-script').addEventListener('click', clearEditor);
document.getElementById('build-client').addEventListener('click', buildClient);
document.getElementById('client-file').addEventListener('change', event => {
  document.getElementById('file-label').textContent = event.target.files[0]?.name || 'Choose UltraBloxCraft offline HTML';
  if (event.target.files[0]) setStatus('Client selected. Tune your options, then build.');
});

restoreDraft();
applyPreview();
renderScripts();
