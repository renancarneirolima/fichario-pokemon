import { findNextEmptySlotIndex as findEmptySlot } from './logica.js';
import {
  clampCurrentPage,
  getMaxBinderSlots,
  getSlotsPerPage,
  getTotalPages,
  saveState,
  spreadStart,
  state,
  ui,
} from './estado.js';
import {
  displayCardNumber,
  extractSetIdFromCardId,
  fetchCatalogCards,
  findSetNameById,
  setCardImage,
} from './catalogo.js';
import {
  addCardToBinder,
  openInspectModal,
  showToast,
  toggleCatalogDrawer,
} from './dialogos.js';
import {
  escapeHtml,
} from './texto.js';
import {
  applyCoverColor,
  CoverEditor,
} from '../capa.js';

export function updateCssVariables() {
  const root = document.documentElement;
  const color = applyCoverColor(root, state);
  document.getElementById('quickCoverColor').value = color;
  document.getElementById('customBinderColorPicker').value = color;
  root.style.setProperty('--binder-stitch', state.binderStitch);
  root.style.setProperty('--columns', state.cols);
  root.style.setProperty('--rows', state.rows);
  root.style.setProperty('--ratio', state.pocketW / state.pocketH);
  root.style.setProperty('--gap', state.useGap ? Math.min(state.gutter * 2, 20) + 'px' : '0px');
  root.dataset.theme = state.themeId;
}

