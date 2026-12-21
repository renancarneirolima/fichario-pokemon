export const CoverEditor = {
  mount(host, state, counts) {
    const section = document.createElement('section');
    section.className = 'cover-shell';
    section.innerHTML = `
      <div class="cover-paper">
        <div class="cover-heading">
          <div class="cover-seal" aria-hidden="true"><svg><use href="#ball"/></svg></div>
          <h2 class="cover-title"></h2>
          <p>Pokémon TCG</p>
        </div>
        <footer class="cover-counts">
          <span><strong>${counts.maxSlots}</strong>Bolsos</span>
          <span><strong>${counts.ownedCards}</strong>Tenho</span>
          <span><strong>${counts.missingCards}</strong>Não tenho</span>
        </footer>
      </div>`;
    host.append(section);
    this.setTitle(state.title);
  },
  setTitle(title) {
    const heading = document.querySelector('.cover-title');
    if (!heading) return;
    heading.textContent = heading.title = title || 'Meu Fichário';
    heading.style.setProperty('--title-size', Math.min(11, 135 / heading.textContent.length) + 'cqw');
  }
};
