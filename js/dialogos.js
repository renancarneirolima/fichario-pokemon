import {
  getSlotsPerPage,
  getTotalPages,
  saveState,
  spreadStart,
  state,
  ui,
} from './estado.js';
import {
  catalogHasImage,
  displayCardNumber,
  fetchCatalogCards,
  loadLocalCatalog,
  getCatalogCards,
  getLocalCatalog,
  matchesCatalogQuery,
  normalizeSearch,
  setCardImage,
  setCatalogImage,
  toggleFilterPopover,
} from './catalogo.js';
import {
  findNextEmptySlotIndex,
  normalizeCatalogCardForBinder,
  placeCard,
  renderBinder,
} from './fichario-view.js';
import {
  escapeHtml,
} from './texto.js';

export function addCardToBinder(rawCard, targetSlotIndex) {
  const idx = typeof targetSlotIndex === 'number' ? targetSlotIndex : findNextEmptySlotIndex();
  const dialog = document.getElementById('ownershipDialog');
  if (dialog.open) return;
  dialog.returnValue = '';
  dialog.onclose = () => {
    if (['owned','missing'].includes(dialog.returnValue)) {
      placeCard(rawCard, idx, dialog.returnValue === 'owned');
    }
  };
  dialog.showModal();
}

/* ========================================================================
   9. PREENCHER FICHÁRIO COM UMA COLEÇÃO INTEIRA (MASTER SET)
   ======================================================================== */
export function openFillMasterSetDialog() {
  const set = ui.currentSetDetail;
  if (!set?.cards.length) {
    showToast('Selecione uma coleção com cartas carregadas primeiro.', 'info');
    return;
  }
  const cards = set.cards.filter(card => catalogHasImage(card, ui.lang));
  const count = cards.length;
  if (!count) { showToast('Nenhuma carta com imagem disponível.', 'info'); return; }
  const setName = ui.currentSetDetail.name || ui.currentSetDetail.id;
  const spp = getSlotsPerPage();
  document.querySelector('input[name="fillModeRadio"][value="append"]').checked = true;
  openCustomDialog({
    title: 'Preencher fichário',
    message: 'Adicionar coloca as ' + count + ' cartas de “' + setName +
      '” após o último bolso ocupado e mantém o nome do fichário. Substituir apaga todas as cartas atuais e muda o nome para “Master Set — ' + setName + '”.',
    showFillOptions: true,
    confirmLabel: 'Preencher ' + count + ' cartas',
    onConfirm: function () {
      const modeRadio = document.querySelector('input[name="fillModeRadio"]:checked');
      const ownedRadio = document.querySelector('input[name="fillOwnedRadio"]:checked');
      const replace = modeRadio?.value === 'replace';
      const markOwned = !ownedRadio || ownedRadio.value === 'owned';
      const preparedCards = cards.map(c => normalizeCatalogCardForBinder(c, markOwned));
      let end = replace ? -1 : state.slots.length - 1;
      while (end >= 0 && !state.slots[end]) end--;
      if (end + 1 + preparedCards.length > 200 * spp) {
        showToast('A coleção ultrapassa a capacidade desta grade.', 'error');
        return;
      }
      if (!markOwned) state.collectionMode = true;
      if (replace) {
        state.slots = preparedCards;
        state.currentPage = 0;
        state.title = 'Master Set — ' + setName;
        const reqPages = Math.min(200, Math.max(1, Math.ceil(preparedCards.length / spp)));
        if (reqPages > getTotalPages()) {
          state.totalPages = reqPages;
        }
      } else {
        state.slots = state.slots.slice(0, end + 1).concat(preparedCards);
        const reqPages = Math.min(200, Math.max(1, Math.ceil(state.slots.length / spp)));
        if (reqPages > getTotalPages()) {
          state.totalPages = reqPages;
        }
      }
      saveState();
      renderBinder(true);
      fetchCatalogCards(true);
      showToast(preparedCards.length + ' cartas de "' + setName + '" organizadas no fichário!', 'success');
    }
  });
}
/* ========================================================================
   10. MODAL DE INSPEÇÃO 3D HOLOGRÁFICA EM ALTA RESOLUÇÃO
   ======================================================================== */