export function renderBinder(withAnimation) {

  const root=document.documentElement;
  root.style.setProperty('--pocket-ratio',state.pocketW+' / '+state.pocketH);
  for(const [name,value] of [['--print-w',state.pocketW],['--print-h',state.pocketH],['--print-gap',state.useGap?state.gutter:0]])root.style.setProperty(name,value+'mm');
  updateCssVariables();
  clampCurrentPage();
  const spp = getSlotsPerPage();
  const totalPages = getTotalPages();
  const maxSlots = getMaxBinderSlots();
  // Atualiza textos de topo e capa
  document.getElementById('formatTitle').textContent = state.title || 'Meu Fichário';
  document.getElementById('binderTitleInput').value = state.title;
  document.getElementById('slotsPerPageBadge').textContent = spp + (spp === 1 ? ' bolso' : ' bolsos');
  document.getElementById('totalPagesInput').value = totalPages;
  document.getElementById('totalCapacityBadge').textContent = maxSlots + (maxSlots === 1 ? ' bolso total' : ' bolsos totais');
  document.getElementById('customColsInput').value = state.cols;
  document.getElementById('customRowsInput').value = state.rows;
  document.getElementById('collectionModeToggle').checked = !!state.collectionMode;
  document.getElementById('showCardNamesToggle').checked = !!state.showCardNames;
  // Contadores de cartas dentro das páginas ativas do fichário
  let ownedCards = 0;
  let missingCards = 0;
  const limitCheck = Math.min(state.slots.length, maxSlots);
  for (let i = 0; i < limitCheck; i++) {
    const item = state.slots[i];
    if (item) {
      if (item.owned === false) missingCards++;
      else ownedCards++;
    }
  }
  // Destaca botões ativos de visualização e personalização
  syncControlButtonsUI();
  const opening = state.currentPage === 0 && state.viewMode === 2;
  const coverOnly = state.currentPage === 0 && state.viewMode === 1 && ui.coverVisible;
  const first = state.currentPage + 1;
  const endPage = Math.min(totalPages, opening ? 1 : state.currentPage + state.viewMode);
  const last = !coverOnly && endPage === totalPages;
  const next = document.getElementById('nextPageBtn');
  const label = document.getElementById('pageLabel');
  label.textContent = opening ? 'Capa e página 1' : coverOnly ? 'Capa' :
    endPage === first ? 'Página ' + first : 'Páginas ' + first + '-' + endPage;
  document.getElementById('prevPageBtn').disabled = opening || coverOnly;
  label.insertAdjacentHTML('beforeend', '<svg aria-hidden="true"><use href="#grid"/></svg>');
  next.innerHTML = '<svg aria-hidden="true"><use href="#' + (last ? 'plus' : 'right') + '"/></svg>';
  next.title = last ? 'Criar página' : 'Próxima página';
  next.disabled = last && totalPages >= 200;
  next.setAttribute('aria-label', last ? 'Criar página' : 'Próxima página');
  const spread = document.getElementById('binderSpreadContainer');
  const focusSlot = document.activeElement?.closest('[data-slot-index]')?.dataset.slotIndex;
  spread.replaceChildren();
  spread.className = 'finish-' + state.pocketFinish;
  const pair = opening || (state.viewMode === 2 && first < totalPages);
  spread.classList.toggle('spread', pair);
  if (pair) {
    const spine = document.createElement('div');
    spine.className = 'spine';
    spine.setAttribute('aria-hidden', 'true');
    spine.innerHTML = '<i></i><i></i><i></i>';
    spread.append(spine);
  }
  // Animate the newly mounted page, keeping the spine in place.
  spread.classList.toggle('page-animate', !!withAnimation);
  if (withAnimation) document.getElementById('binderViewport').scrollTop = 0;
  if (focusSlot) {
    queueMicrotask(() => spread.querySelector('[data-slot-index="' + focusSlot + '"] .pocket-target')?.focus({preventScroll:true}));
  }
  if (opening || coverOnly) {
    spread.classList.add(opening ? 'opening-spread' : 'cover-spread');
    CoverEditor.mount(spread,state,{maxSlots,ownedCards,missingCards});
    if (opening) spread.appendChild(createBinderPageElement(0, 'right'));
    return;
  }
  if (state.viewMode === 1 || totalPages === 1) {
    spread.appendChild(createBinderPageElement(state.currentPage, 'single'));
  } else {
    const leftPageEl = createBinderPageElement(state.currentPage, 'left');
    const rightPageIndex = state.currentPage + 1;
    if (rightPageIndex < totalPages) {
      const rightPageEl = createBinderPageElement(rightPageIndex, 'right');
      spread.appendChild(leftPageEl);
      spread.appendChild(rightPageEl);
    } else {
      // Caso totalPages seja ímpar e o usuário esteja na última folha individual
      spread.appendChild(leftPageEl);
    }
  }
}
// Cria uma folha plástica individual com os bolsos da página `pageIndex`
function createBinderPageElement(pageIndex, side) {
  const spp = getSlotsPerPage();
  const startSlot = pageIndex * spp;
  const sheetClass =
    state.sheetBg === 'white'
      ? 'sheet-white'
      : state.sheetBg === 'transparent'
      ? 'sheet-transparent'
      : 'sheet-black';
  const pageEl = document.createElement('section');
  pageEl.className = 'sheet ' + sheetClass + ' ' + side;
  pageEl.setAttribute('aria-label', 'Página ' + (pageIndex + 1));
  const gridEl = document.createElement('div');
  gridEl.className = 'pocket-grid';
  for (let i = 0; i < spp; i++) {
    const slotIndex = startSlot + i;
    const slotWrap = createPocketSlotElement(slotIndex);
    gridEl.appendChild(slotWrap);
  }
  pageEl.appendChild(gridEl);
  // Rodapé discreto da folha (Número da Página + Intervalo de Bolsos)
  const footer = document.createElement('div');
  footer.className = 'sheet-footer';
  footer.innerHTML =
    '<span>Página ' + (pageIndex + 1) + '</span>' +
    '<span>Bolsos #' + (startSlot + 1) + '–' + (startSlot + spp) + '</span>';
  pageEl.appendChild(footer);
  return pageEl;
}
// Cria um bolso individual (ocupado com carta ou vazio)
function createPocketSlotElement(slotIndex) {
  const card = state.slots[slotIndex] || null;
  const pocket = document.createElement('div');
  pocket.className = 'binder-pocket' +
    (card ? ' has-card' : '') +
    (ui.selectedSlotIndex === slotIndex ? ' slot-targeted' : '') +
    (ui.lastAddedSlotIndex === slotIndex ? ' slot-just-added' : '');
  pocket.dataset.slotIndex = String(slotIndex);
  const target = document.createElement('button');
  target.type = 'button';
  target.className = 'pocket-target';
  target.setAttribute('aria-label', card
    ? 'Ver ' + card.name + ', bolso ' + (slotIndex + 1)
    : 'Adicionar carta ao bolso ' + (slotIndex + 1));
  pocket.append(target);
  if (card) {
    const isMissing = state.collectionMode && card.owned === false;
    const img = document.createElement('img');
    img.draggable = false;
    setCardImage(img, card, 'low');
    img.loading = 'lazy';
    if (isMissing) img.className = 'missing-card-visual';
    pocket.appendChild(img);
    // Película plástica do bolso (Brilho, Fosco ou Holográfico)
    const sheen = document.createElement('div');
    sheen.className = 'pocket-sheen';
    pocket.appendChild(sheen);
    // Botão rápido Tenho / Falta no canto superior esquerdo
    const statusBtn = document.createElement('button');
    statusBtn.type = 'button';
    statusBtn.title = card.owned === false ? 'Faltando — clique para marcar como Tenho' : 'Tenho — clique para marcar como Falta';
    statusBtn.className = 'pocket-status' + (card.owned === false ? ' absent' : '');
    if (card.owned === false) statusBtn.textContent = 'FALTA';
    else statusBtn.innerHTML = '<svg aria-hidden="true"><use href="#check"/></svg>';
    statusBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      card.owned = card.owned === false ? true : false;
      saveState();
      renderBinder(false);
      fetchCatalogCards(true);
    });
    pocket.appendChild(statusBtn);
    // Badge de variante (HOLO, REV, etc.) caso definido
    if (card.variant) {
      const varBadge = document.createElement('span');
      varBadge.className = 'variant';
      varBadge.textContent = card.variant;
      pocket.appendChild(varBadge);
    }
    // Botão rápido remover no hover (canto superior direito)
    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.title = 'Remover carta deste bolso';
    removeBtn.className = 'remove-card';
    removeBtn.innerHTML = '<svg aria-hidden="true"><use href="#close"/></svg>';
    removeBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      state.slots[slotIndex] = null;
      saveState();
      renderBinder(false);
      fetchCatalogCards(true);
      showToast('Carta removida do bolso #' + (slotIndex + 1), 'info');
    });
    pocket.appendChild(removeBtn);
    // Clique abre Modal 3D em Alta Definição
    pocket.addEventListener('click', function () {
      openInspectModal(slotIndex);
    });
  } else {
    target.innerHTML = '<span class="pocket-number">' + String(slotIndex+1).padStart(2,'0') +
      '</span><svg aria-hidden="true"><use href="#plus"/></svg>';
    pocket.addEventListener('click', function () {
      ui.selectedSlotIndex = slotIndex;
      toggleCatalogDrawer(true);
    });
  }
  // Eventos de Drop (receber carta do catálogo ou trocar com outro bolso)
  pocket.addEventListener('dragover', function (e) {
    e.preventDefault();
    pocket.classList.add('drag-over');
  });
  pocket.addEventListener('dragleave', function () {
    pocket.classList.remove('drag-over');
  });
  pocket.addEventListener('drop', function (e) {
    e.preventDefault();
    pocket.classList.remove('drag-over');
    handleDropOnSlot(slotIndex);
  });
  // Rótulo de Nome + Número da Carta logo abaixo do bolso
  if (state.showCardNames && card) {
    const caption = document.createElement('div');
    caption.className = 'pocket-caption';
      caption.innerHTML =
        '<div class="text-[10px] font-semibold truncate" title="' + escapeHtml(card.name) + '">' +
          escapeHtml(card.name) +
        '</div>' +
        '<div class="text-[9px] truncate">' +
          (card.localId ? '#' + escapeHtml(displayCardNumber(card.localId)) : '') +
          (card.setName ? ' • ' + escapeHtml(card.setName) : '') +
        '</div>';
    pocket.appendChild(caption);
  }
  return pocket;
}
// Sincroniza estado visual dos botões de personalização
export function syncControlButtonsUI() {
  const v1 = document.getElementById('view1PageBtn');
  const v2 = document.getElementById('view2PageBtn');
  v1.setAttribute('aria-pressed', state.viewMode === 1);
  v2.setAttribute('aria-pressed', state.viewMode === 2);
  const values = {
    sheet: state.sheetBg, finish: state.pocketFinish, themeId: state.themeId,
    pages: String(getTotalPages()), layout: state.cols + 'x' + state.rows
  };
  for (const btn of document.querySelectorAll('#binderSettings fieldset button')) {
    for (const key of Object.keys(values)) {
      if (key in btn.dataset) btn.setAttribute('aria-pressed', btn.dataset[key] === values[key]);
    }
  }
}

