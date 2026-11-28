const CoverEditor = {
  validate() { return {paper: '#ffffff'}; },
  mount(host, state, counts) {
    const section = document.createElement('section');
    section.className = 'cover-shell';
    section.innerHTML = `<div class="cover-paper"><h2 class="cover-title"></h2><footer class="cover-counts"><span class="count-total"><strong>${counts.maxSlots}</strong> Bolsos</span><span class="count-owned"><strong>${counts.ownedCards}</strong> Tenho</span><span class="count-missing"><strong>${counts.missingCards}</strong> Não tenho</span></footer></div>`;
    section.querySelector('.cover-title').textContent = state.title || 'Meu Fichário';
    host.append(section);
  }
};