export async function openInspectModal(slotIndex) {
  const card = state.slots[slotIndex];
  if (!card) return;
  ui.inspectingSlotIndex = slotIndex;
  const modal = document.getElementById('cardInspectModal');
  modal.showModal();
  await populateInspectModal(slotIndex);
}
export async function populateInspectModal(slotIndex) {
  const card = state.slots[slotIndex];
  if (!card) return;
  ui.inspectingSlotIndex = slotIndex;
  reset3DTilt();
  const imgEl = document.getElementById('inspectCardImg');
  setCardImage(imgEl, card, 'high');
  document.getElementById('inspectCardName').textContent = card.name || 'Carta Pokémon';
  document.getElementById('inspectSetInfo').textContent =
    (card.setName || ' Pokémon TCG') + (card.localId ? ' • #' + displayCardNumber(card.localId) : '');
  document.getElementById('inspectSlotPositionBadge').textContent = 'Bolso #' + (slotIndex + 1);
  document.getElementById('inspectNumberField').textContent = card.localId ? '#' + displayCardNumber(card.localId) : '-';
  document.getElementById('inspectTypesField').textContent = 'Carregando...';
  document.getElementById('inspectIllustratorField').textContent = 'Carregando...';
  document.getElementById('inspectCategoryBadge').textContent = 'Pokémon TCG';
  document.getElementById('inspectRarityBadge').textContent = 'Oficial';
  document.getElementById('inspectHpBadge').classList.add('hidden');
  document.getElementById('inspectAttacksBox').classList.add('hidden');
  document.getElementById('inspectVariantSelect').value = card.variant || '';
  document.getElementById('inspectConditionSelect').value = card.condition || 'NM';
  updateInspectOwnedButtonUI(card.owned !== false);
  // Habilita/desabilita navegação entre cartas guardadas no fichário
  document.getElementById('inspectPrevCardBtn').disabled = findAdjacentOccupiedSlot(slotIndex, -1) === null;
  document.getElementById('inspectNextCardBtn').disabled = findAdjacentOccupiedSlot(slotIndex, 1) === null;
  document.getElementById('inspectPrevCardBtn').classList.toggle('opacity-40', findAdjacentOccupiedSlot(slotIndex, -1) === null);
  document.getElementById('inspectNextCardBtn').classList.toggle('opacity-40', findAdjacentOccupiedSlot(slotIndex, 1) === null);
  // Busca detalhes ricos da carta na TCGdex (HP, Raridade, Tipos, Ilustrador, Ataques)
  if (!card.id) {
    document.getElementById('inspectTypesField').textContent = '—';
    document.getElementById('inspectIllustratorField').textContent = '—';
    return;
  }
  const cacheKey = ui.lang + ':' + card.id;
  let detail = ui.cardDetailsCache[cacheKey];
  if (!detail) {
    try {
      let res = await fetch('https://api.tcgdex.net/v2/' + ui.lang + '/cards/' + encodeURIComponent(card.id));
      if (!res.ok && ui.lang !== 'en') {
        res = await fetch('https://api.tcgdex.net/v2/en/cards/' + encodeURIComponent(card.id));
      }
      if (res.ok) {
        detail = await res.json();
        ui.cardDetailsCache[cacheKey] = detail;
      }
    } catch {
      // Mantém dados básicos se offline
    }
  }
  // Garante que o usuário ainda está inspecionando este mesmo bolso
  if (ui.inspectingSlotIndex !== slotIndex) return;
  if (!detail) {
    document.getElementById('inspectTypesField').textContent = '-';
    document.getElementById('inspectIllustratorField').textContent = '-';
    return;
  }
  if (detail.category) {
    document.getElementById('inspectCategoryBadge').textContent = detail.category;
  }
  if (detail.rarity) {
    document.getElementById('inspectRarityBadge').textContent = detail.rarity;
  }
  if (detail.hp) {
    const hpBadge = document.getElementById('inspectHpBadge');
    hpBadge.textContent = 'HP ' + detail.hp;
    hpBadge.classList.remove('hidden');
  }
  const totalOfficial = detail.set && detail.set.cardCount
    ? (detail.set.cardCount.official || detail.set.cardCount.total)
    : null;
  if (detail.localId) {
    document.getElementById('inspectNumberField').textContent =
      '#' + displayCardNumber(detail.localId) + (totalOfficial ? ' / ' + totalOfficial : '');
  }
  if (detail.set && detail.set.name) {
    document.getElementById('inspectSetInfo').textContent =
      detail.set.name + (detail.localId ? ' • #' + displayCardNumber(detail.localId) : '');
    if (!card.setName) {
      card.setName = detail.set.name;
      saveState();
    }
  }
  document.getElementById('inspectTypesField').textContent =
    Array.isArray(detail.types) && detail.types.length > 0 ? detail.types.join(', ') : (detail.trainerType || '-');
  document.getElementById('inspectIllustratorField').textContent = detail.illustrator || 'The Pokémon Company';
  // Ataques e habilidades
  const attacksList = document.getElementById('inspectAttacksList');
  attacksList.innerHTML = '';
  const hasAttacks = Array.isArray(detail.attacks) && detail.attacks.length > 0;
  if (hasAttacks) {
    document.getElementById('inspectAttacksBox').classList.remove('hidden');
    detail.attacks.forEach((atk) => {
      const row = document.createElement('div');
      row.className = 'attack';
      row.innerHTML =
        '<div class="flex items-center justify-between font-semibold">' +
          '<span>' + escapeHtml(atk.name || 'Ataque') + '</span>' +
          (atk.damage ? '<span>' + escapeHtml(String(atk.damage)) + '</span>' : '') +
        '</div>' +
        (atk.effect ? '<p>' + escapeHtml(atk.effect) + '</p>' : '');
      attacksList.appendChild(row);
    });
  } else if (detail.effect) {
    document.getElementById('inspectAttacksBox').classList.remove('hidden');
    attacksList.innerHTML = '<p>' + escapeHtml(detail.effect) + '</p>';
  }
}
export function updateInspectOwnedButtonUI(isOwned) {
  const btn = document.getElementById('inspectToggleOwnedBtn');
  btn.setAttribute('aria-pressed', isOwned);
  btn.title = isOwned ? 'Marcar como falta' : 'Marcar como tenho';
  btn.innerHTML = isOwned
    ? '<svg aria-hidden="true"><use href="#check"/></svg>Tenho na coleção'
    : 'Não tenho';
}
export function findAdjacentOccupiedSlot(fromIndex, direction) {
  let i = fromIndex + direction;
  while (i >= 0 && i < state.slots.length) {
    if (state.slots[i]) return i;
    i += direction;
  }
  return null;
}
export function closeInspectModal() {
  document.getElementById('cardInspectModal').close();
  document.querySelector('[data-slot-index="' + ui.inspectingSlotIndex + '"] .pocket-target')?.focus({preventScroll:true});
  ui.inspectingSlotIndex = null;
}
// Física de inclinação 3D e reflexo holográfico no modal
export function setup3DCardInteractions() {
  const stage = document.getElementById('inspect3DStage');
  const cardEl = document.getElementById('inspect3DCard');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  function handleMove(clientX, clientY) {
    if (reduce.matches) return;
    const rect = stage.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    const rotateY = ((x - 0.5) * 34).toFixed(2) + 'deg';
    const rotateX = ((0.5 - y) * 34).toFixed(2) + 'deg';
    cardEl.classList.remove('is-resetting');
    cardEl.style.setProperty('--rx', rotateX);
    cardEl.style.setProperty('--ry', rotateY);
    cardEl.style.setProperty('--mx', (x * 100).toFixed(1) + '%');
    cardEl.style.setProperty('--my', (y * 100).toFixed(1) + '%');
    cardEl.style.setProperty('--pointer-opacity', '1');
  }
  stage.addEventListener('mousemove', function (e) {
    handleMove(e.clientX, e.clientY);
  });
  stage.addEventListener('mouseleave', reset3DTilt);
  stage.addEventListener('touchmove', function (e) {
    if (!reduce.matches && e.touches && e.touches[0]) {
      e.preventDefault();
      handleMove(e.touches[0].clientX, e.touches[0].clientY);
    }
  }, { passive: false });
  stage.addEventListener('touchend', reset3DTilt);
}
function reset3DTilt() {
  const cardEl = document.getElementById('inspect3DCard');
  cardEl.classList.add('is-resetting');
  cardEl.style.setProperty('--rx', '0deg');
  cardEl.style.setProperty('--ry', '0deg');
  cardEl.style.setProperty('--mx', '50%');
  cardEl.style.setProperty('--my', '50%');
  cardEl.style.setProperty('--pointer-opacity', '0');
}

