import {
  BINDER_THEMES,
  baseKey,
  clampCurrentPage,
  defaultState,
  getMaxBinderSlots,
  getSlotsPerPage,
  getTotalPages,
  saveState,
  shelfPrefix,
  spreadStart,
  state,
  storageKey,
  ui,
  validateState,
} from './estado.js';
import {
  displayCardNumber,
  TYPE_API_VALUES,
  extractSetIdFromCardId,
  fetchCatalogCards,
  fetchCatalogUrl,
  normalizeSearch,
  renderSetDropdownOptions,
  setCardImage,
  setCatalogStatusFilter,
  switchCatalogLanguage,
  toggleFilterPopover,
} from './catalogo.js';
import {
  bindCardDragging,
  renderBinder,
  syncControlButtonsUI,
  updateCssVariables,
} from './fichario-view.js';
import {
  closeCustomDialog,
  closeInspectModal,
  findAdjacentOccupiedSlot,
  openCustomDialog,
  openFillMasterSetDialog,
  populateInspectModal,
  showToast,
  toggleCatalogDrawer,
  updateInspectOwnedButtonUI,
} from './dialogos.js';
import {
  downloadPagePhotos,
  exportCollectionJson,
  importCollectionJson,
} from './exportacao.js';
import {
  escapeHtml,
} from './texto.js';

const appearanceKey = 'pokebinder_appearance';
const root = document.documentElement;
const appearanceControls = [];

function applyAppearance(value) {
  root.dataset.appearance = value === 'dark' ? 'dark' : 'light';
  for (const control of appearanceControls) {
    control.checked = root.dataset.appearance === 'dark';
  }
}

function addAppearanceControl(container) {
  const label = document.createElement('label');
  label.className = 'appearance-option';
  const control = document.createElement('input');
  control.type = 'checkbox';
  control.checked = root.dataset.appearance === 'dark';
  control.addEventListener('change', () => {
    applyAppearance(control.checked ? 'dark' : 'light');
    try { localStorage.setItem(appearanceKey, root.dataset.appearance); } catch {}
  });
  appearanceControls.push(control);
  label.append(control, 'Modo escuro');
  container.append(label);
}

try { applyAppearance(localStorage.getItem(appearanceKey)); } catch { applyAppearance('light'); }
addAppearanceControl(document.querySelector('#binderSettings .settings-body'));
addAppearanceControl(document.querySelector('#binderShelf .shelf-header'));
window.addEventListener('storage', event => {
  if (event.key === appearanceKey || event.key === null) applyAppearance(event.newValue);
});

const shelf = document.getElementById('binderShelf');

function openBinder(id) {
  const target = id ? '#binder-' + id : '';
  if (location.hash === target) { shelf.close(); return; }
  location.hash = target;
}
window.addEventListener('hashchange', () => location.reload());


const shelfSearch = document.getElementById('shelfSearch');
function filterBinders() {
  const query = normalizeSearch(shelfSearch.value);
  let count = 0;
  for (const entry of document.querySelectorAll('#shelfItems article')) {
    entry.hidden = !normalizeSearch(entry.querySelector('strong').textContent).includes(query);
    if (!entry.hidden) count++;
  }
  document.getElementById('shelfCount').textContent = count === 0 ? 'Nenhum fichário encontrado' :
    count + (count === 1 ? ' fichário' : ' fichários');
}
shelfSearch.oninput = filterBinders;
document.getElementById('shelfClose').onclick = () => shelf.close();