export function normalizeCatalogCardForBinder(rawCard, ownedDefault) {
  const setId = rawCard.setId || (rawCard.set && rawCard.set.id) || extractSetIdFromCardId(rawCard.id);
  return {
    id: rawCard.id,
    localId: rawCard.localId || rawCard.number || '',
    name: rawCard.name || 'Carta Pokémon',
    image: rawCard.image || '',
    directImageSmall: rawCard.directImageSmall || '',
    directImageLarge: rawCard.directImageLarge || '',
    setId: setId,
    setName: rawCard.setName || (rawCard.set && rawCard.set.name) || findSetNameById(setId),
    owned: ownedDefault !== undefined ? ownedDefault : true,
    variant: rawCard.variant || '',
    condition: rawCard.condition || 'NM'
  };
}
export function findNextEmptySlotIndex() {
  return findEmptySlot(state, ui.selectedSlotIndex);
}

export function placeCard(rawCard, idx, owned) {
  const entry = normalizeCatalogCardForBinder(rawCard, owned);
  const spp = getSlotsPerPage();
  const neededPages = Math.floor(idx / spp) + 1;
  if (neededPages > 200 || state.slots[idx]) {showToast('Bolso ocupado ou fichário cheio.', 'info');return;}
  let autoExpanded = false;
  if (neededPages > getTotalPages() && neededPages <= 200) {
    state.totalPages = neededPages;
    autoExpanded = true;
  }
  while (state.slots.length <= idx) {
    state.slots.push(null);
  }
  state.slots[idx] = entry;
  // Navega automaticamente até a página onde a carta entrou se estiver fora de vista
  ui.coverVisible = false;
  const targetPage = Math.floor(idx / spp);
  state.currentPage = spreadStart(targetPage);
  ui.selectedSlotIndex = null;
  ui.lastAddedSlotIndex = idx;
  saveState();
  renderBinder(false);
  // Atualiza o catálogo caso o filtro de status ("Já Tenho" / "Que Faltam") esteja ativo
  if (ui.filterStatus !== 'all') {
    fetchCatalogCards(true);
  }
  setTimeout(() => {
    if (ui.lastAddedSlotIndex === idx) ui.lastAddedSlotIndex = null;
  }, 500);
  showToast(
    entry.name + ' guardada no bolso #' + (idx + 1) + (autoExpanded ? ' (nova página adicionada!)' : '!'),
    'success'
  );
}
function handleDropOnSlot(targetSlotIndex) {
  if (!ui.dragPayload) return;
  if (ui.dragPayload.source === 'catalog') {
    addCardToBinder(ui.dragPayload.card, targetSlotIndex);
  } else if (ui.dragPayload.source === 'binder') {
    const fromIdx = ui.dragPayload.fromSlotIndex;
    if (fromIdx === targetSlotIndex) return;
    while (state.slots.length <= Math.max(fromIdx, targetSlotIndex)) {
      state.slots.push(null);
    }
    const temp = state.slots[targetSlotIndex] || null;
    state.slots[targetSlotIndex] = state.slots[fromIdx];
    state.slots[fromIdx] = temp;
    saveState();
    renderBinder(false);
  }
  ui.dragPayload = null;
}
export function bindCardDragging(turnPage) {
  const viewport = document.getElementById('binderViewport');
  const spread = document.getElementById('binderSpreadContainer');
  let drag = null;
  let timer = null;
  let direction = 0;
  let highlighted = null;

  function setDirection(next) {
    if (next === direction) return;
    clearInterval(timer);
    direction = next;
    if (!next) return;
    timer = setInterval(() => {
      const last = spreadStart(getTotalPages() - 1);
      if (next < 0 ? state.currentPage === 0 : state.currentPage >= last) {
        setDirection(0);
        return;
      }
      turnPage(next);
      updateTarget();
    }, 1000);
  }

  function updateTarget() {
    const hit = document.elementFromPoint(drag.x, drag.y);
    const target = hit && viewport.contains(hit) && hit.closest('.binder-pocket');
    if (highlighted) highlighted.classList.remove('drag-over');
    highlighted = target || null;
    if (highlighted) highlighted.classList.add('drag-over');
    let next = 0;
    if (!target && hit && viewport.contains(hit)) {
      const pages = spread.querySelectorAll('.sheet, .cover-shell');
      if (pages.length && drag.x < pages[0].getBoundingClientRect().left) next = -1;
      if (pages.length && drag.x > pages[pages.length - 1].getBoundingClientRect().right) next = 1;
    }
    setDirection(next);
  }

  function finish() {
    if (!drag) return;
    setDirection(0);
    highlighted?.classList.remove('drag-over');
    highlighted = null;
    drag.ghost?.remove();
    clearTimeout(drag.hold);
    drag.pocket.classList.remove('opacity-50', 'lifted');
    const id = drag.id;
    drag = null;
    if (viewport.hasPointerCapture(id)) viewport.releasePointerCapture(id);
  }

  viewport.addEventListener('pointerdown', event => {
    const pocket = event.target.closest('.binder-pocket.has-card');
    if (drag || !event.isPrimary || event.button !== 0 || !pocket || event.target.closest('button:not(.pocket-target)')) return;
    drag = {id: event.pointerId, pocket, x: event.clientX, y: event.clientY, ghost: null};
    // Em páginas roláveis, deslizar percorre a folha. Segurar inicia a troca.
    if (event.pointerType === 'touch' && viewport.scrollHeight > viewport.clientHeight) {
      drag.hold = setTimeout(() => {
        drag.hold = null;
        pocket.classList.add('lifted');
      }, 270);
    }
  });
  viewport.addEventListener('touchmove', event => {
    if (event.cancelable && drag && !drag.hold) event.preventDefault();
  }, {passive:false});
  window.addEventListener('pointermove', event => {
    if (!drag || event.pointerId !== drag.id) return;
    if (!drag.ghost) {
      if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 6) return;
      if (drag.hold) { finish(); return; }
      viewport.setPointerCapture(drag.id);
      const ghost = drag.pocket.querySelector('img').cloneNode();
      ghost.removeAttribute('class');
      ghost.style.cssText = 'position:fixed;z-index:9999;pointer-events:none;width:72px;height:auto;opacity:.85;transform:translate(-50%,-50%)';
      document.body.appendChild(ghost);
      drag.ghost = ghost;
      drag.pocket.classList.add('opacity-50');
    }
    drag.x = event.clientX;
    drag.y = event.clientY;
    drag.ghost.style.left = drag.x + 'px';
    drag.ghost.style.top = drag.y + 'px';
    updateTarget();
  });
  window.addEventListener('pointerup', event => {
    if (!drag || event.pointerId !== drag.id) return;
    const from = Number(drag.pocket.dataset.slotIndex);
    const hit = drag.ghost && document.elementFromPoint(event.clientX, event.clientY);
    const target = hit && viewport.contains(hit) && hit.closest('.binder-pocket');
    finish();
    if (target && Number(target.dataset.slotIndex) !== from) {
      ui.dragPayload = {source: 'binder', fromSlotIndex: from};
      handleDropOnSlot(Number(target.dataset.slotIndex));
    }
  });
  window.addEventListener('pointercancel', event => { if (drag?.id === event.pointerId) finish(); });
  viewport.addEventListener('lostpointercapture', event => { if (event.target === viewport && drag?.id === event.pointerId) finish(); });
  window.addEventListener('blur', finish);
  window.addEventListener('keydown', event => { if (event.key === 'Escape') finish(); });
}
export function clearPageTurnTimer() {
  if (ui.pageTurnTimer) {
    clearTimeout(ui.pageTurnTimer);
    ui.pageTurnTimer = null;
  }
}
