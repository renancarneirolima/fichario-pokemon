// O tema inicial mantém o violeta da interface sem alterar os dados salvos.
export function coverColor(themeId, color) {
  return themeId === 'charizard' || !/^#[0-9a-f]{6}$/i.test(color) ? '#483180' : color;
}

// Escolhe a tinta com maior contraste WCAG, preservando o tom exato da capa.
export function coverInk(color) {
  const [r, g, b] = color.slice(1).match(/../g).map(hex => {
    const channel = parseInt(hex, 16) / 255;
    return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
  });
  const luminance = .2126 * r + .7152 * g + .0722 * b;
  return (luminance + .05) / .05 > 1.05 / (luminance + .05) ? 'black' : 'white';
}

export function applyCoverColor(element, binder) {
  const color = coverColor(binder.themeId, binder.binderColor);
  element.style.setProperty('--binder-color', color);
  element.style.setProperty('--cover-ink', coverInk(color));
  return color;
}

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