export function openCustomDialog(opts) {
  const modal = document.getElementById('customDialogModal');
  document.getElementById('dialogTitle').textContent = opts.title || 'Confirmar';
  document.getElementById('dialogMessage').textContent = opts.message || '';
  document.getElementById('dialogConfirmBtn').classList.toggle('destructive', !!opts.destructive);
  document.getElementById('dialogConfirmBtn').textContent = opts.confirmLabel || 'Confirmar';
  document.getElementById('dialogFillOptions').classList.toggle('hidden', !opts.showFillOptions);
  ui.dialogCallback = opts.onConfirm || null;
  modal.showModal();
}
export function closeCustomDialog() {
  document.getElementById('customDialogModal').close();
  ui.dialogCallback = null;
}
export function showToast(message, type) {
  const container = document.getElementById('toastContainer');
  const toast = document.createElement('div');
  toast.className = 'toast ' + type;
  toast.textContent = message;
  // Avisos também ficam visíveis dentro dos diálogos da camada superior.
  const active = document.querySelector('dialog:modal');
  (active || document.body).append(container);
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(8px)';
    setTimeout(() => toast.remove(), 300);
  }, 2600);
}

const picker = document.getElementById('picker');
const drawer = document.getElementById('catalogDrawer');
const compact = matchMedia('(max-width: 900px)');

