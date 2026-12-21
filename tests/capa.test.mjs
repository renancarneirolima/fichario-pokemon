import test from 'node:test';
import assert from 'node:assert/strict';
import { applyCoverColor, coverColor, coverInk } from '../capa.js';

test('o violeta inicial não substitui cores escolhidas pelo usuário', () => {
  assert.equal(coverColor('charizard', '#b91c1c'), '#483180');
  assert.equal(coverColor('custom', '#b91c1c'), '#b91c1c');
  assert.equal(coverColor('custom', '#ffffef'), '#ffffef');
  assert.equal(coverColor('custom', ''), '#483180');
});

test('o texto muda de branco para preto no limite de contraste', () => {
  assert.equal(coverInk('#483180'), 'white');
  assert.equal(coverInk('#757575'), 'white');
  assert.equal(coverInk('#767676'), 'black');
  assert.equal(coverInk('#ca8a04'), 'black');
  assert.equal(coverInk('#ffffff'), 'black');
});

test('a miniatura e a capa usam a cor exata sem modificar o fichário', () => {
  const binder = Object.freeze({ themeId: 'custom', binderColor: '#ffeecd' });
  const colors = new Map();
  const element = { style: { setProperty: (name, value) => colors.set(name, value) } };
  assert.equal(applyCoverColor(element, binder), binder.binderColor);
  assert.equal(colors.get('--binder-color'), binder.binderColor);
  assert.equal(colors.get('--cover-ink'), 'black');
});
