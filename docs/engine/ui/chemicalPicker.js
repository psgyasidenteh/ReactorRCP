/**
 * Reusable Searchable Chemical Picker Component (Core 8 + 418+ DIPPR/ChemSep SI Compounds).
 * Pure DOM + ES module (zero framework / CDN dependencies).
 */

import { getFluidMeta, getChemicalCategories, searchChemicals, getCatalogStats } from '../thermo/chemicalCatalog.js';

let stylesInjected = false;

function injectStyles() {
  if (stylesInjected || typeof document === 'undefined') return;
  stylesInjected = true;
  const st = document.createElement('style');
  st.id = 'cpick-styles';
  st.textContent = `
    .cpick { position: relative; width: 100%; font-family: inherit; }
    .cpick-row { display: flex; gap: 5px; align-items: center; }
    .cpick-input {
      flex: 1 1 0% !important; min-width: 0 !important; width: auto !important;
      padding: 6px 9px !important;
      border-radius: 9px !important;
      border: 1px solid rgba(89, 28, 109, 0.22);
      background: rgba(255, 255, 255, 0.92);
      color: #211036;
      font-family: inherit; font-size: 10.6px; font-weight: 600;
      outline: none;
    }
    .cpick-input:focus { border-color: #6b2482; box-shadow: 0 0 0 2px rgba(107, 36, 130, 0.12); }
    .cpick-cat {
      width: 112px !important; flex: 0 0 112px !important;
      padding: 6px 6px !important;
      border-radius: 9px !important;
      border: 1px solid rgba(89, 28, 109, 0.20);
      background: rgba(248, 246, 255, 0.92);
      color: #4d155f;
      font-family: inherit; font-size: 9.8px; font-weight: 700;
    }
    .cpick-active {
      display: flex; align-items: center; justify-content: space-between; gap: 6px;
      margin-top: 4px;
      padding: 4px 8px;
      border-radius: 8px;
      background: rgba(107, 36, 130, 0.06);
      border: 1px solid rgba(107, 36, 130, 0.14);
      font-size: 9.5px; color: #2d1b45; font-weight: 700;
    }
    .cpick-active .cp-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .cpick-src {
      flex-shrink: 0;
      padding: 1px 6px; border-radius: 9999px;
      font-size: 8px; font-weight: 800; letter-spacing: 0.3px; text-transform: uppercase;
      background: rgba(8, 145, 178, 0.14); color: #0e7490;
    }
    .cpick-src.core { background: rgba(107, 36, 130, 0.14); color: #591c6d; }
    .cpick-drop {
      display: none;
      position: absolute; left: 0; right: 0; top: calc(100% + 2px);
      z-index: 1200;
      max-height: 230px; overflow-y: auto;
      background: rgba(255, 255, 255, 0.98);
      border: 1px solid rgba(89, 28, 109, 0.28);
      border-radius: 12px;
      box-shadow: 0 18px 36px -10px rgba(24, 15, 38, 0.32);
      padding: 4px;
    }
    .cpick-drop.open { display: block; }
    .cpick-item {
      display: flex; align-items: center; justify-content: space-between; gap: 6px;
      width: 100%; border: none; background: transparent;
      text-align: left; cursor: pointer; font-family: inherit;
      padding: 6px 8px; border-radius: 8px;
      color: #211036;
    }
    .cpick-item:hover, .cpick-item.sel { background: rgba(107, 36, 130, 0.10); }
    .cpick-item .ci-main { min-width: 0; }
    .cpick-item .ci-title { font-size: 10.6px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .cpick-item .ci-sub { font-size: 8.8px; color: #6b647d; margin-top: 1px; }
    .cpick-haz {
      flex-shrink: 0; font-size: 7.5px; font-weight: 800; text-transform: uppercase;
      padding: 1px 5px; border-radius: 9999px;
    }
    .cpick-haz.toxic { background: rgba(220, 38, 38, 0.14); color: #b91c1c; }
    .cpick-haz.flammable { background: rgba(217, 119, 6, 0.15); color: #b45309; }
    .cpick-haz.crystallizing { background: rgba(14, 116, 144, 0.15); color: #0e7490; }
    .cpick-empty { padding: 10px; font-size: 10px; color: #6b647d; text-align: center; }
  `;
  document.head.appendChild(st);
}

function fmtMu(muCp) {
  if (muCp == null || !Number.isFinite(muCp)) return '';
  if (muCp >= 100) return `${muCp.toFixed(0)} cP`;
  if (muCp >= 1) return `${muCp.toFixed(1)} cP`;
  return `${muCp.toFixed(2)} cP`;
}

