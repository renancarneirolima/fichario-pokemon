import {
  defaultState, validateState, buildOwnershipIndex,
  getTotalPages as countPages, getSlotsPerPage as countSlots,
  getCardBinderOwnershipStatus as lookupOwnership,
} from './logica.js';
export { defaultState, validateState };

const STORAGE_KEY = 'pokebinder_tcg_studio_v1';

export const BINDER_THEMES = [
  { id: 'charizard', name: 'Charizard', icon: '🔥', color: '#b91c1c', stitch: 'rgba(254, 215, 170, 0.48)' },
  { id: 'pikachu',   name: 'Pikachu',   icon: '⚡', color: '#ca8a04', stitch: 'rgba(254, 249, 195, 0.55)' },
  { id: 'blastoise', name: 'Blastoise', icon: '🌊', color: '#1d4ed8', stitch: 'rgba(186, 230, 253, 0.48)' },
  { id: 'gengar',    name: 'Gengar',    icon: '👻', color: '#581c87', stitch: 'rgba(233, 213, 255, 0.45)' },
  { id: 'umbreon',   name: 'Umbreon Ouro', icon: '🌙', color: '#18181b', stitch: 'rgba(251, 191, 36, 0.60)' },
  { id: 'mew',       name: 'Mew',       icon: '🌸', color: '#be185d', stitch: 'rgba(251, 207, 232, 0.52)' },
  { id: 'rayquaza',  name: 'Rayquaza',  icon: '🐉', color: '#065f46', stitch: 'rgba(167, 243, 208, 0.48)' }
];
/* ========================================================================
   2. ESTADO DA APLICAÇÃO
   ======================================================================== */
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
  currentSetDetail: null,
  catalogPage: 1,
  catalogItemsPerPage: 9,
  catalogHasMore: false,
  catalogLoading: false,
  searchDebounce: null,
  dialogCallback: null
};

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
    state.slots.length = lastOccupied + 1;
    localStorage.setItem(storageKey, JSON.stringify(state));
    document.getElementById('saveWarning')?.remove();
    return true;
  } catch {
    if (!document.getElementById('saveWarning')) {
      const warning = document.createElement('button');
      warning.id='saveWarning'; warning.textContent='Alterações não salvas · Baixar backup JSON';
      warning.onclick=() => window.dispatchEvent(new Event('binder-backup-request')); document.body.prepend(warning);
    }
    return false;
  }
}

export function getSlotsPerPage() {
  return countSlots(state);
}
export function getTotalPages() {
  return countPages(state);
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
  ownershipIndex ??= buildOwnershipIndex(state);
  return lookupOwnership(card, ownershipIndex);
}