shelf.addEventListener('click', event => {
  const open = shelf.querySelector('.binder-actions[open]');
  if (open && !open.contains(event.target)) open.open = false;
});
shelf.addEventListener('cancel', event => {
  const open = shelf.querySelector('.binder-actions[open]');
  if (open) {
    event.preventDefault();
    open.open = false;
    open.querySelector('summary').focus();
  }
});
document.getElementById('allBinders').onclick = () => {
  if (!saveState()) return;
  const list = document.getElementById('shelfItems');
  const tile = document.getElementById('createTile');
  list.replaceChildren(tile);
  setCreating(false);
  const keys = [baseKey, ...Object.keys(localStorage).filter(key => key.startsWith(shelfPrefix))];
  for (const key of keys) {
    const raw = localStorage.getItem(key);
    if (!raw) continue;
    let binder;
    try { binder = validateState(JSON.parse(raw)); } catch { continue; }
    const button = document.createElement('button');
    const title = document.createElement('strong');
    const info = document.createElement('small');
    title.textContent = binder.title || 'Meu fichário';
    info.textContent = gridSummary(binder);
    const cards = binder.slots.filter(Boolean);
    const owned = cards.filter(card => card.owned !== false).length;
    const summary = document.createElement('span');
    summary.className = 'collection-summary';
    summary.textContent = owned + ' tenho · ' + (cards.length - owned) + ' faltando';
    const progress = document.createElement('progress');
    progress.max = cards.length || 1;
    progress.value = owned;
    progress.setAttribute('aria-label', 'Cartas que tenho dentre as cadastradas');
    button.append(title, info, progress, summary);
    button.onclick = () => openBinder(key === baseKey ? '' : key.slice(shelfPrefix.length));
    const entry = document.createElement('article');
    const actions = document.createElement('details');
    actions.className = 'binder-actions';
    actions.name = 'shelf-actions';
    const trigger = document.createElement('summary');
    trigger.textContent = '⋮';
    trigger.setAttribute('aria-label', 'Opções de ' + title.textContent);
    const panel = document.createElement('div');
    const rename = document.createElement('button');
    rename.type = 'button';
    rename.textContent = 'Renomear';
    const form = document.createElement('form');
    const input = document.createElement('input');
    input.setAttribute('aria-label','Novo nome do fichário');
    input.maxLength = 120;
    input.required = true;
    const confirm = document.createElement('button');
    confirm.textContent = 'Salvar nome';
    form.append(input, confirm);
    form.hidden = true;
    rename.onclick = () => {
      actions.open = false;
      form.hidden = false;
      input.value = title.textContent;
      input.focus();
      input.select();
    };
    form.onsubmit = event => {
      event.preventDefault();
      const name = input.value.trim();
      if (!name) return;
      try {
        const current = JSON.parse(localStorage.getItem(key));
        current.title = name;
        localStorage.setItem(key,JSON.stringify(current));
      } catch { showToast('Não foi possível salvar o nome.', 'error'); return; }
      if (key === storageKey) { state.title = name; renderBinder(false); }
      title.textContent = name;
      trigger.setAttribute('aria-label', 'Opções de ' + name);
      trigger.focus();
      filterBinders();
      form.hidden = true;
    };
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'delete-binder';
    remove.textContent = 'Excluir';
    remove.onclick = () => {
      actions.open = false;
      trigger.focus();
      if (!window.confirm('Excluir o fichário “' + title.textContent + '” e todas as cartas dele? Essa ação não pode ser desfeita.')) return;
      try {
        const remaining = keys.find(other => other !== key && localStorage.getItem(other));
        if (key === storageKey && !remaining) {
          localStorage.setItem(baseKey, JSON.stringify({...defaultState, slots: [], totalPages: 1}));
        }
        if (key !== storageKey || remaining || key !== baseKey) localStorage.removeItem(key);
        if (key === storageKey) {
          const target = remaining && remaining !== baseKey ? '#binder-' + remaining.slice(shelfPrefix.length) : '';
          if (location.hash === target) location.reload();
          else location.hash = target;
          return;
        }
        entry.remove();
        filterBinders();
      } catch { window.alert('Não foi possível excluir o fichário.'); }
    };
    panel.append(rename, remove);
    actions.append(trigger, panel);
    entry.append(button, actions, form);
    list.append(entry);
  }
  shelfSearch.value = '';
  filterBinders();
  shelf.showModal();
};
const createToggle = document.getElementById('createToggle');
const createForm = document.getElementById('newBinder');
function setCreating(open) {
  createForm.hidden = !open;
  createToggle.hidden = open;
  createToggle.setAttribute('aria-expanded', String(open));
  if (open) document.getElementById('newBinderName').focus();
  else createForm.reset();
}
createToggle.onclick = () => setCreating(true);
document.getElementById('cancelCreate').onclick = () => {
  setCreating(false);
  createToggle.focus();
};
createForm.onsubmit = event => {
  event.preventDefault();
  const input = document.getElementById('newBinderName');
  const title = input.value.trim();
  if (!title) { input.focus(); return; }
  const id = crypto.randomUUID();
  const binder = {...defaultState,title,totalPages:1,slots:[]};
  try { localStorage.setItem(shelfPrefix + id, JSON.stringify(binder)); }
  catch { showToast('Sem espaço para salvar o novo fichário.', 'error'); return; }
  openBinder(id);
};
function gridSummary(binder) {
  return binder.cols + ' × ' + binder.rows + ' · ' + binder.totalPages + (binder.totalPages === 1 ? ' página' : ' páginas');
}

// Altera a quantidade total de páginas preservando cartas existentes com segurança
function setBinderTotalPages(newCount, options) {
  const opts = options || {};
  const clamped = Math.min(200, Math.max(1, parseInt(newCount, 10) || 1));
  const spp = getSlotsPerPage();
  const newCapacity = clamped * spp;
  // Verifica se há cartas ocupadas além da nova quantidade de páginas
  let hiddenCardsCount = 0;
  for (let i = newCapacity; i < state.slots.length; i++) {
    if (state.slots[i]) hiddenCardsCount++;
  }
  if (hiddenCardsCount > 0 && !opts.skipWarning && clamped < getTotalPages()) {
    const settingsDialog = document.getElementById('binderSettings');
    if (settingsDialog.open) settingsDialog.close();
    openCustomDialog({
      title: 'Reduzir para ' + clamped + (clamped === 1 ? ' página?' : ' páginas?'),
      message:
        'Você possui ' + hiddenCardsCount + (hiddenCardsCount === 1 ? ' carta guardada' : ' cartas guardadas') +
        ' após a página ' + clamped + '. Suas cartas NÃO serão apagadas — elas ficarão guardadas em segurança e reaparecerão se você aumentar as páginas novamente.',
      confirmLabel: 'Aplicar ' + clamped + (clamped === 1 ? ' Página' : ' Páginas'),
      onConfirm: function () {
        state.totalPages = clamped;
        if (ui.selectedSlotIndex !== null && ui.selectedSlotIndex >= newCapacity) {
          ui.selectedSlotIndex = null;
        }
        clampCurrentPage();
        saveState();
        renderBinder(true);
        showToast('Fichário ajustado para ' + clamped + (clamped === 1 ? ' página.' : ' páginas.'), 'info');
      }
    });
    // Restaura visualmente o input até o usuário confirmar
    document.getElementById('totalPagesInput').value = getTotalPages();
    return;
  }
  state.totalPages = clamped;
  if (ui.selectedSlotIndex !== null && ui.selectedSlotIndex >= newCapacity) {
    ui.selectedSlotIndex = null;
  }
  clampCurrentPage();
  saveState();
  renderBinder(true);
  if (!opts.silent) {
    showToast('Fichário definido com ' + clamped + (clamped === 1 ? ' página' : ' páginas') + ' (' + newCapacity + ' bolsos).', 'info');
  }
}