export function createChemicalPicker({
  containerEl,
  onSelect,
  initialFluidId = 'water',
  placeholder = null,
  showCategory = true,
  allowMixtureLabel = null,
  compact = false,
} = {}) {
  if (!containerEl) return null;
  injectStyles();

  let currentId = initialFluidId;
  let currentCat = 'All';

  const root = document.createElement('div');
  root.className = 'cpick';

  const row = document.createElement('div');
  row.className = 'cpick-row';

  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'cpick-input';
  input.setAttribute('autocomplete', 'off');
  input.setAttribute('aria-label', 'Search chemical database');

  const catSel = document.createElement('select');
  catSel.className = 'cpick-cat';
  catSel.setAttribute('aria-label', 'Chemical category filter');
  if (!showCategory) catSel.style.display = 'none';

  row.appendChild(input);
  if (showCategory) row.appendChild(catSel);

  const activeBar = document.createElement('div');
  activeBar.className = 'cpick-active';
  const activeName = document.createElement('span');
  activeName.className = 'cp-name';
  const activeSrc = document.createElement('span');
  activeSrc.className = 'cpick-src';
  activeBar.appendChild(activeName);
  activeBar.appendChild(activeSrc);

  const drop = document.createElement('div');
  drop.className = 'cpick-drop';
  drop.setAttribute('role', 'listbox');

  root.appendChild(row);
  if (!compact) root.appendChild(activeBar);
  root.appendChild(drop);
  containerEl.innerHTML = '';
  containerEl.appendChild(root);

  const refreshPlaceholder = () => {
    const { totalCount } = getCatalogStats();
    input.placeholder = placeholder || `Search ${totalCount} fluids (e.g. Glycerol, Benzene)...`;
  };

  const refreshCategories = () => {
    const cats = getChemicalCategories();
    catSel.innerHTML = cats
      .map((c) => `<option value="${c}">${c === 'All' ? 'All Cats' : c.split(' ')[0]}</option>`)
      .join('');
    if (cats.includes(currentCat)) catSel.value = currentCat;
    else {
      currentCat = 'All';
      catSel.value = 'All';
    }
  };

  const renderActive = () => {
    if (allowMixtureLabel && currentId === 'recipe_mix') {
      activeName.textContent = allowMixtureLabel;
      activeSrc.textContent = 'DIPPR MIX';
      activeSrc.className = 'cpick-src';
      return;
    }
    const meta = getFluidMeta(currentId);
    activeName.textContent = meta.name;
    activeSrc.textContent = meta.isDippr ? 'DIPPR SI' : 'CORE';
    activeSrc.className = `cpick-src ${meta.isDippr ? '' : 'core'}`;
  };

  const renderList = () => {
    const items = searchChemicals(input.value, { category: currentCat, limit: 60 });
    drop.innerHTML = '';
    if (!items.length) {
      const empty = document.createElement('div');
      empty.className = 'cpick-empty';
      empty.textContent = 'No matching chemicals found.';
      drop.appendChild(empty);
      return;
    }
    for (const m of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `cpick-item${m.id === currentId ? ' sel' : ''}`;
      const subParts = [];
      if (m.isDippr) {
        if (m.tbC != null) subParts.push(`Tb ${m.tbC.toFixed(0)}°C`);
        if (m.rhoRef != null) subParts.push(`ρ ${m.rhoRef.toFixed(0)}`);
        if (m.muRefCp != null) subParts.push(`μ ${fmtMu(m.muRefCp)}`);
        subParts.push(m.category);
      } else {
        subParts.push('Core Model');
        if (m.notes) subParts.push(m.notes.slice(0, 42));
      }
      const hazTag =
        m.hazardClass && m.hazardClass !== 'benign'
          ? `<span class="cpick-haz ${m.hazardClass}">${m.hazardClass === 'flammable' ? 'FLAM' : (m.hazardClass === 'crystallizing' ? 'CRYS' : 'TOXIC')}</span>`
          : '';
      btn.innerHTML = `
        <div class="ci-main">
          <div class="ci-title">${m.name}</div>
          <div class="ci-sub">${subParts.join(' · ')}</div>
        </div>
        ${hazTag}
      `;
      btn.addEventListener('mousedown', (e) => {
        e.preventDefault();
        currentId = m.id;
        input.value = '';
        drop.classList.remove('open');
        renderActive();
        if (onSelect) onSelect(m.id, m);
      });
      drop.appendChild(btn);
    }
  };

  input.addEventListener('focus', () => {
    renderList();
    drop.classList.add('open');
  });
  input.addEventListener('input', () => {
    renderList();
    drop.classList.add('open');
  });
  input.addEventListener('blur', () => {
    setTimeout(() => drop.classList.remove('open'), 140);
  });
  catSel.addEventListener('change', () => {
    currentCat = catSel.value;
    renderList();
    drop.classList.add('open');
    input.focus();
  });

  const onDocClick = (e) => {
    if (!root.contains(e.target)) drop.classList.remove('open');
  };
  document.addEventListener('click', onDocClick);

  refreshPlaceholder();
  refreshCategories();
  renderActive();

  return {
    setValue(fluidId, mixLabel = null) {
      currentId = fluidId || 'water';
      if (mixLabel !== null) allowMixtureLabel = mixLabel;
      renderActive();
    },
    refresh() {
      refreshPlaceholder();
      refreshCategories();
      renderActive();
      if (drop.classList.contains('open')) renderList();
    },
    destroy() {
      document.removeEventListener('click', onDocClick);
      containerEl.innerHTML = '';
    },
  };
}