function syncDrawer() {
  const modal = !drawer.hidden && compact.matches;
  document.querySelector('main').inert = modal;
  document.querySelector('.mast').inert = modal;
  if (modal) {
    drawer.setAttribute('role', 'dialog');
    drawer.setAttribute('aria-modal', 'true');
  } else {
    drawer.removeAttribute('role');
    drawer.removeAttribute('aria-modal');
  }
}
compact.addEventListener('change', syncDrawer);
document.getElementById('cardInspectModal').oncancel = closeInspectModal;
document.getElementById('customDialogModal').oncancel = closeCustomDialog;

const field = name => document.getElementById('picker' + name);
const chosen = new Map();
let matches = [], shown = 0;

export function toggleCatalogDrawer(forceState) {
  if (forceState === true && picker.open) return;
  if (forceState === false || picker.open) {
    if (!drawer.hidden) {
      if (ui.filterPopoverOpen) toggleFilterPopover(false);
      drawer.hidden = true;
      syncDrawer();
      document.getElementById('toggleCatalogBtn').focus();
    }
    if (picker.open) picker.close();
    return;
  }
  chosen.clear();
  field('Query').value = '';
  field('Lang').value = ui.lang;
  field('Page').textContent = 'Página ' + (state.currentPage + 1);
  field('Start').options[2].disabled = ui.selectedSlotIndex === null;
  field('Start').value = ui.selectedSlotIndex === null ? 'first' : 'slot';
  field('Message').textContent = '';
  renderChosen();
  picker.showModal();
  refreshSets();
  field('Query').focus();
}
picker.onclose = () => {
  const slot = ui.selectedSlotIndex;
  ui.selectedSlotIndex = null;
  renderBinder(false);
  if (slot !== null && drawer.hidden) document.querySelector('[data-slot-index="' + slot + '"] .pocket-target')?.focus({preventScroll:true});
};
field('Close').onclick = field('Cancel').onclick = () => picker.close();

