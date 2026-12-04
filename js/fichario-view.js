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
  CoverEditor,
} from '../capa.js';

export function updateCssVariables() {
  const root = document.documentElement;
  root.style.setProperty('--binder-color', state.binderColor);
  root.style.setProperty('--binder-accent', state.binderAccent);
  root.style.setProperty('--binder-stitch', state.binderStitch);
  root.style.setProperty('--zoom', '1');
  // Base responsiva ao número de colunas e tamanho de tela
  const isMobile = window.innerWidth < 640;
  let basePx = isMobile ? 96 : 134;
  if (state.cols >= 5) basePx = isMobile ? 72 : 104;
  else if (state.cols === 4) basePx = isMobile ? 82 : 118;
  else if (state.cols <= 2) basePx = isMobile ? 120 : 158;
  root.style.setProperty('--base-slot-w', basePx + 'px');
}

export function renderBinder(withAnimation) {

  const root=document.documentElement;
  root.dataset.format='normal';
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
  document.getElementById('binderCoverTitle').textContent = state.title || 'Fichário Pokémon TCG';
  document.getElementById('binderThemeBadgeIcon').textContent = state.themeIcon || '🔥';
  document.getElementById('binderGridBadge').textContent =
    'Grade ' + state.cols + '×' + state.rows + ' • ' + totalPages + (totalPages === 1 ? ' pág.' : ' págs.');
  document.getElementById('slotsPerPageBadge').textContent = spp + (spp === 1 ? ' bolso' : ' bolsos');
  document.getElementById('totalPagesInput').value = totalPages;
  document.getElementById('totalCapacityBadge').textContent = maxSlots + (maxSlots === 1 ? ' bolso total' : ' bolsos totais');
  document.getElementById('customColsInput').value = state.cols;
  document.getElementById('customRowsInput').value = state.rows;
  document.getElementById('customBinderColorPicker').value = state.binderColor;
  document.getElementById('collectionModeToggle').checked = !!state.collectionMode;
  document.getElementById('showCardNamesToggle').checked = !!state.showCardNames;
  // Contadores de cartas dentro das páginas ativas do fichário
  let totalCards = 0;
  let ownedCards = 0;
  let missingCards = 0;
  const limitCheck = Math.min(state.slots.length, maxSlots);
  for (let i = 0; i < limitCheck; i++) {
    const item = state.slots[i];
    if (item) {
      totalCards++;
      if (item.owned === false) missingCards++;
      else ownedCards++;
    }
  }
  document.getElementById('statsCounterBadge').textContent = totalCards + '/' + maxSlots + ' bolsos';
  document.getElementById('ownedCounterBadge').textContent = 'Tenho: ' + ownedCards;
  const missingWrap = document.getElementById('missingCounterWrap');
  if (missingCards > 0) {
    missingWrap.classList.remove('hidden');
    document.getElementById('missingCounterBadge').textContent = 'Falta: ' + missingCards;
  } else {
    missingWrap.classList.add('hidden');
  }
  // Destaca botões ativos de visualização e personalização
  syncControlButtonsUI();
  const opening = state.currentPage === 0 && state.viewMode === 2;
  const coverOnly = state.currentPage === 0 && state.viewMode === 1 && ui.coverVisible;
  const first = state.currentPage + 1;
  const endPage = Math.min(totalPages, opening ? 1 : state.currentPage + state.viewMode);
  const last = !coverOnly && endPage === totalPages;
  const next = document.getElementById('nextPageBtn');
  document.getElementById('pageLabel').textContent = opening ? 'Capa e página 1' : coverOnly ? 'Capa' :
    endPage === first ? 'Página ' + first : 'Páginas ' + first + '-' + endPage;
  document.getElementById('prevPageBtn').disabled = opening || coverOnly;
  next.textContent = last ? '+' : '›';
  next.disabled = last && totalPages >= 200;
  next.setAttribute('aria-label', last ? 'Criar página' : 'Próxima página');
  const spread = document.getElementById('binderSpreadContainer');
  spread.innerHTML = '';
  spread.className = 'flex items-stretch justify-center relative finish-' + state.pocketFinish + (withAnimation ? ' page-animate' : '');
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
      const spineEl = document.createElement('div'); spineEl.style.width = '10px';
      const rightPageEl = createBinderPageElement(rightPageIndex, 'right');
      spread.appendChild(leftPageEl);
      spread.appendChild(spineEl);
      spread.appendChild(rightPageEl);
    } else {
      // Caso totalPages seja ímpar e o usuário esteja na última folha individual
      spread.appendChild(leftPageEl);
    }
  }
}
// Cria a lombada central (com argolas metálicas 3D ou costura Pro sem argolas)
function createBinderSpineElement() {
  const spine = document.createElement('div');
  if (state.spineStyle === 'rings') {
    spine.className = 'w-7 sm:w-10 flex flex-col items-center justify-around py-8 relative select-none shrink-0 z-20';
    const bar = document.createElement('div');
    bar.className = 'binder-ring-bar absolute inset-y-3 w-3 sm:w-3.5 rounded-full';
    spine.appendChild(bar);
    for (let r = 0; r < 3; r++) {
      const ring = document.createElement('div');
      ring.className = 'metallic-ring';
      spine.appendChild(ring);
    }
  } else {
    // Pasta Pro sem argolas (costura central escura flexível)
    spine.className = 'w-3 sm:w-4 bg-gradient-to-r from-black/65 via-slate-800/70 to-black/65 shadow-inner mx-0.5 rounded-sm shrink-0';
  }
  return spine;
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
  const radiusClass =
    side === 'left'
      ? 'rounded-l-2xl rounded-r-md'
      : side === 'right'
      ? 'rounded-r-2xl rounded-l-md'
      : 'rounded-2xl';
  const pageEl = document.createElement('div');
  pageEl.className = sheetClass + ' ' + radiusClass + ' p-2.5 sm:p-4 flex flex-col justify-between relative transition-colors';
  const gridEl = document.createElement('div');
  gridEl.className = 'pocket-grid';
  gridEl.style.setProperty('--columns',state.cols);
  gridEl.style.display = 'grid';
  gridEl.style.gridTemplateColumns = 'repeat(' + state.cols + ', var(--slot-w))';
  gridEl.style.gap = state.useGap ? 'calc('+state.gutter+'px * var(--zoom))' : '0';
  for (let i = 0; i < spp; i++) {
    const slotIndex = startSlot + i;
    const slotWrap = createPocketSlotElement(slotIndex);
    gridEl.appendChild(slotWrap);
  }
  pageEl.appendChild(gridEl);
  // Rodapé discreto da folha (Número da Página + Intervalo de Bolsos)
  const footer = document.createElement('div');
  const textMutedClass = state.sheetBg === 'white' ? 'text-slate-500' : 'text-slate-400/80';
  footer.className = 'mt-2.5 pt-1.5 border-t border-current/10 flex items-center justify-between text-[10px] font-medium ' + textMutedClass;
  footer.innerHTML =
    '<span>Página ' + (pageIndex + 1) + '</span>' +
    '<span>Bolsos #' + (startSlot + 1) + '–' + (startSlot + spp) + '</span>';
  pageEl.appendChild(footer);
  return pageEl;
}
// Cria um bolso individual (ocupado com carta ou vazio)
function createPocketSlotElement(slotIndex) {
  const card = state.slots[slotIndex] || null;
  const container = document.createElement('div');
  container.className = 'flex flex-col items-center';
  container.style.width = 'var(--slot-w)';
  const pocket = document.createElement('div');
  pocket.className = 'binder-pocket group cursor-pointer overflow-hidden flex items-center justify-center' +
    (card ? ' has-card' : '') +
    (ui.selectedSlotIndex === slotIndex ? ' slot-targeted' : '') +
    (ui.lastAddedSlotIndex === slotIndex ? ' slot-just-added' : '');
  pocket.dataset.slotIndex = String(slotIndex);
  if (card) {
    pocket.style.touchAction = 'none';
    const isMissing = state.collectionMode && card.owned === false;
    const img = document.createElement('img');
    img.draggable = false;
    setCardImage(img, card, 'low');
    img.loading = 'lazy';
    img.className = 'w-[95%] h-[95%] object-contain rounded-[6px] pointer-events-none select-none transition-transform duration-200 group-hover:scale-[1.03]' +
      (isMissing ? ' missing-card-visual' : '');
    pocket.appendChild(img);
    // Película plástica do bolso (Brilho, Fosco ou Holográfico)
    const sheen = document.createElement('div');
    sheen.className = 'pocket-sheen absolute inset-0 pointer-events-none z-10 rounded-[inherit]';
    pocket.appendChild(sheen);
    // Botão rápido Tenho / Falta no canto superior esquerdo
    const statusBtn = document.createElement('button');
    statusBtn.type = 'button';
    statusBtn.title = card.owned === false ? 'Faltando — clique para marcar como Tenho' : 'Tenho — clique para marcar como Falta';
    if (card.owned === false) {
      statusBtn.className = 'absolute top-1.5 left-1.5 z-20 px-1.5 py-0.5 rounded-md text-[9px] font-extrabold bg-slate-900/90 text-amber-300 border border-amber-400/50 shadow transition hover:bg-amber-400 hover:text-slate-950';
      statusBtn.textContent = 'FALTA';
    } else {
      statusBtn.className = 'absolute top-1.5 left-1.5 z-20 w-5 h-5 rounded-full text-[10px] bg-emerald-500/90 text-white shadow flex items-center justify-center opacity-0 group-hover:opacity-100 transition hover:bg-emerald-400';
      statusBtn.innerHTML = '<i class="fa-solid fa-check"></i>';
    }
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
      varBadge.className = 'absolute bottom-1.5 right-1.5 z-20 px-1.5 py-0.5 rounded bg-purple-600/90 text-[8px] font-extrabold text-white shadow pointer-events-none';
      varBadge.textContent = card.variant;
      pocket.appendChild(varBadge);
    }
    // Botão rápido remover no hover (canto superior direito)
    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.title = 'Remover carta deste bolso';
    removeBtn.className = 'absolute top-1.5 right-1.5 z-20 w-5 h-5 rounded-full bg-rose-600/90 hover:bg-rose-500 text-white text-[10px] shadow flex items-center justify-center opacity-0 group-hover:opacity-100 transition';
    removeBtn.innerHTML = '<i class="fa-solid fa-xmark"></i>';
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
    // Bolso Vazio
    const emptyInner = document.createElement('div');
    const emptyColor = state.sheetBg === 'white' ? 'text-slate-400' : 'text-slate-500/70';
    emptyInner.className = 'flex flex-col items-center justify-center gap-1 pointer-events-none transition group-hover:scale-110 ' + emptyColor;
    emptyInner.innerHTML =
      '<i class="fa-solid fa-plus text-xs opacity-60 group-hover:opacity-100 group-hover:text-amber-400"></i>' +
      '<span class="text-[9px] font-semibold opacity-65">#' + (slotIndex + 1) + '</span>';
    pocket.appendChild(emptyInner);
    const sheen = document.createElement('div');
    sheen.className = 'pocket-sheen absolute inset-0 pointer-events-none z-10 rounded-[inherit]';
    pocket.appendChild(sheen);
    // Clicar em um bolso vazio seleciona-o para receber a próxima carta clicada no catálogo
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
  container.appendChild(pocket);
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
  return container;
}
// Sincroniza estado visual dos botões de personalização
export function syncControlButtonsUI() {
  const v1 = document.getElementById('view1PageBtn');
  const v2 = document.getElementById('view2PageBtn');
  if (state.viewMode === 1) {
    v1.className = 'px-2.5 py-1 rounded-lg text-xs font-bold transition flex items-center gap-1.5 bg-amber-500 text-slate-950 shadow';
    v2.className = 'px-2.5 py-1 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 text-slate-300 hover:text-white';
  } else {
    v2.className = 'px-2.5 py-1 rounded-lg text-xs font-bold transition flex items-center gap-1.5 bg-amber-500 text-slate-950 shadow';
    v1.className = 'px-2.5 py-1 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 text-slate-300 hover:text-white';
  }
  const currentGridKey = state.cols + 'x' + state.rows;
  document.querySelectorAll('.grid-preset-btn').forEach((btn) => {
    const active = btn.dataset.grid === currentGridKey;
    btn.classList.toggle('border-amber-400', active);
    btn.classList.toggle('bg-amber-500/20', active);
    btn.classList.toggle('text-amber-300', active);
  });
  document.querySelectorAll('.sheet-style-btn').forEach((btn) => {
    const active = btn.dataset.sheet === state.sheetBg;
    btn.classList.toggle('ring-2', active);
    btn.classList.toggle('ring-sky-400', active);
  });
  document.querySelectorAll('.finish-style-btn').forEach((btn) => {
    const active = btn.dataset.finish === state.pocketFinish;
    btn.classList.toggle('ring-2', active);
    btn.classList.toggle('ring-amber-400', active);
  });
  document.querySelectorAll('.spine-style-btn').forEach((btn) => {
    const active = btn.dataset.spine === state.spineStyle;
    btn.classList.toggle('ring-2', active);
    btn.classList.toggle('ring-amber-400', active);
    btn.classList.toggle('text-amber-300', active);
  });
  document.querySelectorAll('.theme-swatch-btn').forEach((btn) => {
    const active = btn.dataset.themeId === state.themeId;
    btn.classList.toggle('ring-2', active);
    btn.classList.toggle('ring-white', active);
  });
  document.querySelectorAll('.pages-preset-btn').forEach((btn) => {
    const active = parseInt(btn.dataset.pages, 10) === getTotalPages();
    btn.classList.toggle('border-sky-400', active);
    btn.classList.toggle('bg-sky-500/20', active);
    btn.classList.toggle('text-sky-300', active);
  });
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
  // Se o usuário selecionou um bolso específico, usa ele
  if (ui.selectedSlotIndex !== null) {
    if (!state.slots[ui.selectedSlotIndex] && ui.selectedSlotIndex < getMaxBinderSlots()) return ui.selectedSlotIndex;
  }
  const spp = getSlotsPerPage();
  const maxSlots = getMaxBinderSlots();
  const visibleStart = state.currentPage * spp;
  const visibleCount = state.currentPage === 0 ? spp : spp * state.viewMode;
  const visibleEnd = Math.min(visibleStart + visibleCount, maxSlots);
  // Prioriza o primeiro bolso livre na página visível atual
  for (let i = visibleStart; i < visibleEnd; i++) {
    if (!state.slots[i]) return i;
  }
  // Procura o primeiro bolso livre dentro do limite total de páginas do fichário
  for (let i = 0; i < maxSlots; i++) {
    if (!state.slots[i]) return i;
  }
  // Se todas as páginas estiverem 100% cheias, retorna o próximo índice para auto-expansão
  let next = maxSlots;
  while (next < 200*spp && state.slots[next]) next++;
  return next;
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
      const pages = spread.children;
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
    drag.pocket.classList.remove('opacity-50');
    const id = drag.id;
    drag = null;
    if (viewport.hasPointerCapture(id)) viewport.releasePointerCapture(id);
  }

  viewport.addEventListener('pointerdown', event => {
    const pocket = event.target.closest('.binder-pocket.has-card');
    if (drag || !event.isPrimary || event.button !== 0 || !pocket || event.target.closest('button')) return;
    drag = {id: event.pointerId, pocket, x: event.clientX, y: event.clientY, ghost: null};
  });
  window.addEventListener('pointermove', event => {
    if (!drag || event.pointerId !== drag.id) return;
    if (!drag.ghost) {
      if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 6) return;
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
