import {
  getCardBinderOwnershipStatus,
  ui,
} from './estado.js';
import {
  clearPageTurnTimer,
} from './fichario-view.js';
import {
  addCardToBinder,
  showToast,
} from './dialogos.js';
import {
  escapeHtml,
} from './texto.js';

// Dicionários de tradução para filtros da API TCGdex v2 (PT-BR e EN)
export const TYPE_API_VALUES = {
  Fire:      { pt: 'Fogo',       en: 'Fire',      label: 'Fogo' },
  Water:     { pt: 'Água',       en: 'Water',     label: 'Água' },
  Grass:     { pt: 'Planta',     en: 'Grass',     label: 'Planta' },
  Lightning: { pt: 'Elétrico',      en: 'Lightning', label: 'Elétrico' },
  Psychic:   { pt: 'Psíquico',   en: 'Psychic',   label: 'Psíquico' },
  Fighting:  { pt: 'Luta',       en: 'Fighting',  label: 'Lutador' },
  Darkness:  { pt: 'Escuridão',  en: 'Darkness',  label: 'Escuridão' },
  Metal:     { pt: 'Metal',      en: 'Metal',     label: 'Metal' },
  Dragon:    { pt: 'Dragão',     en: 'Dragon',    label: 'Dragão' },
  Colorless: { pt: 'Incolor',    en: 'Colorless', label: 'Incolor' },
  Fairy:     { pt: 'Fada',       en: 'Fairy',     label: 'Fada' }
};
const RARITY_LABELS = {
  common: 'Comum',
  uncommon: 'Incomum',
  rare: 'Rara',
  ultra: 'Ultra Rara / ex / V',
  trainer: 'Treinador',
  energy: 'Energia'
};

export function normalizeSearch(value) {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().trim();
}

export function displayCardNumber(localId) {
  return String(localId ?? '').replace(/^0+(?=[0-9])/, '');
}
export function extractSetIdFromCardId(cardId) {
  if (!cardId || typeof cardId !== 'string') return '';
  const idx = cardId.lastIndexOf('-');
  return idx > 0 ? cardId.substring(0, idx) : '';
}
// A edição de arquivo único fornece os mesmos recursos em blocos JSON.
async function readCatalogResource(name) {
  const embedded = document.getElementById('data-' + name);
  if (embedded) return JSON.parse(embedded.textContent);
  const response = await fetch(new URL('../data/' + name + '.json', import.meta.url));
  if (!response.ok) throw new Error('Falha ao carregar ' + name + ': ' + response.status);
  return response.json();
}

let frontImages;
let imageRequest;
function loadFrontImages() {
  if (!imageRequest) {
    imageRequest = readCatalogResource('front-images')
      .then(images => { frontImages = images; })
      .catch(error => { imageRequest = undefined; throw error; });
  }
  return imageRequest;
}

const unavailableCatalogImages = new Set();
export function catalogHasImage(card, lang) {
  return !unavailableCatalogImages.has(lang + '/' + card.id) && Boolean(
    frontImages?.[card.id] || card.image || card.directImageSmall || card.directImageLarge ||
    (card.localId && ui.enSetAssetMap[card.setId || extractSetIdFromCardId(card.id)])
  );
}
export function setCatalogImage(item, img, card, lang, removed) {
  item.inert = true;
  img.onload = () => { item.inert = false; };
  setCardImage(img, card, 'low', lang, () => {
    queueMicrotask(() => {
      if (!item.isConnected) return;
      unavailableCatalogImages.add(lang + '/' + card.id);
      item.remove();
      removed();
    });
  });
}
export function setCardImage(img, card, quality, language = ui.lang, unavailable) {
  preloadEnglishSetAssetMap();
  if (!frontImages) {
    loadFrontImages().then(resolveImage, resolveImage);
  } else {
    resolveImage();
  }

  function resolveImage() {
    assignCardImage(img, card, quality, language, unavailable);
  }
}

