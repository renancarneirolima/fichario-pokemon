import { CoverEditor } from '../capa.js';

export const defaultState = {
  colorOrder: [],
  title: 'Meu Fichário',
  pocketW: 68, pocketH: 97, gutter: 5, useGap: true,
  viewModeChosen: false,
  viewMode: 2,             // 1 = 1 Página, 2 = Fichário Aberto (2 Páginas)
  cols: 3,                 // Colunas por página (1 a 6)
  rows: 3,                 // Linhas por página (1 a 6)
  themeId: 'charizard',
  binderColor: '#b91c1c',
  binderAccent: '#f97316',
  binderStitch: 'rgba(254, 215, 170, 0.48)',
  themeIcon: '🔥',
  sheetBg: 'black',        // 'black' | 'white' | 'transparent'
  pocketFinish: 'glossy',  // 'glossy' | 'matte' | 'holo'
  spineStyle: 'rings',     // 'rings' | 'ringless'
  collectionMode: true,    // Destaca cartas marcadas como "Falta" em escala de cinza
  showCardNames: false,
  cardLabelPreferenceSet: false,
  currentPage: 0,          // Índice base 0 da página atual
  totalPages: 4,           // Quantidade total de páginas do fichário (1 a 200)
  slots: []                // Array linear de cartas ou null (preservado mesmo ao reduzir páginas!)
};

export function validateState(data) {
  if (!data || !Array.isArray(data.slots) || data.slots.length > 7200) throw Error('Coleção inválida');
  const result = {...defaultState};
  for (const key of Object.keys(defaultState)) {
    if (key === 'slots' || !(key in data)) continue;
    if (typeof data[key] !== typeof defaultState[key]) throw Error('Campo inválido: ' + key);
    result[key] = data[key];
  }
  result.totalPages = data.totalPages ?? data.minPages ?? defaultState.totalPages;
  for (const [key,min,max] of [['cols',1,6],['rows',1,6],['totalPages',1,200],['viewMode',1,2],['currentPage',0,199]]) {
    if (!Number.isInteger(result[key]) || result[key]<min || result[key]>max) throw Error('Valor inválido: '+key);
  }
  if (!result.cardLabelPreferenceSet) result.showCardNames = false;
  if (!result.viewModeChosen) result.viewMode = 2;
  result.slots = data.slots.map(card => {
    if (card === null) return null;
    if (!card || typeof card.name !== 'string') throw Error('Carta inválida');
    for (const key of ['id','image','setId','setName','directImageSmall','directImageLarge','variant','condition']) {
      if (card[key] != null && typeof card[key] !== 'string') throw Error('Carta inválida');
    }
    if (card.owned != null && typeof card.owned !== 'boolean') throw Error('Status inválido');
    return {...card};
  });
  for (const key of ['pocketW','pocketH','gutter']) {
    if (!Number.isFinite(result[key]) || result[key] < (key==='gutter'?0:1) || result[key]>250) throw Error('Dimensões inválidas');
  }
  result.cover = CoverEditor.validate(data.cover);
  return result;
}

export function getTotalPages(state) {
  return Math.min(200, Math.max(1, Number(state.totalPages) || 1));
}

export function getSlotsPerPage(state) {
  return Math.max(1, Number(state.cols) * Number(state.rows));
}

export function findNextEmptySlotIndex(state, selectedSlotIndex = null) {
  const spp = getSlotsPerPage(state);
  const maxSlots = getTotalPages(state) * spp;
  if (Number.isInteger(selectedSlotIndex) && selectedSlotIndex >= 0 &&
      selectedSlotIndex < maxSlots && !state.slots[selectedSlotIndex]) {
    return selectedSlotIndex;
  }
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

const numericOrder = new Intl.Collator('pt-BR', {numeric:true, sensitivity:'base'});
export function compareCardNumbers(a,b) {
  const rank = value => /^\d/.test(value) ? 0 : /^[a-z]/i.test(value) ? 1 : 2;
  return rank(a.localId) - rank(b.localId)
    || numericOrder.compare(a.localId,b.localId)
    || numericOrder.compare(a.name,b.name)
    || numericOrder.compare(a.setName,b.setName)
    || numericOrder.compare(a.id,b.id);
}

function ownershipKey(card) {
  return card.id || [card.setId, card.name, card.localId].join('|');
}

export function buildOwnershipIndex(state) {
  const index = new Map();
  const capacity = getTotalPages(state) * getSlotsPerPage(state);
  for (const card of state.slots.slice(0, capacity)) {
    if (!card) continue;
    const key = ownershipKey(card);
    if (index.get(key) !== 'owned') {
      index.set(key, card.owned === false ? 'missing' : 'owned');
    }
  }
  return index;
}

export function getCardBinderOwnershipStatus(card, index) {
  return index.get(ownershipKey(card)) || 'none';
}
