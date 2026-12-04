import {
  loadSavedState,
  state,
  ui,
} from './js/estado.js';
import {
  preloadEnglishSetAssetMap,
  renderSetDropdownOptions,
} from './js/catalogo.js';
import {
  renderBinder,
} from './js/fichario-view.js';
import {
  setup3DCardInteractions,
  toggleCatalogDrawer,
} from './js/dialogos.js';
import {
  bindAllEvents,
  renderThemeButtons,
} from './js/ui.js';

async function initApp() {
  loadSavedState();
  ui.coverVisible = state.currentPage === 0;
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