function assignCardImage(img, card, quality, language, unavailable) {
  const urls = new Set();
  const addAsset = base => {
    if (!base) return;
    urls.add(/\.(webp|png|jpe?g)(?:[?#]|$)/i.test(base) ? base : base + '/' + quality + '.webp');
  };
  const alternate = frontImages?.[card.id];
  if (alternate?.includes('digitaloceanspaces.com')) {
    const scan = quality === 'high' ? alternate.replace('_SM.', '_LG.') : alternate;
    if (language === 'pt') urls.add(scan.replace('_EN_', '_PT_'));
    urls.add(scan);
    urls.add(alternate);
  } else if (alternate) {
    urls.add(alternate);
  }
  addAsset(card.image);
  if (card.image?.includes('/pt/')) addAsset(card.image.replace('/pt/', '/en/'));
  const direct = quality === 'high' ? card.directImageLarge : card.directImageSmall;
  if (direct || card.directImageSmall || card.directImageLarge) {
    urls.add(direct || card.directImageSmall || card.directImageLarge);
  }
  // Some editions have scans on the English CDN even without an image field.
  const setId = card.setId || extractSetIdFromCardId(card.id);
  const base = ui.enSetAssetMap[setId];
  if (base && card.localId) addAsset(base + '/' + encodeURIComponent(card.localId));

  const label = (card.name || 'Carta') + (card.localId ? ' #' + displayCardNumber(card.localId) : '');
  img.alt = label;
  const candidates = urls.values();
  function nextImage() {
    const next = candidates.next();
    if (!next.done) {
      img.src = next.value;
      return;
    }
    img.onerror = null;
    if (unavailable) { unavailable(); return; }
    img.alt = label + ' — Imagem indisponível';
    const text = escapeHtml(label);
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 250 350">'
      + '<rect width="250" height="350" rx="12" fill="#222435"/>'
      + '<g text-anchor="middle" font-family="sans-serif" fill="white">'
      + '<text x="125" y="160" font-size="14">Imagem indisponível</text>'
      + '<text x="125" y="188" font-size="11">' + text + '</text></g></svg>';
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }
  img.onerror = nextImage;
  nextImage();
}

export function findSetNameById(setId) {
  if (!setId) return '';
  const list = ui.setsByLang[ui.lang] || [];
  const found = list.find((s) => s.id === setId);
  if (found) return found.name;
  const foundEn = (ui.setsByLang.en || []).find((s) => s.id === setId);
  return foundEn ? foundEn.name : setId.toUpperCase();
}

// Carrega o mapa de assets em Inglês em segundo plano para garantir 100% de fotos mesmo quando PT não tiver scan
let assetMapRequest;
function preloadEnglishSetAssetMap() {
  if (Object.keys(ui.enSetAssetMap).length) return;
  assetMapRequest ??= fetchEnglishSetAssetMap().finally(() => { assetMapRequest = undefined; });
}

async function fetchEnglishSetAssetMap() {
  try {
    const res = await fetch('https://api.tcgdex.net/v2/en/sets');
    if (!res.ok) return;
    const sets = await res.json();
    if (Array.isArray(sets)) {
      sets.forEach((s) => {
        if (s.logo) {
          ui.enSetAssetMap[s.id] = s.logo.replace(/\/logo$/, '');
        } else if (s.symbol) {
          ui.enSetAssetMap[s.id] = s.symbol.replace('/univ/', '/en/').replace(/\/symbol$/, '');
        }
      });
      if (ui.currentSetDetail) renderSelectedSetBanner(ui.currentSetDetail);
    }
  } catch (err) {
    console.warn('Mapa auxiliar EN indisponível no momento:', err);
  }
}
// Carrega todas as coleções/expansões oficiais no idioma ativo (com suporte a filtro rápido de texto)
async function loadSetsForCurrentLang() {
  const select = document.getElementById('catalogSetSelect');
  const previousVal = select.value;
  const filterText = (document.getElementById('setFilterQuickSearch').value || '').trim().toLowerCase();
  try {
    if (!ui.setsByLang[ui.lang] || ui.setsByLang[ui.lang].length === 0) {
      const res = await fetch('https://api.tcgdex.net/v2/' + ui.lang + '/sets');
      if (!res.ok) throw new Error('Falha ao listar sets');
      const data = await res.json();
      ui.setsByLang[ui.lang] = Array.isArray(data) ? data.slice().reverse() : [];
    }
    renderSetDropdownOptions(previousVal, filterText);
  } catch (err) {
    console.warn('Erro ao carregar expansões da TCGdex:', err);
    select.innerHTML = '<option value="">📚 Todas as Cartas Pokémon TCG</option>';
  }
}

// Busca cartas no catálogo combinando Nome, Coleção, Tipo, Raridade e Status no Fichário
const starterCards = [
  ['58', 'Pikachu'], ['44', 'Bulbasaur'], ['63', 'Squirtle'],
  ['46', 'Charmander'], ['4', 'Charizard'], ['2', 'Blastoise']
].map(([localId, name]) => ({
  id: 'base1-' + localId, localId, name, setId: 'base1', setName: 'Base Set',
  directImageSmall: 'https://images.pokemontcg.io/base1/' + localId + '.png',
  directImageLarge: 'https://images.pokemontcg.io/base1/' + localId + '_hires.png'
}));
export async function fetchCatalogUrl(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try { return await fetch(url, {signal:controller.signal}); }
  finally { clearTimeout(timer); }
}
const numericOrder = new Intl.Collator('pt-BR', {numeric:true, sensitivity:'base'});
function compareCardNumbers(a,b) {
  const rank = value => /^\d/.test(value) ? 0 : /^[a-z]/i.test(value) ? 1 : 2;
  return rank(a.localId) - rank(b.localId)
    || numericOrder.compare(a.localId,b.localId)
    || numericOrder.compare(a.name,b.name)
    || numericOrder.compare(a.setName,b.setName)
    || numericOrder.compare(a.id,b.id);
}
export const localSets = {};
export const localCards = {};
let catalogRequest;
export function loadLocalCatalog() {
  if (!catalogRequest) {
    preloadEnglishSetAssetMap();
    catalogRequest = Promise.all([readCatalogResource('cards'), loadFrontImages().catch(() => {})])
      .then(([snapshot]) => indexCatalog(snapshot))
      .catch(error => { catalogRequest = undefined; throw error; });
  }
  return catalogRequest;
}

function indexCatalog(snapshot) {
  for (const lang of ['pt','en']) {
    const names = new Map(snapshot.sets.en.map(s => [s.id,s.name]));
    snapshot.sets[lang].forEach(s => names.set(s.id,s.name));
    localCards[lang] = snapshot.cards.map(([id,localId,en,pt,enImage,ptImage]) => {
      const setId = extractSetIdFromCardId(id);
      if (!names.has(setId)) names.set(setId,setId);
      return {id,localId,setId,setName:names.get(setId),name:lang==='pt' && pt ? pt : en,
        alias:en,image:lang==='pt' && ptImage ? ptImage : enImage || ptImage};
    });
    localCards[lang].sort(compareCardNumbers);
    localSets[lang] = Array.from(names,([id,name])=>({id,name})).sort((a,b)=>a.name.localeCompare(b.name));
    ui.setsByLang[lang] = localSets[lang];
  }
}

// Compute each search string once per card, on first use in either catalog.
const cardSearchIndex = new WeakMap();
export function matchesCatalogQuery(card, term) {
  if (!cardSearchIndex.has(card)) {
    cardSearchIndex.set(card, [card.name, card.alias, card.id, card.localId, card.setName]
      .map(normalizeSearch).join('\n'));
  }
  return cardSearchIndex.get(card).includes(term);
}
function searchLocalCatalog(query,setId) {
  const cards=localCards[ui.lang].filter(card => catalogHasImage(card, ui.lang));
  const group=setId ? cards.filter(c=>c.setId===setId) : cards;
  ui.activeSetCardsBuffer=setId ? group : null;
  ui.currentSetDetail=setId ? {id:setId,name:group[0]?.setName || setId,cards:group} : null;
  if(setId) renderSelectedSetBanner(ui.currentSetDetail);
  else document.getElementById('selectedSetBanner').classList.add('hidden');
  const term=normalizeSearch(query);
  return applyStatusFilterToCards(term ? group.filter(c=>matchesCatalogQuery(c, term)) : group);
}


function buildTcgdexQueryParams(searchQuery) {
  const params = [];
  if (searchQuery) {
    params.push('name=' + encodeURIComponent(searchQuery));
  } else {
    // Também incluir cartas sem imagem cadastrada no idioma selecionado.
  }
  if (ui.filterType && TYPE_API_VALUES[ui.filterType]) {
    const typeVal = TYPE_API_VALUES[ui.filterType][ui.lang] || TYPE_API_VALUES[ui.filterType].en;
    params.push('types=' + encodeURIComponent(typeVal));
  }
  if (ui.filterRarity) {
    if (ui.filterRarity === 'trainer') {
      params.push('category=' + encodeURIComponent(ui.lang === 'pt' ? 'Treinador' : 'Trainer'));
    } else if (ui.filterRarity === 'energy') {
      params.push('category=' + encodeURIComponent(ui.lang === 'pt' ? 'Energia' : 'Energy'));
    } else if (ui.filterRarity === 'common') {
      params.push('rarity=' + encodeURIComponent(ui.lang === 'pt' ? 'Comum' : 'Common'));
    } else if (ui.filterRarity === 'uncommon') {
      params.push('rarity=' + encodeURIComponent(ui.lang === 'pt' ? 'Incomum' : 'Uncommon'));
    } else if (ui.filterRarity === 'rare') {
      params.push('rarity=' + encodeURIComponent(ui.lang === 'pt' ? 'Rara' : 'Rare'));
    } else if (ui.filterRarity === 'ultra') {
      // Busca cartas Ultra Raras / Raras Especiais / Ilustração Rara
      params.push('rarity='+encodeURIComponent(ui.lang==='pt'?'Ultra Rara':'Ultra Rare'));
    }
  }
  return params.join('&');
}
const filterCache = new Map();
let pendingFilter = null;

function fetchFilteredCardIdSetFromApi(setId) {
  const params = buildTcgdexQueryParams('');
  const url = 'https://api.tcgdex.net/v2/' + ui.lang + '/cards?' +
    (setId ? 'set.id=' + encodeURIComponent(setId) + '&' : '') + params;
  if (pendingFilter?.url === url && !pendingFilter.controller.signal.aborted) return pendingFilter.promise;
  pendingFilter?.controller.abort();
  if (filterCache.has(url)) return filterCache.get(url);
  const controller = new AbortController();
  const promise = loadFilteredIds(url, controller.signal).then(ids => {
    if (filterCache.size >= 24) filterCache.delete(filterCache.keys().next().value);
    filterCache.set(url, ids);
    return ids;
  }).finally(() => {
    if (pendingFilter?.controller === controller) pendingFilter = null;
  });
  pendingFilter = {url, controller, promise};
  return promise;
}

async function loadFilteredIds(url, signal) {
  const ids = new Set();
  for (let page = 1; ; page++) {
    const response = await fetch(url + '&pagination:itemsPerPage=100&pagination:page=' + page, {signal});
    if (!response.ok) throw Error('Filtro indisponível');
    const cards = await response.json();
    const before = ids.size;
    cards.forEach(card => ids.add(card.id));
    if (cards.length < 100) return ids;
    if (before === ids.size) throw Error('Paginação inválida');
  }
}

let catalogVersion = 0;

export function renderSetDropdownOptions(preserveVal, filterText) {
  const select = document.getElementById('catalogSetSelect');
  const allSets = ui.setsByLang[ui.lang] || [];
  const filteredSets = filterText
    ? allSets.filter((s) => (s.name && s.name.toLowerCase().includes(filterText)) || (s.id && s.id.toLowerCase().includes(filterText)))
    : allSets;
  select.innerHTML = '<option value="">📚 Todas as Coleções (' + allSets.length + ')</option>';
  filteredSets.forEach((setObj) => {
    const total = setObj.cardCount ? (setObj.cardCount.total || setObj.cardCount.official || '') : '';
    const opt = document.createElement('option');
    opt.value = setObj.id;
    opt.textContent = setObj.name + (total ? ' (' + total + ' cartas)' : '');
    select.appendChild(opt);
  });
  if (preserveVal && allSets.some((s) => s.id === preserveVal)) {
    // Garante que a opção selecionada exista mesmo se o texto de filtro mudar
    if (!Array.from(select.options).some((o) => o.value === preserveVal)) {
      const found = allSets.find((s) => s.id === preserveVal);
      if (found) {
        const opt = document.createElement('option');
        opt.value = found.id;
        opt.textContent = found.name;
        select.appendChild(opt);
      }
    }
    select.value = preserveVal;
  }
}
// Atualiza o badge numérico do botãozinho de filtro e os chips ativos abaixo da busca
function syncActiveFiltersIndicator() {
  const selectedSetId = document.getElementById('catalogSetSelect').value;
  let count = 0;
  const chips = [];
  if (ui.lang === 'en') {
    count++;
    chips.push({ key: 'lang', label: '🇺🇸 EN' });
  }
  if (selectedSetId) {
    count++;
    chips.push({ key: 'set', label: '📚 ' + findSetNameById(selectedSetId) });
  }
  if (ui.filterType) {
    count++;
    const tInfo = TYPE_API_VALUES[ui.filterType];
    chips.push({ key: 'type', label: '⚡ ' + (tInfo ? tInfo.label : ui.filterType) });
  }
  if (ui.filterRarity) {
    count++;
    chips.push({ key: 'rarity', label: '💎 ' + (RARITY_LABELS[ui.filterRarity] || ui.filterRarity) });
  }
  if (ui.filterStatus !== 'all') {
    count++;
    chips.push({ key: 'status', label: ui.filterStatus === 'owned' ? '✅ Já Tenho' : '⬜ Que Faltam' });
  }
  const badge = document.getElementById('activeFiltersBadge');
  const filterBtn = document.getElementById('toggleFilterPopoverBtn');
  const chipsBar = document.getElementById('activeFilterChipsBar');
  if (count > 0) {
    badge.textContent = String(count);
    badge.classList.remove('hidden');
    filterBtn.classList.add('border-amber-400', 'bg-amber-500/15', 'text-amber-300');
    filterBtn.classList.remove('border-slate-700', 'bg-slate-800', 'text-slate-200');
  } else {
    badge.classList.add('hidden');
    filterBtn.classList.remove('border-amber-400', 'bg-amber-500/15', 'text-amber-300');
    filterBtn.classList.add('border-slate-700', 'bg-slate-800', 'text-slate-200');
  }
  if (chips.length > 0) {
    chipsBar.innerHTML = '';
    chipsBar.classList.remove('hidden');
    chipsBar.classList.add('flex');
    chips.forEach((chip) => {
      const pill = document.createElement('button');
      pill.type = 'button';
      pill.className = 'px-2 py-0.5 rounded-full bg-amber-500/15 hover:bg-rose-500/20 border border-amber-500/40 hover:border-rose-400/50 text-[10px] font-semibold text-amber-200 hover:text-rose-200 flex items-center gap-1 transition max-w-[160px]';
      pill.innerHTML = '<span class="truncate">' + escapeHtml(chip.label) + '</span><i class="fa-solid fa-xmark text-[9px] shrink-0"></i>';
      pill.title = 'Remover filtro';
      pill.addEventListener('click', async function () {
        if (chip.key === 'lang') {
          await switchCatalogLanguage('pt');
        } else if (chip.key === 'set') {
          document.getElementById('catalogSetSelect').value = '';
          fetchCatalogCards(true);
        } else if (chip.key === 'type') {
          ui.filterType = '';
          document.getElementById('filterTypeSelect').value = '';
          fetchCatalogCards(true);
        } else if (chip.key === 'rarity') {
          ui.filterRarity = '';
          document.getElementById('filterRaritySelect').value = '';
          fetchCatalogCards(true);
        } else if (chip.key === 'status') {
          setCatalogStatusFilter('all');
        }
      });
      chipsBar.appendChild(pill);
    });
  } else {
    chipsBar.classList.add('hidden');
    chipsBar.classList.remove('flex');
  }
  // Sincroniza visual dos botões de Status no popover
  document.querySelectorAll('.status-filter-btn').forEach((btn) => {
    const active = btn.dataset.statusFilter === ui.filterStatus;
    btn.className = active
      ? 'status-filter-btn py-1.5 px-2 rounded-xl border border-amber-400 bg-amber-500/20 text-amber-300 font-bold text-[11px] transition'
      : 'status-filter-btn py-1.5 px-2 rounded-xl border border-slate-800 bg-slate-900 text-slate-300 font-semibold text-[11px] hover:border-slate-600 transition';
  });
}
// Aplica filtro de status ("Já Tenho" / "Que Faltam") sobre um array de cartas
function applyStatusFilterToCards(cardsArray) {
  if (ui.filterStatus === 'all') return cardsArray;
  return cardsArray.filter((c) => {
    const status = getCardBinderOwnershipStatus(c);
    if (ui.filterStatus === 'owned') return status === 'owned';
    if (ui.filterStatus === 'missing') return status !== 'owned';
    return true;
  });
}

export async function fetchCatalogCards(reset) {
  if (ui.catalogLoading && !reset) return;
  const version = ++catalogVersion;
  ui.catalogLoading = true;
  syncActiveFiltersIndicator();
  const searchQuery = document.getElementById('catalogSearchInput').value.trim();
  const selectedSetId = document.getElementById('catalogSetSelect').value;
  if (reset) {
    ui.catalogPage = 1;
    ui.catalogCards = [];
    ui.activeSetCardsBuffer = null;
    document.getElementById('catalogGrid').innerHTML = '';
  }
  try {
    if (reset) {
      document.getElementById('catalogScrollArea').scrollTop = 0;
      await loadLocalCatalog();
      if (version !== catalogVersion) return;
      renderSetDropdownOptions(selectedSetId, document.getElementById('setFilterQuickSearch').value.trim().toLowerCase());
      let matches = searchLocalCatalog(searchQuery,selectedSetId);
      if (!ui.filterType && !ui.filterRarity) pendingFilter?.controller.abort();
      if (ui.filterType || ui.filterRarity) {
        updateCatalogStateViews(true,false);
        const allowed = await fetchFilteredCardIdSetFromApi(selectedSetId);
        if (version !== catalogVersion) return;
        matches = matches.filter(card => allowed.has(card.id));
      }
      ui.catalogMatches = matches;
    }
    if (!reset && !ui.catalogMatches) { await fetchFallbackPokemonTcgIo(searchQuery,version); return; }
    const matches = ui.catalogMatches || [];
    const start = ui.catalogCards.length;
    const batch = matches.slice(start,start+ui.catalogItemsPerPage);
    ui.catalogCards.push(...batch);
    ui.catalogHasMore = ui.catalogCards.length < matches.length;
    appendCatalogCardsDOM(batch);
    updateCatalogCounters(matches.length,'Catálogo por número');
  } catch(error) {
    if (version !== catalogVersion) return;
    ui.catalogMatches = null;
    await fetchFallbackPokemonTcgIo(searchQuery,version);
  } finally {
    if (version === catalogVersion) {
      ui.catalogLoading=false;
      updateCatalogStateViews(false,!ui.catalogCards.length);
    }
  }
}

function updateCatalogCounters(countDisplay, subtitleText) {
  document.getElementById('catalogSubtitleStatus').textContent = subtitleText;
  const label = countDisplay + (countDisplay === 1 ? ' carta' : ' cartas');
  document.getElementById('catalogResultCountPill').textContent = label;
  document.getElementById('popoverResultSummary').textContent = 'Encontradas: ' + label;
}
// Fallback oficial para api.pokemontcg.io/v2/cards caso TCGdex esteja indisponível
async function fetchFallbackPokemonTcgIo(searchQuery,version) {
  try {
    const qParts = [];
    if (searchQuery) qParts.push('name:*' + searchQuery + '*');
    const setId=document.getElementById('catalogSetSelect').value;
    if(setId) qParts.push('set.id:'+normalizePokemontcgSetId(setId));
    if (ui.filterType) qParts.push('types:' + ui.filterType);
    if (ui.filterRarity === 'trainer') qParts.push('supertype:Trainer');
    else if (ui.filterRarity === 'energy') qParts.push('supertype:Energy');
    else if (ui.filterRarity === 'common') qParts.push('rarity:Common');
    else if (ui.filterRarity === 'uncommon') qParts.push('rarity:Uncommon');
    else if (ui.filterRarity === 'rare') qParts.push('rarity:Rare');
    else if (ui.filterRarity === 'ultra') qParts.push('rarity:"Rare Ultra"');
    let url = 'https://api.pokemontcg.io/v2/cards?page=' + ui.catalogPage + '&orderBy=number,name,set.name,id&pageSize=' + ui.catalogItemsPerPage;
    if (qParts.length > 0) {
      url += '&q=' + encodeURIComponent(qParts.join(' '));
    }
    const res = await fetchCatalogUrl(url);
    if (!res.ok) throw new Error('Fallback falhou');
    const json = await res.json();
    if (version !== catalogVersion) return;
    const list = Array.isArray(json.data) ? json.data : [];
    const mapped = list.map((c) => ({
      id: c.id,
      localId: c.number || '',
      name: c.name || 'Pokémon',
      image: '',
      directImageSmall: c.images && c.images.small ? c.images.small : '',
      directImageLarge: c.images && c.images.large ? c.images.large : '',
      setId: c.set && c.set.id ? c.set.id : '',
      setName: c.set && c.set.name ? c.set.name : ''
    }));
    const filtered = applyStatusFilterToCards(mapped).filter(card => catalogHasImage(card, ui.lang));
    if (ui.catalogPage === 1 && filtered.length) {
      document.getElementById('catalogGrid').replaceChildren();
      ui.catalogCards = [];
    }
    ui.catalogCards = ui.catalogCards.concat(filtered);
    ui.catalogHasMore = mapped.length === ui.catalogItemsPerPage;
    updateCatalogCounters(ui.catalogCards.length + (ui.catalogHasMore ? '+' : ''), 'Catálogo Global');
    appendCatalogCardsDOM(filtered);
  } catch (fallbackErr) {
    console.error('Erro em ambas as APIs:', fallbackErr);
    if(version===catalogVersion) { ui.catalogHasMore=false; updateCatalogCounters(ui.catalogCards.length, 'Catálogo online indisponível'); showToast('Catálogo indisponível. Tente a busca novamente.', 'error'); }
  }
}
function renderSelectedSetBanner(setDetail) {
  const banner = document.getElementById('selectedSetBanner');
  const logoImg = document.getElementById('selectedSetLogoImg');
  const nameLbl = document.getElementById('selectedSetNameLabel');
  const countLbl = document.getElementById('selectedSetCountLabel');
  banner.classList.remove('hidden');
  nameLbl.textContent = setDetail.name || setDetail.id;
  const count = Array.isArray(setDetail.cards) ? setDetail.cards.length : 0;
  countLbl.textContent = count + ' cartas oficiais nesta expansão';
  const logoBase = setDetail.logo || (ui.enSetAssetMap[setDetail.id] ? ui.enSetAssetMap[setDetail.id] + '/logo' : '');
  if (logoBase) {
    logoImg.src = logoBase + '.webp';
    logoImg.classList.remove('hidden');
    logoImg.onerror = function () {
      logoImg.classList.add('hidden');
    };
  } else {
    logoImg.classList.add('hidden');
  }
}
function updateCatalogStateViews(isLoading, isEmpty) {
  document.getElementById('catalogLoadingState').classList.toggle('hidden', !isLoading);
  document.getElementById('catalogEmptyState').classList.toggle('hidden', isLoading || !isEmpty);
  document.getElementById('catalogLoadMoreWrap').classList.toggle('hidden', isLoading || !ui.catalogHasMore);
}
// Renderiza lote de cartas na grade do catálogo lateral
function appendCatalogCardsDOM(cardsBatch) {
  const grid = document.getElementById('catalogGrid');
  const fragment = document.createDocumentFragment();
  cardsBatch.forEach((card) => {
    const item = document.createElement('div');
    item.className = 'group bg-slate-950/75 hover:bg-slate-800/90 border border-slate-800 hover:border-amber-400/60 rounded-2xl p-2 flex flex-col justify-between cursor-pointer transition shadow-sm';
    item.draggable = true;
    const imgWrap = document.createElement('div');
    imgWrap.className = 'relative aspect-[63/88] w-full rounded-xl overflow-hidden bg-slate-900 flex items-center justify-center';
    const ownership = getCardBinderOwnershipStatus(card);
    if (ownership === 'owned') {
      const ownedTag = document.createElement('span');
      ownedTag.className = 'absolute top-1.5 left-1.5 z-10 w-5 h-5 rounded-full bg-emerald-500/95 text-white text-[10px] flex items-center justify-center shadow pointer-events-none';
      ownedTag.title = 'Você já possui esta carta no fichário';
      ownedTag.innerHTML = '<i class="fa-solid fa-check"></i>';
      imgWrap.appendChild(ownedTag);
    }
    const img = document.createElement('img');
    setCatalogImage(item, img, card, ui.lang, () => {
      ui.catalogCards = ui.catalogCards.filter(c => c !== card);
      if (ui.catalogMatches) {
        ui.catalogMatches = ui.catalogMatches.filter(c => c !== card);
        updateCatalogCounters(ui.catalogMatches.length, 'Catálogo por número');
      } else {
        updateCatalogCounters(ui.catalogCards.length + (ui.catalogHasMore ? '+' : ''), 'Catálogo Global');
      }
      updateCatalogStateViews(false, !ui.catalogCards.length);
      if (!grid.childElementCount && ui.catalogHasMore) fetchCatalogCards(false);
    });
    img.loading = 'lazy';
    img.className = 'w-full h-full object-contain group-hover:scale-105 transition-transform duration-200 pointer-events-none';
    // Botão flutuante de adicionar ao fichário
    const addOverlay = document.createElement('div');
    addOverlay.className = 'absolute inset-0 bg-slate-950/35 opacity-0 group-hover:opacity-100 transition flex items-center justify-center';
    addOverlay.innerHTML =
      '<span class="w-8 h-8 rounded-full bg-amber-400 text-slate-950 font-bold flex items-center justify-center shadow-lg transform scale-90 group-hover:scale-100 transition">' +
        '<i class="fa-solid fa-plus"></i>' +
      '</span>';
    imgWrap.appendChild(img);
    imgWrap.appendChild(addOverlay);
    // Nome e Número/Coleção sempre visíveis abaixo da foto
    const meta = document.createElement('div');
    meta.className = 'mt-1.5 text-center px-0.5';
    meta.innerHTML =
      '<div class="text-[11px] font-bold text-slate-100 truncate" title="' + escapeHtml(card.name) + '">' +
        escapeHtml(card.name) +
      '</div>' +
      '<div class="text-[10px] text-slate-400 truncate">' +
        (card.localId ? '#' + escapeHtml(displayCardNumber(card.localId)) : '') +
        (card.setName ? (card.localId ? ' • ' : '') + escapeHtml(card.setName) : '') +
      '</div>';
    item.appendChild(imgWrap);
    item.appendChild(meta);
    // Clique adiciona direto ao bolso selecionado ou próximo bolso livre
    item.addEventListener('click', function () {
      addCardToBinder(card);
    });
    // Arrastar para um bolso específico do fichário
    item.addEventListener('dragstart', function (e) {
      ui.dragPayload = { source: 'catalog', card: card };
      e.dataTransfer.effectAllowed = 'copy';
      try { e.dataTransfer.setData('text/plain', card.id); } catch (_) {}
    });
    item.addEventListener('dragend', function () {
      ui.dragPayload = null;
      clearPageTurnTimer();
    });
    fragment.appendChild(item);
  });
  grid.appendChild(fragment);
}

export function toggleFilterPopover(forceState) {
  ui.filterPopoverOpen = typeof forceState === 'boolean' ? forceState : !ui.filterPopoverOpen;
  const popover = document.getElementById('catalogFilterPopover');
  const btn = document.getElementById('toggleFilterPopoverBtn');
  popover.classList.toggle('hidden', !ui.filterPopoverOpen);
  btn.setAttribute('aria-expanded', String(ui.filterPopoverOpen));
}
export async function switchCatalogLanguage(newLang) {
  if (ui.lang === newLang) return;
  ui.lang = newLang;
  const ptBtn = document.getElementById('langPtBtn');
  const enBtn = document.getElementById('langEnBtn');
  if (newLang === 'pt') {
    ptBtn.className = 'py-1.5 px-2 rounded-lg font-bold text-[11px] transition bg-emerald-600 text-white';
    enBtn.className = 'py-1.5 px-2 rounded-lg font-bold text-[11px] transition text-slate-400 hover:text-white';
  } else {
    enBtn.className = 'py-1.5 px-2 rounded-lg font-bold text-[11px] transition bg-sky-600 text-white';
    ptBtn.className = 'py-1.5 px-2 rounded-lg font-bold text-[11px] transition text-slate-400 hover:text-white';
  }
  await loadSetsForCurrentLang();
  fetchCatalogCards(true);
}
export function setCatalogStatusFilter(newStatus) {
  ui.filterStatus = newStatus;
  fetchCatalogCards(true);
}