async function refreshSets() {
  field('Hint').textContent = 'Carregando catálogo…';
  const language = field('Lang').value;
  let catalog;
  try {
    catalog = await loadLocalCatalog(language);
  } catch {
    if (picker.open && field('Lang').value === language) {
      field('Hint').textContent = 'Não foi possível carregar as cartas. Digite para tentar novamente.';
    }
    return;
  }
  if (!picker.open || field('Lang').value !== language) return;
  const select = field('Set');
  select.replaceChildren(new Option('Todas as coleções', ''));
  for (const set of catalog.sets) select.add(new Option(set.name, set.id));
  searchPicker();
}
function searchPicker() {
  const language = field('Lang').value;
  const catalog = getLocalCatalog(language);
  if (!catalog) {
    refreshSets();
    return;
  }
  const query = normalizeSearch(field('Query').value);
  const set = field('Set').value;
  matches = query.length < 3 ? [] : getCatalogCards(catalog, set).filter(card =>
    matchesCatalogQuery(card, query) && catalogHasImage(card, language));
  shown = 0;
  field('Grid').replaceChildren();
  field('Scroll').scrollTop = 0;
  field('Scroll').classList.toggle('no-matches', !matches.length);
  field('Hint').textContent = query.length < 3 ? 'Digite pelo menos 3 caracteres para ver as cartas.' :
    matches.length ? matches.length + ' resultados' : 'Nenhuma carta encontrada.';
  moreResults();
}
function moreResults(batchSize = 9) {
  for (const card of matches.slice(shown, shown + batchSize)) {
    const button = document.createElement('button');
    const image = document.createElement('img');
    button.setAttribute('aria-label', card.name + ' #' + displayCardNumber(card.localId) + ' · ' + card.setName);
    image.loading = 'lazy';
    image.alt = '';
    setCatalogImage(button, image, card, field('Lang').value, () => {
      const index = matches.indexOf(card);
      if (index < 0) return;
      matches.splice(index, 1);
      shown--;
      field('Hint').textContent = matches.length ? matches.length + ' resultados' : 'Nenhuma carta encontrada.';
      moreResults(1);
    });
    const detail = document.createElement('small');
    detail.textContent = '#' + displayCardNumber(card.localId) + ' · ' + card.setName;
    const name = document.createElement('strong');
    name.textContent = card.name;
    button.append(image,name,detail);
    button.onclick = () => {
      const prompt = document.getElementById('ownershipDialog');
      prompt.returnValue = '';
      prompt.onclose = () => {
        if (!['owned','missing'].includes(prompt.returnValue)) return;
        const owned = prompt.returnValue === 'owned';
        const key = [field('Lang').value,card.id,owned].join('/');
        const item = chosen.get(key) || {card,owned,count:0};
        item.count++;
        chosen.set(key,item);
        renderChosen();
      };
      prompt.showModal();
    };
    field('Grid').append(button);
    shown++;
  }
}
field('Query').oninput = field('Set').onchange = searchPicker;
field('Lang').onchange = refreshSets;
field('Scroll').onscroll = e => {
  const el = e.currentTarget;
  if (el.scrollTop + el.clientHeight >= el.scrollHeight - 64) moreResults();
};
function renderChosen() {
  const list = field('List');
  list.replaceChildren();
  let total = 0;
  for (const [key,item] of chosen) {
    total += item.count;
    const row = document.createElement('div');
    const label = document.createElement('span');
    row.append(label);
    label.textContent = item.card.name + ' #' + displayCardNumber(item.card.localId) + ' · ' + (item.owned ? 'Tenho' : 'Não tenho') + ' ×' + item.count;
    for (const delta of [-1,1]) {
      const control = document.createElement('button');
      control.textContent = delta < 0 ? '−' : '+';
      control.setAttribute('aria-label',(delta < 0 ? 'Remover uma cópia de ' : 'Adicionar uma cópia de ') + item.card.name);
      control.onclick = () => {item.count += delta; if (!item.count) chosen.delete(key); renderChosen();};
      row.append(control);
    }
    list.append(row);
  }
  if (!total) list.textContent = 'Nenhuma carta escolhida.';
  field('Count').textContent = 'Escolhidas · ' + total;
  field('Add').disabled = !total;
  field('Add').textContent = 'Adicionar ' + total + (total === 1 ? ' carta' : ' cartas');
}
field('Advanced').onclick = () => {
  if (chosen.size) {field('Message').textContent = 'Conclua a seleção antes de abrir o catálogo avançado.'; return;}
  picker.close();
  drawer.hidden = false;
  syncDrawer();
  document.getElementById('catalogSearchInput').focus();
  fetchCatalogCards(true);
};
field('Add').onclick = () => {
  const spp = getSlotsPerPage();
  const mode = field('Start').value;
  let index = mode === 'slot' ? ui.selectedSlotIndex : mode === 'page' ? state.currentPage * spp : 0;
  const pending = [];
  for (const item of chosen.values()) {
    for (let n = 0; n < item.count; n++) {
      while (state.slots[index]) index++;
      if (index >= 200 * spp) {field('Message').textContent = 'Espaço insuficiente para essa seleção.'; return;}
      pending.push([index++,normalizeCatalogCardForBinder(item.card,item.owned)]);
    }
  }
  if (!pending.length) return;
  for (const [slot,card] of pending) state.slots[slot] = card;
  state.totalPages = Math.max(getTotalPages(),Math.ceil(index/spp));
  ui.coverVisible = false;
  state.currentPage = spreadStart(Math.floor(pending[0][0]/spp));
  saveState();
  picker.close();
};
