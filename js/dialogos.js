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
    confirmLabel: 'Preencher ' + count + ' Cartas',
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
  modal.classList.remove('hidden');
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
  if (!card.id) return;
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
  if (ui.inspectingSlotIndex !== slotIndex || !detail) {
    if (!detail) {
      document.getElementById('inspectTypesField').textContent = '-';
      document.getElementById('inspectIllustratorField').textContent = '-';
    }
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
      row.className = 'bg-slate-900/90 border border-slate-800 rounded-xl p-2';
      row.innerHTML =
        '<div class="flex items-center justify-between font-bold text-amber-300">' +
          '<span>' + escapeHtml(atk.name || 'Ataque') + '</span>' +
          (atk.damage ? '<span class="text-white">' + escapeHtml(String(atk.damage)) + '</span>' : '') +
        '</div>' +
        (atk.effect ? '<p class="text-[11px] text-slate-400 mt-0.5 leading-snug">' + escapeHtml(atk.effect) + '</p>' : '');
      attacksList.appendChild(row);
    });
  } else if (detail.effect) {
    document.getElementById('inspectAttacksBox').classList.remove('hidden');
    attacksList.innerHTML = '<p class="text-slate-300 text-xs leading-relaxed">' + escapeHtml(detail.effect) + '</p>';
  }
}
export function updateInspectOwnedButtonUI(isOwned) {
  const btn = document.getElementById('inspectToggleOwnedBtn');
  if (isOwned) {
    btn.className = 'flex-1 py-2.5 px-4 rounded-xl font-bold text-xs sm:text-sm bg-emerald-600 hover:bg-emerald-500 text-white transition flex items-center justify-center gap-2 shadow';
    btn.innerHTML = '<i class="fa-solid fa-circle-check"></i><span>Tenho na Coleção (Clique p/ Falta)</span>';
  } else {
    btn.className = 'flex-1 py-2.5 px-4 rounded-xl font-bold text-xs sm:text-sm bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-400/50 transition flex items-center justify-center gap-2';
    btn.innerHTML = '<i class="fa-regular fa-circle"></i><span>Marcada como Falta (Clique p/ Tenho)</span>';
  }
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
  document.getElementById('cardInspectModal').classList.add('hidden');
  ui.inspectingSlotIndex = null;
}
// Física de inclinação 3D e reflexo holográfico no modal
export function setup3DCardInteractions() {
  const stage = document.getElementById('inspect3DStage');
  const cardEl = document.getElementById('inspect3DCard');
  function handleMove(clientX, clientY) {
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
    if (e.touches && e.touches[0]) {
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
  document.getElementById('dialogConfirmBtn').textContent = opts.confirmLabel || 'Confirmar';
  document.getElementById('dialogFillOptions').classList.toggle('hidden', !opts.showFillOptions);
  ui.dialogCallback = opts.onConfirm || null;
  modal.classList.remove('hidden');
}
export function closeCustomDialog() {
  document.getElementById('customDialogModal').classList.add('hidden');
  ui.dialogCallback = null;
}
export function showToast(message, type) {
  const container = document.getElementById('toastContainer');
  const toast = document.createElement('div');
  const palette =
    type === 'error'
      ? 'bg-rose-950/95 border-rose-500/60 text-rose-200'
      : type === 'info'
      ? 'bg-slate-900/95 border-sky-500/50 text-sky-200'
      : 'bg-slate-900/95 border-emerald-500/50 text-emerald-200';
  const icon =
    type === 'error'
      ? 'fa-circle-exclamation text-rose-400'
      : type === 'info'
      ? 'fa-circle-info text-sky-400'
      : 'fa-circle-check text-emerald-400';
  toast.className = 'px-4 py-2.5 rounded-2xl border shadow-xl backdrop-blur-md text-xs font-semibold flex items-center gap-2 transition-all duration-300 ' + palette;
  toast.innerHTML = '<i class="fa-solid ' + icon + '"></i><span>' + escapeHtml(message) + '</span>';
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(8px)';
    setTimeout(() => toast.remove(), 300);
  }, 2600);
}

export const picker = document.getElementById('picker');
const field = name => document.getElementById('picker' + name);
const chosen = new Map();
let matches = [], shown = 0;

export function toggleCatalogDrawer(forceState) {
  if (forceState === true && picker.open) return;
  if (forceState === false || picker.open) {
    document.getElementById('catalogDrawer').classList.add('translate-x-full','lg:hidden');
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
  ui.selectedSlotIndex = null;
  renderBinder(false);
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
  field('Hint').textContent = query.length < 3 ? 'Digite pelo menos 3 caracteres para ver as cartas.' :
    matches.length ? matches.length + ' resultados' : 'Nenhuma carta encontrada.';
  moreResults();
}
function moreResults(batchSize = 9) {
  for (const card of matches.slice(shown, shown + batchSize)) {
    const button = document.createElement('button');
    const image = document.createElement('img');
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
    button.append(image,document.createTextNode(card.name),detail);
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
    row.textContent = item.card.name + ' #' + displayCardNumber(item.card.localId) + ' · ' + (item.owned ? 'Tenho' : 'Não tenho') + ' ×' + item.count;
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
  document.getElementById('catalogDrawer').classList.remove('translate-x-full','lg:hidden');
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