export function renderThemeButtons() {
  const container = document.getElementById('themeButtonsContainer');
  container.innerHTML = '';
  BINDER_THEMES.forEach((theme) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.themeId = theme.id;
    btn.className = 'theme-swatch-btn px-2.5 py-1 rounded-xl text-[11px] font-bold text-white shadow flex items-center gap-1 transition hover:scale-105';
    btn.style.backgroundColor = theme.color;
    btn.innerHTML = '<span>' + theme.icon + '</span><span>' + escapeHtml(theme.name) + '</span>';
    btn.addEventListener('click', function () {
      state.themeId = theme.id;
      state.binderColor = theme.color;
      state.binderStitch = theme.stitch;
      state.themeIcon = theme.icon;
      saveState();
      renderBinder(false);
    });
    container.appendChild(btn);
  });
}

const organizeMenu = document.getElementById('organizeMenu');
const organizeStatus = document.getElementById('organizeStatus');
const energyOrder = ['Fire','Fighting','Lightning','Grass','Water','Psychic','Fairy','Dragon','Darkness','Metal','Colorless'];
const swatches = ['#f27657','#b47752','#f0c737','#72b969','#5ea6df','#a487cb','#ed99c2','#cfad49','#52566b','#9ba9af','#eeeae2'];
const choices = document.getElementById('orderChoices');
const editor = document.getElementById('colorEditor');
const list = document.getElementById('colorList');
const title = document.getElementById('organizeTitle');
let sortOrder = energyOrder;
function showColors(open) {
  choices.hidden = open;
  editor.hidden = !open;
  title.textContent = open ? 'Ordem das cores' : 'Organizar as cartas';
  organizeStatus.textContent = '';
  if (!open) return;
  const saved = Array.isArray(state.colorOrder) ? state.colorOrder : [];
  list.replaceChildren();
  for (const type of new Set([...saved.filter(t => energyOrder.includes(t)), ...energyOrder])) {
    const row = document.createElement('li');
    row.dataset.type = type;
    const name = TYPE_API_VALUES[type].label;
    row.innerHTML = '<i aria-hidden="true"></i><span></span><button type="button" class="grip">⠿</button>';
    row.style.setProperty('--swatch', swatches[energyOrder.indexOf(type)]);
    row.querySelector('span').textContent = name;
    row.lastChild.setAttribute('aria-label', 'Mover ' + name + ' com as setas para cima ou para baixo');
    list.append(row);
  }
  list.querySelector('button').focus();
}
document.getElementById('chooseColors').onclick = () => showColors(true);
document.getElementById('cancelColors').onclick = () => {
  showColors(false);
  document.getElementById('chooseColors').focus();
};
organizeMenu.addEventListener('beforetoggle', event => {
  if (event.newState === 'open' && !organizing) showColors(false);
});
list.addEventListener('keydown', event => {
  const row = event.target.closest('li');
  if (!row || organizing || !['ArrowUp','ArrowDown'].includes(event.key)) return;
  event.preventDefault();
  if (event.key === 'ArrowUp') row.previousElementSibling?.before(row);
  else row.nextElementSibling?.after(row);
  event.target.focus();
});
let drag = null;
list.addEventListener('pointerdown', event => {
  const handle = event.target.closest('.grip');
  if (!handle || organizing || drag || event.button !== 0) return;
  event.preventDefault();
  drag = {row:handle.parentNode, id:event.pointerId};
  drag.row.classList.add('moving');
  list.setPointerCapture(event.pointerId);
});
list.addEventListener('pointermove', event => {
  if (!drag || event.pointerId !== drag.id) return;
  const y = event.clientY, box = list.getBoundingClientRect();
  if (y < box.top + 24) list.scrollTop -= 16;
  if (y > box.bottom - 24) list.scrollTop += 16;
  const next = [...list.children].find(row => {
    const rect = row.getBoundingClientRect();
    return row !== drag.row && y < rect.top + rect.height/2;
  });
  if ((next || null) !== drag.row.nextElementSibling) list.insertBefore(drag.row,next || null);
});
list.addEventListener('lostpointercapture', () => {
  drag?.row.classList.remove('moving');
  drag = null;
});
function orderValue(card, mode) {
  if (mode === 'owned') return Number(card.owned === false);
  if (mode === 'date') return card.collectionRelease || null;
  if (mode === 'dex') return card.organizeDex ?? null;
  const rank = sortOrder.indexOf(card.organizeType);
  return rank < 0 ? null : rank;
}
function compareOrganized(a,b,mode) {
  const left = orderValue(a,mode), right = orderValue(b,mode);
  if (left === right) return 0;
  if (left === null) return 1;
  if (right === null) return -1;
  return left < right ? -1 : 1;
}
let organizing = false;
organizeMenu.addEventListener('click', async event => {
  const mode = event.target.closest('[data-order]')?.dataset.order;
  if (!mode || organizing) return;
  if (mode === 'type') sortOrder = Array.from(list.children, row => row.dataset.type);
  const original = state.slots.slice();
  const positions = [];
  original.slice(0,getMaxBinderSlots()).forEach((card,i) => { if (card) positions.push(i); });
  if (positions.length < 2) { organizeStatus.textContent = 'Adicione pelo menos duas cartas ao fichário.'; return; }
  const cards = positions.map(i => original[i]);
  organizing = true;
  const controls = organizeMenu.querySelectorAll('button');
  controls.forEach(button => button.disabled = true);
  try {
    const groups = new Map();
    for (const card of cards) {
      if (mode === 'owned' || (mode === 'date' ? card.collectionRelease : card.organizeDetails)) continue;
      const id = mode === 'date' ? card.setId || extractSetIdFromCardId(card.id) : card.id;
      if (!id) continue;
      if (!groups.has(id)) groups.set(id,[]);
      groups.get(id).push(card);
    }
    const jobs = groups.entries();
    let completed = 0;
    async function worker() {
      for (const [id, group] of jobs) {
        organizeStatus.textContent = 'Consultando dados · ' + completed + '/' + groups.size;
        const route = mode === 'date' ? 'sets/' : 'cards/';
        const response = await fetchCatalogUrl('https://api.tcgdex.net/v2/en/'+route+encodeURIComponent(id));
        if (response.status !== 404 && !response.ok) throw Error();
        const data = response.ok ? await response.json() : {};
        for (const card of group) {
          if (mode === 'date') card.collectionRelease = data.releaseDate || '';
          else {
            card.organizeType = data.types?.[0] || '';
            card.organizeDex = data.dexId?.[0] ?? null;
            card.organizeDetails = true;
          }
        }
        completed++;
      }
    }
    const workers = await Promise.allSettled(Array.from({length:Math.min(4,groups.size)},worker));
    if (workers.some(result => result.status === 'rejected')) throw Error();
    if (original.length !== state.slots.length || original.some((card,i)=>card !== state.slots[i]) ||
        positions.at(-1) >= getMaxBinderSlots()) throw Error();
    const ordered = cards.slice().sort((a,b)=>compareOrganized(a,b,mode));
    positions.forEach((slot,i)=>state.slots[slot]=ordered[i]);
    if (mode === 'type') state.colorOrder = sortOrder.slice();
    const unknown = cards.filter(card=>orderValue(card,mode)===null).length;
    ui.selectedSlotIndex = null;
    saveState();
    renderBinder(false);
    organizeStatus.textContent = unknown ? 'Organizado. Sem informação: '+unknown+' (no final).' : 'Cartas organizadas.';
  } catch {
    organizeStatus.textContent = 'A ordem foi mantida. Confira a conexão e tente novamente.';
  } finally {
    organizing = false;
    controls.forEach(button => button.disabled = false);
  }
});
function bindPageOrganizer() {
  const dialog = document.getElementById('pageOrganizer');
  const list = dialog.querySelector('ol');
  const save = dialog.querySelector('[data-save-pages]');
  let drag = null;
  function refresh() {
    let changed = false;
    Array.from(list.children).forEach((row,i) => {
      row.querySelector('.page-position').textContent = i+1;
      if (Number(row.dataset.page) !== i) changed = true;
    });
    save.disabled = !changed;
  }
  function move(row, target) {
    if (!target || row === target) return;
    if (row.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING) target.after(row);
    else target.before(row);
    refresh();
  }
  document.getElementById('pageLabel').onclick = () => {
    list.replaceChildren();
    const size = getSlotsPerPage();
    for (let page=0; page<getTotalPages(); page++) {
      const row = document.createElement('li');
      row.dataset.page = page;
      row.innerHTML = '<button type="button" class="page-grip"></button><span class="page-position"></span>';
      const preview = row.firstElementChild;
      preview.setAttribute('aria-label','Mover página '+(page+1)+' com as setas');
      preview.style.gridTemplateColumns = 'repeat('+state.cols+',minmax(0,1fr))';
      for (let i=0;i<size;i++) {
        const pocket=document.createElement('span');
        pocket.className='mini-pocket';
        pocket.style.aspectRatio=state.pocketW+' / '+state.pocketH;
        const card=state.slots[page*size+i];
        if (card) {
          const image=new Image();
          image.loading='lazy';
          image.decoding='async';
          image.draggable=false;
          image.title=card.name;
          if (state.collectionMode && card.owned===false) image.style.filter='grayscale(1)';
          setCardImage(image,card,'low');
          pocket.append(image);
        }
        preview.append(pocket);
      }
      list.append(row);
    }
    refresh();
    dialog.showModal();
    list.children[state.currentPage]?.scrollIntoView({block:'nearest'});
  };
  list.addEventListener('keydown', event => {
    const row=event.target.closest('li');
    if (!row || !['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    const columns=getComputedStyle(list).gridTemplateColumns.split(' ').length;
    const delta={ArrowLeft:-1,ArrowRight:1,ArrowUp:-columns,ArrowDown:columns}[event.key];
    move(row,list.children[Array.from(list.children).indexOf(row)+delta]);
    event.target.focus();
  });
  function track() {
    const box=list.getBoundingClientRect();
    const y=drag.y;
    const edge=Math.min(58,box.height/4);
    if (y<box.top+edge) list.scrollTop-=Math.min(18,(box.top+edge-y)/3);
    if (y>box.bottom-edge) list.scrollTop+=Math.min(18,(y-box.bottom+edge)/3);
    const point=Math.max(box.top+2,Math.min(y,box.bottom-2));
    const target=document.elementFromPoint(drag.x,point)?.closest('li');
    if (target && target.parentNode===list) {
      drag.target?.classList.remove('insert-before','insert-after');
      drag.target=target;
      if (target!==drag.row) target.classList.add(
        drag.row.compareDocumentPosition(target)&Node.DOCUMENT_POSITION_FOLLOWING?'insert-after':'insert-before');
    }
    drag.frame=requestAnimationFrame(track);
  }
  function stop(apply) {
    if (!drag) return;
    cancelAnimationFrame(drag.frame);
    drag.row.classList.remove('moving');
    drag.target?.classList.remove('insert-before','insert-after');
    if (apply) move(drag.row,drag.target);
    drag=null;
  }
  list.onpointerdown=event=>{
    const grip=event.target.closest('.page-grip');
    if (!grip || drag || event.button!==0) return;
    event.preventDefault();
    drag={row:grip.closest('li'),id:event.pointerId,x:event.clientX,y:event.clientY};
    drag.row.classList.add('moving');
    list.setPointerCapture(event.pointerId);
    track();
  };
  window.addEventListener('pointermove',event=>{if (drag?.id===event.pointerId) {drag.x=event.clientX;drag.y=event.clientY}});
  window.addEventListener('pointerup',event=>{
    if (drag?.id!==event.pointerId) return;
    drag.x=event.clientX; drag.y=event.clientY;
    cancelAnimationFrame(drag.frame);
    track();
    stop(true);
  });
  window.addEventListener('pointercancel',event=>{if (drag?.id===event.pointerId) stop(false)});
  dialog.onclose=()=>stop(false);
  dialog.querySelector('[data-cancel-pages]').onclick=()=>dialog.close();
  save.onclick=()=>{
    const pages=Array.from(list.children,row=>Number(row.dataset.page));
    const size=getSlotsPerPage(), slots=state.slots.slice();
    const reorder=[];
    for (const page of pages) {
      for (let i=0;i<size;i++) reorder.push(slots[page*size+i] ?? null);
    }
    state.slots=reorder.concat(slots.slice(reorder.length));
    if (!ui.coverVisible || state.currentPage!==0) state.currentPage=spreadStart(pages.indexOf(state.currentPage));
    ui.selectedSlotIndex=null;
    ui.lastAddedSlotIndex=null;
    saveState();
    renderBinder(false);
    dialog.close();
  };
}

function bindCardFinder() {
  const dialog = document.getElementById('cardFinder');
  const query = document.getElementById('finderQuery');
  const status = document.getElementById('finderStatus');
  const results = document.getElementById('finderResults');
  const more = document.getElementById('finderMore');
  let entries = [], matches = [], shown = 0;

  function jump(index) {
    dialog.close();
    state.currentPage = spreadStart(Math.floor(index / getSlotsPerPage()));
    ui.coverVisible = false;
    ui.selectedSlotIndex = null;
    saveState();
    renderBinder(false);
    const pocket = document.querySelector('.binder-pocket[data-slot-index="' + index + '"]');
    pocket.tabIndex = -1;
    pocket.focus({preventScroll: true});
    pocket.scrollIntoView({block: 'nearest', inline: 'nearest'});
  }

  function showMore() {
    const size = getSlotsPerPage();
    for (const {card, index, label} of matches.slice(shown, shown + 50)) {
      const row = document.createElement('button');
      const title = document.createElement('strong');
      const details = document.createElement('small');
      const badge = document.createElement('span');
      title.textContent = label;
      details.textContent = ['Página ' + (1 + Math.floor(index / size)), 'bolso ' + (1 + index % size),
        card.setName || card.setId, card.variant].filter(Boolean).join(' · ');
      badge.textContent = card.owned === false ? 'Falta' : 'Tenho';
      row.append(title, details, badge);
      row.onclick = () => jump(index);
      results.append(row);
      shown++;
    }
    more.hidden = shown >= matches.length;
  }

  function filter() {
    const terms = normalizeSearch(query.value).split(/\s+/);
    matches = entries.filter(({card, text}) =>
      (status.value === 'all' || (status.value === 'missing') === (card.owned === false))
      && terms.every(term => text.includes(term)));
    document.getElementById('finderCount').textContent = !entries.length
      ? 'Nenhuma carta nas páginas ativas. Use Cartas para adicionar.'
      : !matches.length ? 'Nenhuma carta encontrada. Tente outro nome ou filtro.'
      : matches.length + (matches.length === 1 ? ' carta' : ' cartas') + ' · Selecione para ir ao bolso';
    shown = 0;
    results.replaceChildren();
    results.scrollTop = 0;
    showMore();
  }

  document.getElementById('findCard').onclick = () => {
    entries = [];
    state.slots.slice(0, getMaxBinderSlots()).forEach((card, index) => {
      if (!card) return;
      const number = displayCardNumber(card.localId);
      const label = card.name + (number ? ' #' + number : '');
      const text = normalizeSearch([label, card.localId, card.setName, card.setId, card.id].join(' '));
      entries.push({card, index, label, text});
    });
    query.value = '';
    status.value = 'all';
    filter();
    dialog.showModal();
  };
  query.oninput = status.onchange = filter;
  more.onclick = showMore;
}

export function bindAllEvents() {
  bindBinderControls();
  bindFileTools();
  bindCatalogControls();
  bindDialogControls();
}

function bindBinderControls() {
  bindCardFinder();
  window.addEventListener('binder-backup-request', exportCollectionJson);
  bindPageOrganizer();
  // Título editável em tempo real
  const titleInput = document.getElementById('binderTitleInput');
  titleInput.addEventListener('input', function () {
    state.title = titleInput.value;
    document.getElementById('formatTitle').textContent = state.title || 'Meu Fichário';
    const coverTitle=document.querySelector('.cover-title');
    if(coverTitle){coverTitle.textContent=state.title||'Meu Fichário';}
    document.getElementById('binderCoverTitle').textContent = state.title || 'Fichário Pokémon TCG';
    saveState();
  });
  document.getElementById('view1PageBtn').addEventListener('click', function () {
    state.viewModeChosen = true;
    state.viewMode = 1;
    saveState();
    renderBinder(true);
  });
  document.getElementById('view2PageBtn').addEventListener('click', function () {
    state.viewModeChosen = true;
    state.viewMode = 2;
    state.currentPage = spreadStart(state.currentPage);
    saveState();
    renderBinder(true);
  });
  // Painel retrátil de Personalização
  const settings = document.getElementById('binderSettings');
  function syncSettings() {
    const layout = state.cols + 'x' + state.rows;
    settings.querySelectorAll('[data-layout]').forEach(btn =>
      btn.setAttribute('aria-pressed', String(btn.dataset.layout === layout)));
    settings.querySelectorAll('[data-mm]').forEach(input=>input.value=input.dataset.mm==='gutter' && !state.useGap ? 0 : state[input.dataset.mm]);
  }
  document.getElementById('toggleCustomizeBtn').onclick=()=>{syncSettings();settings.showModal();};
  settings.addEventListener('click',event=>{
    if(event.target===settings){settings.close();return;}
    const d=event.target.dataset;
    if(d.layout){[state.cols,state.rows]=d.layout.split('x').map(Number);ui.selectedSlotIndex=null;}
    else return;
    renderBinder(false);saveState();syncSettings();
  });
  settings.addEventListener('change',event=>{
    const input=event.target;
    if(input.dataset.mm){if(!input.value || !input.validity.valid){syncSettings();return;}state[input.dataset.mm]=Number(input.value);if(input.dataset.mm==="gutter")state.useGap=true;}
    else return;
    renderBinder(false);saveState();syncSettings();
  });
  // Botões rápidos de grade (2x2, 3x3, 4x3, 4x4)
  document.querySelectorAll('.grid-preset-btn').forEach((btn) => {
    btn.addEventListener('click', function () {
      const parts = (btn.dataset.grid || '3x3').split('x');
      state.cols = parseInt(parts[0], 10) || 3;
      state.rows = parseInt(parts[1], 10) || 3;
      saveState();
      renderBinder(true);
    });
  });
  // Seletores numéricos de Colunas e Linhas (1 a 6)
  document.getElementById('customColsInput').addEventListener('change', function (e) {
    state.cols = Math.min(6, Math.max(1, parseInt(e.target.value, 10) || 3));
    saveState();
    renderBinder(true);
  });
  document.getElementById('customRowsInput').addEventListener('change', function (e) {
    state.rows = Math.min(6, Math.max(1, parseInt(e.target.value, 10) || 3));
    saveState();
    renderBinder(true);
  });
  // Controle Dedicado de Quantidade Total de Páginas (1 a 200 + botões -/+ + atalhos 10, 20, 40, 80)
  const totalPagesInput = document.getElementById('totalPagesInput');
  totalPagesInput.addEventListener('change', function (e) {
    if (!e.target.validity.valid) { e.target.value=getTotalPages(); return; }
    setBinderTotalPages(e.target.value);
  });
  document.getElementById('decTotalPagesBtn').addEventListener('click', function () {
    setBinderTotalPages(getTotalPages() - 1);
  });
  document.getElementById('incTotalPagesBtn').addEventListener('click', function () {
    setBinderTotalPages(getTotalPages() + 1);
  });
  document.querySelectorAll('.pages-preset-btn').forEach((btn) => {
    btn.addEventListener('click', function () {
      const target = parseInt(btn.dataset.pages, 10) || 10;
      setBinderTotalPages(target);
    });
  });
  // Seletor livre de cor da capa
  document.getElementById('customBinderColorPicker').addEventListener('input', function (e) {
    state.themeId = 'custom';
    state.binderColor = e.target.value;
    state.binderStitch = 'rgba(255, 255, 255, 0.42)';
    state.themeIcon = '✨';
    updateCssVariables();
    syncControlButtonsUI();
    saveState();
  });
  // Cor de fundo da folha plástica
  document.querySelectorAll('.sheet-style-btn').forEach((btn) => {
    btn.addEventListener('click', function () {
      state.sheetBg = btn.dataset.sheet || 'black';
      saveState();
      renderBinder(false);
    });
  });
  // Acabamento dos sleeves (Brilho, Fosco, Holográfico)
  document.querySelectorAll('.finish-style-btn').forEach((btn) => {
    btn.addEventListener('click', function () {
      state.pocketFinish = btn.dataset.finish || 'glossy';
      saveState();
      renderBinder(false);
    });
  });
  // Modo Coleção e Rótulos de Nome nos Bolsos
  document.getElementById('collectionModeToggle').addEventListener('change', function (e) {
    state.collectionMode = e.target.checked;
    saveState();
    renderBinder(false);
  });
  document.getElementById('showCardNamesToggle').addEventListener('change', function (e) {
    state.showCardNames = e.target.checked;
    state.cardLabelPreferenceSet = true;
    saveState();
    renderBinder(false);
  });
  function turnPage(direction) {
    if (state.viewMode === 1 && ui.coverVisible && state.currentPage === 0) {
      if (direction < 0) return;
      ui.coverVisible = false;
    } else if (state.viewMode === 1 && direction < 0 && state.currentPage === 0) {
      ui.coverVisible = true;
    } else {
      ui.coverVisible = false;
      const step = state.currentPage === 0 ? 1 : state.viewMode;
      const target = Math.min(getTotalPages(), state.currentPage + direction * step);
      if (target >= 200) return;
      if (target === getTotalPages()) state.totalPages++;
      state.currentPage = spreadStart(Math.max(0, target));
    }
    ui.selectedSlotIndex = null;
    saveState();
    renderBinder(true);
  }
  bindCardDragging(turnPage);
  document.getElementById('prevPageBtn').onclick = () => turnPage(-1);
  document.getElementById('nextPageBtn').onclick = () => turnPage(1);
}

function bindFileTools() {
  // Menu de Ferramentas (JSON / Marcar Todas / Limpar)
  const toolsBtn = document.getElementById('toolsMenuBtn');
  const toolsDropdown = document.getElementById('toolsDropdown');
  toolsBtn.addEventListener('click', function (e) {
    e.stopPropagation();
    toolsDropdown.classList.toggle('hidden');
  });
  document.addEventListener('click', function () {
    toolsDropdown.classList.add('hidden');
  });
  document.getElementById('exportJsonBtn').addEventListener('click', exportCollectionJson);
  document.getElementById('importJsonInput').addEventListener('change', function (e) {
    if (e.target.files && e.target.files[0]) {
      importCollectionJson(e.target.files[0]);
      e.target.value = '';
    }
  });
  document.getElementById('markAllOwnedBtn').addEventListener('click', function () {
    state.slots.forEach((c) => { if (c) c.owned = true; });
    saveState();
    renderBinder(false);
      fetchCatalogCards(true);
    showToast('Todas as cartas marcadas como "Tenho"!', 'success');
  });
  document.getElementById('clearBinderBtn').addEventListener('click', function () {
    openCustomDialog({
      title: 'Esvaziar Fichário',
      message: 'Tem certeza de que deseja remover todas as cartas atualmente guardadas no fichário? Suas cores, páginas e configurações de grade serão mantidas.',
      confirmLabel: 'Sim, Esvaziar',
      onConfirm: function () {
        state.slots = [];
        state.currentPage = 0;
        saveState();
        renderBinder(true);
      fetchCatalogCards(true);
        showToast('Fichário esvaziado.', 'info');
      }
    });
  });
  // Exportação de imagens das páginas
  document.getElementById('downloadHtmlBtn').addEventListener('click', downloadPagePhotos);
}

function bindCatalogControls() {
  // Gaveta do Catálogo TCG
  document.getElementById('toggleCatalogBtn').addEventListener('click', function () {
    toggleCatalogDrawer();
  });
  document.getElementById('closeCatalogBtn').addEventListener('click', function () {
    toggleCatalogDrawer(false);
  });
  // Botãozinho de Filtro ao Lado da Busca + Controles do Popover
  document.getElementById('toggleFilterPopoverBtn').addEventListener('click', function (e) {
    e.stopPropagation();
    toggleFilterPopover();
  });
  document.getElementById('closeFilterPopoverBtn').addEventListener('click', function () {
    toggleFilterPopover(false);
  });
  document.getElementById('resetAllFiltersBtn').addEventListener('click', async function () {
    ui.filterType = '';
    ui.filterRarity = '';
    ui.filterStatus = 'all';
    document.getElementById('filterTypeSelect').value = '';
    document.getElementById('filterRaritySelect').value = '';
    document.getElementById('setFilterQuickSearch').value = '';
    document.getElementById('catalogSetSelect').value = '';
    if (ui.lang !== 'pt') {
      await switchCatalogLanguage('pt');
    } else {
      renderSetDropdownOptions('', '');
      fetchCatalogCards(true);
    }
    showToast('Filtros do catálogo limpos.', 'info');
  });
  // Idioma do Catálogo (PT-BR vs EN) dentro do popover de filtro
  document.getElementById('langPtBtn').addEventListener('click', function () {
    switchCatalogLanguage('pt');
  });
  document.getElementById('langEnBtn').addEventListener('click', function () {
    switchCatalogLanguage('en');
  });
  // Busca instantânea por nome do Pokémon com debounce
  const searchInput = document.getElementById('catalogSearchInput');
  const clearSearchBtn = document.getElementById('clearSearchBtn');
  searchInput.addEventListener('input', function () {
    clearSearchBtn.classList.toggle('hidden', !searchInput.value);
    if (ui.searchDebounce) clearTimeout(ui.searchDebounce);
    ui.searchDebounce = setTimeout(() => {
      fetchCatalogCards(true);
    }, 320);
  });
  clearSearchBtn.addEventListener('click', function () {
    searchInput.value = '';
    clearSearchBtn.classList.add('hidden');
    fetchCatalogCards(true);
  });
  // Filtro rápido da lista de coleções + seletor de Coleção/Expansão
  document.getElementById('setFilterQuickSearch').addEventListener('input', function (e) {
    const currentSet = document.getElementById('catalogSetSelect').value;
    renderSetDropdownOptions(currentSet, (e.target.value || '').trim().toLowerCase());
  });
  document.getElementById('catalogSetSelect').addEventListener('change', function () {
    fetchCatalogCards(true);
  });
  // Filtros de Tipo de Energia, Raridade/Categoria e Status no Fichário
  document.getElementById('filterTypeSelect').addEventListener('change', function (e) {
    ui.filterType = e.target.value;
    fetchCatalogCards(true);
  });
  document.getElementById('filterRaritySelect').addEventListener('change', function (e) {
    ui.filterRarity = e.target.value;
    fetchCatalogCards(true);
  });
  document.querySelectorAll('.status-filter-btn').forEach((btn) => {
    btn.addEventListener('click', function () {
      setCatalogStatusFilter(btn.dataset.statusFilter || 'all');
    });
  });
  // Botão Preencher Fichário com a Coleção Selecionada
  document.getElementById('fillSetBtn').addEventListener('click', openFillMasterSetDialog);
  // Paginação do Catálogo ("Carregar mais" + rolagem fluida)
  document.getElementById('catalogLoadMoreBtn').addEventListener('click', function () {
    if (!ui.catalogLoading && ui.catalogHasMore) {
      ui.catalogPage++;
      fetchCatalogCards(false);
    }
  });
  const catalogScroll = document.getElementById('catalogScrollArea');
  function loadNextCatalogBatch() {
    if (ui.catalogLoading || !ui.catalogHasMore) return;
    ui.catalogPage++;
    fetchCatalogCards(false);
  }
  let previousTop = 0;
  catalogScroll.addEventListener('scroll', () => {
    const top = catalogScroll.scrollTop;
    const down = top > previousTop;
    previousTop = top;
    if (down && top + catalogScroll.clientHeight >= catalogScroll.scrollHeight - 180) {
      loadNextCatalogBatch();
    }
  }, {passive:true});
  // Em telas altas as nove primeiras cartas podem caber sem barra de rolagem.
  catalogScroll.addEventListener('wheel', event => {
    if (event.deltaY > 0 && catalogScroll.scrollHeight <= catalogScroll.clientHeight + 1) {
      loadNextCatalogBatch();
    }
  }, {passive:true});
  let touchStartY = 0;
  catalogScroll.addEventListener('touchstart', event => {
    touchStartY = event.touches[0].clientY;
  }, {passive:true});
  catalogScroll.addEventListener('touchend', event => {
    if (touchStartY - event.changedTouches[0].clientY > 30 && catalogScroll.scrollHeight <= catalogScroll.clientHeight + 1) {
      loadNextCatalogBatch();
    }
  }, {passive:true});
}

function bindDialogControls() {
  // Controles do Modal 3D de Inspeção
  document.getElementById('closeInspectModalBtn').addEventListener('click', closeInspectModal);
  document.getElementById('cardInspectModal').addEventListener('click', function (e) {
    if (e.target.id === 'cardInspectModal') closeInspectModal();
  });
  document.getElementById('inspectToggleOwnedBtn').addEventListener('click', function () {
    if (ui.inspectingSlotIndex === null) return;
    const c = state.slots[ui.inspectingSlotIndex];
    if (!c) return;
    c.owned = c.owned === false ? true : false;
    updateInspectOwnedButtonUI(c.owned !== false);
    saveState();
    renderBinder(false);
      fetchCatalogCards(true);
  });
  document.getElementById('inspectVariantSelect').addEventListener('change', function (e) {
    if (ui.inspectingSlotIndex === null) return;
    const c = state.slots[ui.inspectingSlotIndex];
    if (!c) return;
    c.variant = e.target.value;
    saveState();
    renderBinder(false);
  });
  document.getElementById('inspectConditionSelect').addEventListener('change', function (e) {
    if (ui.inspectingSlotIndex === null) return;
    const c = state.slots[ui.inspectingSlotIndex];
    if (!c) return;
    c.condition = e.target.value;
    saveState();
  });
  document.getElementById('inspectRemoveCardBtn').addEventListener('click', function () {
    if (ui.inspectingSlotIndex === null) return;
    const idx = ui.inspectingSlotIndex;
    state.slots[idx] = null;
    closeInspectModal();
    saveState();
    renderBinder(false);
      fetchCatalogCards(true);
    showToast('Carta removida do bolso #' + (idx + 1), 'info');
  });
  document.getElementById('inspectPrevCardBtn').addEventListener('click', function () {
    if (ui.inspectingSlotIndex === null) return;
    const prev = findAdjacentOccupiedSlot(ui.inspectingSlotIndex, -1);
    if (prev !== null) populateInspectModal(prev);
  });
  document.getElementById('inspectNextCardBtn').addEventListener('click', function () {
    if (ui.inspectingSlotIndex === null) return;
    const next = findAdjacentOccupiedSlot(ui.inspectingSlotIndex, 1);
    if (next !== null) populateInspectModal(next);
  });
  // Controles do Modal Customizado de Diálogo
  document.getElementById('dialogCancelBtn').addEventListener('click', closeCustomDialog);
  document.getElementById('dialogConfirmBtn').addEventListener('click', function () {
    const cb = ui.dialogCallback;
    closeCustomDialog();
    if (typeof cb === 'function') cb();
  });
  // Atalhos de Teclado (Setas p/ páginas ou cartas no modal, Esc p/ fechar)
  document.addEventListener('keydown', function (e) {
    if (document.querySelector('dialog[open]')) return;
    if (ui.dialogCallback && e.key !== 'Escape') return;
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA')) {
      if (e.key === 'Escape') e.target.blur();
      return;
    }
    if (e.key === 'Escape') {
      closeInspectModal();
      closeCustomDialog();
    } else if (e.key === 'ArrowLeft') {
      if (ui.inspectingSlotIndex !== null) {
        const prev = findAdjacentOccupiedSlot(ui.inspectingSlotIndex, -1);
        if (prev !== null) populateInspectModal(prev);
      } else {
        document.getElementById('prevPageBtn').click();
      }
    } else if (e.key === 'ArrowRight') {
      if (ui.inspectingSlotIndex !== null) {
        const next = findAdjacentOccupiedSlot(ui.inspectingSlotIndex, 1);
        if (next !== null) populateInspectModal(next);
      } else {
        document.getElementById('nextPageBtn').click();
      }
    }
  });
  // Responsividade ao redimensionar janela
  window.addEventListener('resize', function () {
    updateCssVariables();
  });
}
