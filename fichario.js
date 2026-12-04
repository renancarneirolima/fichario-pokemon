
    (function () {
      'use strict';
      /* ========================================================================
         1. TEMAS OFICIAIS E CONSTANTES
         ======================================================================== */
      const STORAGE_KEY = 'pokebinder_tcg_studio_v1';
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
      const BINDER_THEMES = [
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
      const defaultState = {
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
      let state = JSON.parse(JSON.stringify(defaultState));
      // Estado efêmero de UI e Catálogo
      const ui = {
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
      // Dicionários de tradução para filtros da API TCGdex v2 (PT-BR e EN)
      const TYPE_API_VALUES = {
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
      /* ========================================================================
         3. PERSISTÊNCIA (LOCALSTORAGE + ESTADO EMBUTIDO DO HTML EXPORTADO)
         ======================================================================== */
function validateState(data) {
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
const baseKey = STORAGE_KEY + (embeddedNode.dataset.key ? ':' + embeddedNode.dataset.key : '');
const shelfPrefix = baseKey + ':binder:';
const binderId = /^#binder-([a-z0-9-]+)$/.exec(location.hash)?.[1];
const storageKey = binderId ? shelfPrefix + binderId : baseKey;
const shelf = document.getElementById('binderShelf');

function openBinder(id) {
  const target = id ? '#binder-' + id : '';
  if (location.hash === target) { shelf.close(); return; }
  location.hash = target;
}
window.addEventListener('hashchange', () => location.reload());

function normalizeSearch(value) {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().trim();
}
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
function loadSavedState() {
  for (const read of [()=>localStorage.getItem(storageKey),()=>embeddedNode.textContent]) {
    try { const raw=read(); if(raw && raw.trim() !== 'null'){state=validateState(JSON.parse(raw));return true;} } catch(error){console.warn(error);}
  }
  return false;
}
let ownershipIndex = null;
      function saveState() {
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
            warning.onclick=exportCollectionJson; document.body.prepend(warning);
          }
          return false;
        }
      }
      /* ========================================================================
         4. RESOLUÇÃO INTELIGENTE DE IMAGENS (TCGdex PT -> EN -> PokéTCG -> Placeholder)
         ======================================================================== */
      function displayCardNumber(localId) {
        return String(localId ?? '').replace(/^0+(?=[0-9])/, '');
      }
      function extractSetIdFromCardId(cardId) {
        if (!cardId || typeof cardId !== 'string') return '';
        const idx = cardId.lastIndexOf('-');
        return idx > 0 ? cardId.substring(0, idx) : '';
      }
      const unavailableCatalogImages = new Set();
      function catalogHasImage(card, lang) {
        return !unavailableCatalogImages.has(lang + '/' + card.id) && Boolean(
          snapshot.frontImages?.[card.id] || card.image || card.directImageSmall || card.directImageLarge ||
          (card.localId && ui.enSetAssetMap[card.setId || extractSetIdFromCardId(card.id)])
        );
      }
      function setCatalogImage(item, img, card, lang, removed) {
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
      function setCardImage(img, card, quality, language = ui.lang, unavailable) {
        const urls = new Set();
        const addAsset = base => {
          if (!base) return;
          urls.add(/\.(webp|png|jpe?g)(?:[?#]|$)/i.test(base) ? base : base + '/' + quality + '.webp');
        };
        const alternate = snapshot.frontImages?.[card.id];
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
      /* ========================================================================
         5. CÁLCULOS DE GRADE, PÁGINAS E REORGANIZAÇÃO DINÂMICA
         ======================================================================== */
      function getSlotsPerPage() {
        return Math.max(1, Number(state.cols) * Number(state.rows));
      }
      function getTotalPages() {
        return Math.min(200, Math.max(1, Number(state.totalPages) || 1));
      }
      function getMaxBinderSlots() {
        return getTotalPages() * getSlotsPerPage();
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
      function spreadStart(page) {
        return state.viewMode === 2 && page > 0 ? page - (page-1)%2 : page;
      }
      function clampCurrentPage() {
        const total = getTotalPages();
        if (state.currentPage >= total) {
          state.currentPage = Math.max(0, total - 1);
        }
        state.currentPage = spreadStart(state.currentPage);
      }
      // Ajusta largura base do bolso conforme quantidade de colunas para manter proporção harmônica
      function updateCssVariables() {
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
      /* ========================================================================
         6. RENDERIZAÇÃO COMPLETA DO FICHÁRIO E BOLSOS
         ======================================================================== */
      let coverVisible = true;
      function renderBinder(withAnimation) {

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
        const coverOnly = state.currentPage === 0 && state.viewMode === 1 && coverVisible;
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
      function syncControlButtonsUI() {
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
      /* ========================================================================
         7. ADIÇÃO, REORDENAÇÃO E DRAG & DROP DE CARTAS
         ======================================================================== */
      function normalizeCatalogCardForBinder(rawCard, ownedDefault) {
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
      function findNextEmptySlotIndex() {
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
      function addCardToBinder(rawCard, targetSlotIndex) {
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
      function placeCard(rawCard, idx, owned) {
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
        coverVisible = false;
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
      function bindCardDragging(turnPage) {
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
      function clearPageTurnTimer() {
        if (ui.pageTurnTimer) {
          clearTimeout(ui.pageTurnTimer);
          ui.pageTurnTimer = null;
        }
      }
      /* ========================================================================
         8. INTEGRAÇÃO COM A API TCGdex v2 + FILTROS COMBINÁVEIS + FALLBACK
         ======================================================================== */
      function findSetNameById(setId) {
        if (!setId) return '';
        const list = ui.setsByLang[ui.lang] || [];
        const found = list.find((s) => s.id === setId);
        if (found) return found.name;
        const foundEn = (ui.setsByLang.en || []).find((s) => s.id === setId);
        return foundEn ? foundEn.name : setId.toUpperCase();
      }
      // Verifica se uma carta está no fichário como "Tenho" ou "Falta"
      function getCardBinderOwnershipStatus(card) {
        const key = c => c.id || [c.setId,c.name,c.localId].join('|');
        if (!ownershipIndex) {
          ownershipIndex = new Map();
          for (const slot of state.slots.slice(0,getMaxBinderSlots())) {
            if (slot && ownershipIndex.get(key(slot)) !== 'owned') ownershipIndex.set(key(slot),slot.owned === false ? 'missing':'owned');
          }
        }
        return ownershipIndex.get(key(card)) || 'none';
      }
      // Carrega o mapa de assets em Inglês em segundo plano para garantir 100% de fotos mesmo quando PT não tiver scan
      async function preloadEnglishSetAssetMap() {
        if (Object.keys(ui.enSetAssetMap).length > 0) return;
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
      function renderSetDropdownOptions(preserveVal, filterText) {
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
      // Busca cartas no catálogo combinando Nome, Coleção, Tipo, Raridade e Status no Fichário
      const starterCards = [
        ['58', 'Pikachu'], ['44', 'Bulbasaur'], ['63', 'Squirtle'],
        ['46', 'Charmander'], ['4', 'Charizard'], ['2', 'Blastoise']
      ].map(([localId, name]) => ({
        id: 'base1-' + localId, localId, name, setId: 'base1', setName: 'Base Set',
        directImageSmall: 'https://images.pokemontcg.io/base1/' + localId + '.png',
        directImageLarge: 'https://images.pokemontcg.io/base1/' + localId + '_hires.png'
      }));
      async function fetchCatalogUrl(url) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 9000);
        try { return await fetch(url, {signal:controller.signal}); }
        finally { clearTimeout(timer); }
      }
      const snapshot = JSON.parse(document.getElementById('catalog-data').textContent);
      const numericOrder = new Intl.Collator('pt-BR', {numeric:true, sensitivity:'base'});
      function compareCardNumbers(a,b) {
        const rank = value => /^\d/.test(value) ? 0 : /^[a-z]/i.test(value) ? 1 : 2;
        return rank(a.localId) - rank(b.localId)
          || numericOrder.compare(a.localId,b.localId)
          || numericOrder.compare(a.name,b.name)
          || numericOrder.compare(a.setName,b.setName)
          || numericOrder.compare(a.id,b.id);
      }
      const localSets = {};
      const localCards = {};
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
      // Compute each search string once per card, on first use in either catalog.
      const cardSearchIndex = new WeakMap();
      function matchesCatalogQuery(card, term) {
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
      let catalogVersion = 0;
      async function fetchCatalogCards(reset) {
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
      /* ========================================================================
         9. PREENCHER FICHÁRIO COM UMA COLEÇÃO INTEIRA (MASTER SET)
         ======================================================================== */
      function openFillMasterSetDialog() {
        if (!ui.currentSetDetail || !Array.isArray(ui.activeSetCardsBuffer) || ui.activeSetCardsBuffer.length === 0) {
          showToast('Selecione uma coleção com cartas carregadas primeiro.', 'info');
          return;
        }
        const cards = ui.activeSetCardsBuffer.filter(card => catalogHasImage(card, ui.lang));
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
      async function openInspectModal(slotIndex) {
        const card = state.slots[slotIndex];
        if (!card) return;
        ui.inspectingSlotIndex = slotIndex;
        const modal = document.getElementById('cardInspectModal');
        modal.classList.remove('hidden');
        await populateInspectModal(slotIndex);
      }
      async function populateInspectModal(slotIndex) {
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
          } catch (_) {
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
      function updateInspectOwnedButtonUI(isOwned) {
        const btn = document.getElementById('inspectToggleOwnedBtn');
        if (isOwned) {
          btn.className = 'flex-1 py-2.5 px-4 rounded-xl font-bold text-xs sm:text-sm bg-emerald-600 hover:bg-emerald-500 text-white transition flex items-center justify-center gap-2 shadow';
          btn.innerHTML = '<i class="fa-solid fa-circle-check"></i><span>Tenho na Coleção (Clique p/ Falta)</span>';
        } else {
          btn.className = 'flex-1 py-2.5 px-4 rounded-xl font-bold text-xs sm:text-sm bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-400/50 transition flex items-center justify-center gap-2';
          btn.innerHTML = '<i class="fa-regular fa-circle"></i><span>Marcada como Falta (Clique p/ Tenho)</span>';
        }
      }
      function findAdjacentOccupiedSlot(fromIndex, direction) {
        let i = fromIndex + direction;
        while (i >= 0 && i < state.slots.length) {
          if (state.slots[i]) return i;
          i += direction;
        }
        return null;
      }
      function closeInspectModal() {
        document.getElementById('cardInspectModal').classList.add('hidden');
        ui.inspectingSlotIndex = null;
      }
      // Física de inclinação 3D e reflexo holográfico no modal
      function setup3DCardInteractions() {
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
      /* ========================================================================
         11. EXPORTAR / IMPORTAR JSON E BAIXAR HTML ÚNICO AUTO-CONTIDO
         ======================================================================== */
      function exportCollectionJson() {
        saveState();
        const payload = JSON.stringify(state, null, 2);
        const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        const safeName = (state.title || 'fichario-pokemon').toLowerCase().replace(/[^a-z0-9]+/g, '-');
        a.href = url;
        a.download = safeName + '.json';
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        showToast('Coleção exportada em .json com sucesso!', 'success');
      }
      function importCollectionJson(file) {
        if (!file) return;
        const reader = new FileReader();
        reader.onload = function (e) {
          try {
            const parsed = JSON.parse(String(e.target.result || ''));
            if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.slots)) {
              showToast('Arquivo JSON inválido para o PokéBinder.', 'error');
              return;
            }
            state = validateState(parsed); coverVisible = state.currentPage === 0; ui.selectedSlotIndex=null;
            saveState();
            renderBinder(true);
            fetchCatalogCards(true);
            showToast('Fichário importado com sucesso!', 'success');
          } catch (_) {
            showToast('Não foi possível ler o arquivo .json selecionado.', 'error');
          }
        };
        reader.readAsText(file);
      }
      // WebP is already compressed. Store each image directly in a ZIP32 archive.
      function photoZip() {
        const files = [], directory = [];
        let offset = 0, centralSize = 0;
        const crcTable = Uint32Array.from({length:256}, (_, value) => {
          for (let bit = 0; bit < 8; bit++) value = value >>> 1 ^ (value & 1 ? 0xedb88320 : 0);
          return value;
        });
        function header(size, signature) {
          const bytes = new DataView(new ArrayBuffer(size));
          bytes.setUint32(0, signature, true);
          return bytes;
        }
        return {
          async add(name, blob) {
            const bytes = new Uint8Array(await blob.arrayBuffer());
            let crc = 0xffffffff;
            for (const byte of bytes) crc = crc >>> 8 ^ crcTable[(crc ^ byte) & 255];
            crc ^= 0xffffffff;
            const filename = new TextEncoder().encode(name);
            const local = header(30, 0x04034b50), central = header(46, 0x02014b50);
            central.setUint16(4, 20, true);
            central.setUint32(42, offset, true);
            for (const [record, shift] of [[local,0],[central,2]]) {
              record.setUint16(4 + shift, 20, true);
              record.setUint16(12 + shift, 33, true); // 1980-01-01, earliest ZIP date
              record.setUint32(14 + shift, crc, true);
              record.setUint32(18 + shift, blob.size, true);
              record.setUint32(22 + shift, blob.size, true);
              record.setUint16(26 + shift, filename.length, true);
            }
            files.push(local.buffer, filename, blob);
            directory.push(central.buffer, filename);
            offset += 30 + filename.length + blob.size;
            centralSize += 46 + filename.length;
            if (offset + centralSize > 0xffffffff) throw Error('A coleção excedeu o tamanho máximo do ZIP.');
          },
          finish() {
            const end = header(22, 0x06054b50);
            end.setUint16(8, directory.length / 2, true);
            end.setUint16(10, directory.length / 2, true);
            end.setUint32(12, centralSize, true);
            end.setUint32(16, offset, true);
            return new Blob([...files,...directory,end.buffer], {type:'application/zip'});
          }
        };
      }

      function exportCardImage(card, language) {
        return new Promise(resolve => {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          const timer = setTimeout(() => done(null), 25000);
          function done(result) {
            clearTimeout(timer);
            img.onload = img.onerror = null;
            resolve(result);
          }
          img.onload = () => done(img);
          setCardImage(img, card, 'high', language, () => done(null));
        });
      }

      async function downloadPagePhotos() {
        const button = document.getElementById('downloadHtmlBtn');
        if (button.disabled) return;
        const label = button.querySelector('span');
        const book = structuredClone(state), language = ui.lang;
        const perPage = book.rows * book.cols, pages = book.totalPages;
        const gap = book.useGap ? book.gutter : 0;
        const gridW = book.cols * book.pocketW + (book.cols-1)*gap;
        const gridH = book.rows * book.pocketH + (book.rows-1)*gap;
        const scale = Math.min(1460/gridW, 1900/gridH);
        const w = book.pocketW*scale, h = book.pocketH*scale;
        const pageW = Math.ceil(gridW*scale)+48, pageH = Math.ceil(gridH*scale)+84;
        const canvas = document.createElement('canvas');
        canvas.width = 2*pageW+36;
        canvas.height = 2*pageH+36;
        let missingImages = 0;
        button.disabled = true;
        try {
          const ctx = canvas.getContext('2d', {alpha:false});
          const archive = photoZip();
          function write(value,x,y,font,color,width) {
            ctx.fillStyle=color; ctx.font=font; ctx.textAlign='center';
            ctx.fillText(value,x,y,width);
          }
          async function drawPage(index,x,y) {
            ctx.fillStyle = book.sheetBg === 'transparent' ? '#eceaf1' : '#ffffff';
            ctx.fillRect(x,y,pageW,pageH);
            let next = 0;
            async function drawPockets() {
              while (next < perPage) {
                const i = next++, card = book.slots[index*perPage+i];
                const px = x+24+i%book.cols*(w+gap*scale);
                const py = y+24+Math.floor(i/book.cols)*(h+gap*scale);
                const img = card && await exportCardImage(card,language);
                ctx.save();
                ctx.beginPath(); ctx.roundRect(px,py,w,h,Math.min(w,h)*.05);
                ctx.fillStyle='#f9f7fa'; ctx.fill(); ctx.clip();
                if (img) {
                  const size = Math.min(w/img.naturalWidth,h/img.naturalHeight);
                  const iw = img.naturalWidth*size, ih = img.naturalHeight*size;
                  if (book.collectionMode && card.owned === false) ctx.filter='grayscale(1)';
                  ctx.drawImage(img,px+(w-iw)/2,py+(h-ih)/2,iw,ih);
                  ctx.filter='none';
                } else if (card) {
                  missingImages++;
                  write(card.name,px+w/2,py+h/2,'bold '+Math.max(12,w*.07)+'px sans-serif','#37323d',w*.9);
                }
                if (card && book.showCardNames) {
                  ctx.fillStyle='#191623df'; ctx.fillRect(px,py+h*.84,w,h*.16);
                  write(card.name,px+w/2,py+h*.91,'bold '+h*.059+'px sans-serif','white',w*.95);
                  write([card.setName,displayCardNumber(card.localId)].filter(Boolean).join(' · '),
                    px+w/2,py+h*.975,h*.05+'px sans-serif','white',w*.95);
                }
                ctx.strokeStyle='#c8c3ce'; ctx.lineWidth=2; ctx.stroke(); ctx.restore();
              }
            }
            await Promise.all(Array.from({length:Math.min(perPage,6)},drawPockets));
            write('Página '+(index+1),x+pageW/2,y+pageH-16,'500 24px sans-serif','#655f6a',pageW*.9);
          }
          for (let first=0;first<pages;first+=4) {
            const last = Math.min(first+4,pages);
            label.textContent = 'Exportando '+(Math.floor(first/4)+1)+'/'+Math.ceil(pages/4);
            ctx.fillStyle='#e6e3ea'; ctx.fillRect(0,0,canvas.width,canvas.height);
            for (let page=first;page<last;page++) {
              const slot=page-first;
              await drawPage(page,12+(slot%2)*(pageW+12),12+Math.floor(slot/2)*(pageH+12));
            }
            const blob = await new Promise(resolve => canvas.toBlob(resolve,'image/png'));
            if (blob?.type !== 'image/png') throw Error('Este navegador não conseguiu gerar imagens PNG.');
            await archive.add('paginas-'+String(first+1).padStart(3,'0')+'-'+String(last).padStart(3,'0')+'.png',blob);
          }
          const url = URL.createObjectURL(archive.finish());
          const link = document.createElement('a');
          link.href=url; link.download=(book.title || 'fichario').replace(/[<>:"/\\|?*]/g,'-')+'.zip';
          document.body.append(link); link.click(); link.remove();
          setTimeout(()=>URL.revokeObjectURL(url),60000);
          showToast(missingImages ? 'ZIP gerado. '+missingImages+' bolso(s) com imagem indisponível exibem o nome da carta.' : 'Coleção exportada em ZIP!',missingImages ? 'info' : 'success');
        } catch (error) {
          showToast(error.message || 'Falha ao exportar as páginas.','error');
        } finally {
          canvas.width=canvas.height=1;
          button.disabled=false; label.textContent='Exportar';
        }
      }

      /* ========================================================================
         12. MODAIS CUSTOMIZADOS E TOASTS
         ======================================================================== */
      function openCustomDialog(opts) {
        const modal = document.getElementById('customDialogModal');
        document.getElementById('dialogTitle').textContent = opts.title || 'Confirmar';
        document.getElementById('dialogMessage').textContent = opts.message || '';
        document.getElementById('dialogConfirmBtn').textContent = opts.confirmLabel || 'Confirmar';
        document.getElementById('dialogFillOptions').classList.toggle('hidden', !opts.showFillOptions);
        ui.dialogCallback = opts.onConfirm || null;
        modal.classList.remove('hidden');
      }
      function closeCustomDialog() {
        document.getElementById('customDialogModal').classList.add('hidden');
        ui.dialogCallback = null;
      }
      function showToast(message, type) {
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
      function escapeHtml(str) {
        return String(str || '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;');
      }
      /* ========================================================================
         14. EVENTOS E CONTROLES INTERATIVOS DA INTERFACE
         ======================================================================== */
      function renderThemeButtons() {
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
            state.binderAccent = theme.accent;
            state.binderStitch = theme.stitch;
            state.themeIcon = theme.icon;
            saveState();
            renderBinder(false);
          });
          container.appendChild(btn);
        });
      }
      const picker = document.getElementById('picker');
      const field = name => document.getElementById('picker' + name);
      const chosen = new Map();
      let matches = [], shown = 0;

      function toggleCatalogDrawer(forceState) {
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
        refreshSets();
        renderChosen();
        picker.showModal();
        field('Query').focus();
      }
      picker.onclose = () => {
        ui.selectedSlotIndex = null;
        renderBinder(false);
      };
      field('Close').onclick = field('Cancel').onclick = () => picker.close();

      function refreshSets() {
        const select = field('Set');
        select.replaceChildren(new Option('Todas as coleções', ''));
        for (const set of localSets[field('Lang').value]) select.add(new Option(set.name, set.id));
        searchPicker();
      }
      function searchPicker() {
        const query = normalizeSearch(field('Query').value);
        const set = field('Set').value;
        matches = query.length < 3 ? [] : localCards[field('Lang').value].filter(card =>
          (!set || set === card.setId) && matchesCatalogQuery(card, query) && catalogHasImage(card, field('Lang').value));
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
        coverVisible = false;
        state.currentPage = spreadStart(Math.floor(pending[0][0]/spp));
        saveState();
        picker.close();
      };
      function toggleFilterPopover(forceState) {
        ui.filterPopoverOpen = typeof forceState === 'boolean' ? forceState : !ui.filterPopoverOpen;
        const popover = document.getElementById('catalogFilterPopover');
        const btn = document.getElementById('toggleFilterPopoverBtn');
        popover.classList.toggle('hidden', !ui.filterPopoverOpen);
        btn.setAttribute('aria-expanded', String(ui.filterPopoverOpen));
      }
      async function switchCatalogLanguage(newLang) {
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
      function setCatalogStatusFilter(newStatus) {
        ui.filterStatus = newStatus;
        fetchCatalogCards(true);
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
          if (!coverVisible || state.currentPage!==0) state.currentPage=spreadStart(pages.indexOf(state.currentPage));
          ui.selectedSlotIndex=null;
          ui.lastAddedSlotIndex=null;
          saveState();
          renderBinder(false);
          dialog.close();
        };
      }

      function bindAllEvents() {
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
        // Argolas vs Sem Argolas
        document.querySelectorAll('.spine-style-btn').forEach((btn) => {
          btn.addEventListener('click', function () {
            state.spineStyle = btn.dataset.spine || 'rings';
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
          if (state.viewMode === 1 && coverVisible && state.currentPage === 0) {
            if (direction < 0) return;
            coverVisible = false;
          } else if (state.viewMode === 1 && direction < 0 && state.currentPage === 0) {
            coverVisible = true;
          } else {
            coverVisible = false;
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
        // Botão Baixar HTML Único
        document.getElementById('downloadHtmlBtn').addEventListener('click', downloadPagePhotos);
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
          if (shelf.open || picker.open || document.getElementById('ownershipDialog').open) return;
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
      /* ========================================================================
         15. INICIALIZAÇÃO DA APLICAÇÃO
         ======================================================================== */
      async function initApp() {
        loadSavedState();
        coverVisible = state.currentPage === 0;
        renderThemeButtons();
        toggleCatalogDrawer(false);
        setup3DCardInteractions();
        bindAllEvents();
        renderBinder(false);
        // Carrega mapas de expansões e catálogo oficial paralelamente
        void preloadEnglishSetAssetMap();
        renderSetDropdownOptions('', '');

      }
      window.addEventListener('DOMContentLoaded', initApp);
    })();
  