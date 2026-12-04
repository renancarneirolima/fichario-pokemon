import {
  CoverEditor,
} from '../capa.js';

const STORAGE_KEY = 'pokebinder_tcg_studio_v1';

export const BINDER_THEMES = [
  { id: 'charizard', name: 'Charizard', icon: '🔥', color: '#b91c1c', accent: '#f97316', stitch: 'rgba(254, 215, 170, 0.48)' },
  { id: 'pikachu',   name: 'Pikachu',   icon: '⚡', color: '#ca8a04', accent: '#fde047', stitch: 'rgba(254, 249, 195, 0.55)' },
  { id: 'blastoise', name: 'Blastoise', icon: '🌊', color: '#1d4ed8', accent: '#38bdf8', stitch: 'rgba(186, 230, 253, 0.48)' },
  { id: 'gengar',    name: 'Gengar',    icon: '👻', color: '#581c87', accent: '#c084fc', stitch: 'rgba(233, 213, 255, 0.45)' },
  { id: 'umbreon',   name: 'Umbreon Ouro', icon: '🌙', color: '#18181b', accent: '#fbbf24', stitch: 'rgba(251, 191, 36, 0.60)' },
  { id: 'mew',       name: 'Mew',       icon: '🌸', color: '#be185d', accent: '#f472b6', stitch: 'rgba(251, 207, 232, 0.52)' },
  { id: 'rayquaza',  name: 'Rayquaza',  icon: '🐉', color: '#065f46', accent: '#34d399', stitch: 'rgba(167, 243, 208, 0.48)' }
];
/* ========================================================================
   2. ESTADO DA APLICAÇÃO
   ======================================================================== */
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
export const state = JSON.parse(JSON.stringify(defaultState));
// Estado efêmero de UI e Catálogo
export const ui = {
  coverVisible: true,
  selectedSlotIndex: null,
  inspectingSlotIndex: null,
  dragPayload: null,         // { source: 'catalog' | 'binder', card, fromSlotIndex }
  pageTurnTimer: null,
  lastAddedSlotIndex: null,
  filterPopoverOpen: false,
  lang: 'pt',                // 'pt' | 'en'
  filterType: '',            // '', 'Fire', 'Water', 'Grass', 'Lightning', 'Psychic', 'Fighting', 'Darkness', 'Metal', 'Dragon', 'Colorless', 'Fairy'
  filterRarity: '',          // '', 'common', 'uncommon', 'rare', 'ultra', 'trainer', 'energy'
  filterStatus: 'all',       // 'all' | 'owned' | 'missing'
  setsByLang: { pt: [], en: [] },
  enSetAssetMap: {},         // setId -> "https://assets.tcgdex.net/en/sv/sv03.5"
  cardDetailsCache: {},      // `${lang}:${id}` -> card full details
  enCardImageCache: {},      // cardId -> image base url
  catalogCards: [],
  activeSetCardsBuffer: null,// Buffer local quando filtra por Set, Tipo, Raridade ou Status
  currentSetDetail: null,
  catalogPage: 1,
  catalogItemsPerPage: 9,
  catalogHasMore: false,
  catalogLoading: false,
  searchDebounce: null,
  dialogCallback: null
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
const embeddedNode = document.getElementById('embedded-binder-state');
export const baseKey = STORAGE_KEY + (embeddedNode.dataset.key ? ':' + embeddedNode.dataset.key : '');
export const shelfPrefix = baseKey + ':binder:';
const binderId = /^#binder-([a-z0-9-]+)$/.exec(location.hash)?.[1];
export const storageKey = binderId ? shelfPrefix + binderId : baseKey;

export function restoreState(data) {
  Object.assign(state, validateState(data));
  ownershipIndex = null;
}

export function loadSavedState() {
  for (const read of [()=>localStorage.getItem(storageKey),()=>embeddedNode.textContent]) {
    try { const raw=read(); if(raw && raw.trim() !== 'null'){restoreState(JSON.parse(raw));return true;} } catch(error){console.warn(error);}
  }
  return false;
}
let ownershipIndex = null;

export function saveState() {
  ownershipIndex = null;
  try {
    // Mantém cartas preservadas mesmo em páginas além de totalPages (caso o usuário reduza temporariamente e aumente depois)
    let lastOccupied = state.slots.length - 1;
    while (lastOccupied >= 0 && !state.slots[lastOccupied]) {
      lastOccupied--;
    }
    state.slots = state.slots.slice(0, lastOccupied + 1);
    localStorage.setItem(storageKey, JSON.stringify(state));
    document.getElementById('saveWarning')?.remove();
    return true;
  } catch (err) {
    if (!document.getElementById('saveWarning')) {
      const warning = document.createElement('button');
      warning.id='saveWarning'; warning.textContent='Alterações não salvas · Baixar backup JSON';
      warning.onclick=() => window.dispatchEvent(new Event('binder-backup-request')); document.body.prepend(warning);
    }
    return false;
  }
}

export function getSlotsPerPage() {
  return Math.max(1, Number(state.cols) * Number(state.rows));
}
export function getTotalPages() {
  return Math.min(200, Math.max(1, Number(state.totalPages) || 1));
}
export function getMaxBinderSlots() {
  return getTotalPages() * getSlotsPerPage();
}

export function spreadStart(page) {
  return state.viewMode === 2 && page > 0 ? page - (page-1)%2 : page;
}
export function clampCurrentPage() {
  const total = getTotalPages();
  if (state.currentPage >= total) {
    state.currentPage = Math.max(0, total - 1);
  }
  state.currentPage = spreadStart(state.currentPage);
}

// Verifica se uma carta está no fichário como "Tenho" ou "Falta"
export function getCardBinderOwnershipStatus(card) {
  const key = c => c.id || [c.setId,c.name,c.localId].join('|');
  if (!ownershipIndex) {
    ownershipIndex = new Map();
    for (const slot of state.slots.slice(0,getMaxBinderSlots())) {
      if (slot && ownershipIndex.get(key(slot)) !== 'owned') ownershipIndex.set(key(slot),slot.owned === false ? 'missing':'owned');
    }
  }
  return ownershipIndex.get(key(card)) || 'none';
}
