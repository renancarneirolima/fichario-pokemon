import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getTotalPages, findNextEmptySlotIndex, compareCardNumbers, validateState,
  buildOwnershipIndex, getCardBinderOwnershipStatus,
} from '../js/logica.js';

const card = {id: 'base1-58', name: 'Pikachu'};
const book = (overrides = {}) => ({
  rows: 1, cols: 2, totalPages: 3, currentPage: 1, viewMode: 2, slots: [], ...overrides,
});

test('getTotalPages respeita o intervalo de 1 a 200', () => {
  for (const [value, expected] of [[undefined, 1], [0, 1], [-1, 1], ['12', 12], [200, 200], [201, 200]]) {
    assert.equal(getTotalPages(book({totalPages: value})), expected);
  }
});

test('o bolso selecionado tem prioridade se estiver livre e dentro do fichário', () => {
  const binder = book({slots: [card]});
  assert.equal(findNextEmptySlotIndex(binder, 5), 5);
  for (const invalid of [0, -1, 6]) assert.equal(findNextEmptySlotIndex(binder, invalid), 2);
});

test('busca primeiro nas páginas abertas e depois no restante do fichário', () => {
  const binder = book({slots: [null, card, card, card, card, null]});
  assert.equal(findNextEmptySlotIndex(binder), 5);
  assert.equal(findNextEmptySlotIndex({...binder, viewMode: 1}), 0);
});

test('expansão pula cartas preservadas além da última página', () => {
  assert.equal(findNextEmptySlotIndex(book({totalPages: 1, currentPage: 0, slots: [card, card, card]})), 3);
  const full = book({totalPages: 200, slots: Array(400).fill(card)});
  assert.equal(findNextEmptySlotIndex(full), 400);
});

test('compareCardNumbers ordena números naturalmente, depois prefixos e símbolos', () => {
  const ids = ['TG10', '?', '10', 'TG2', '2'];
  assert.deepEqual(ids.map(localId => ({localId})).sort(compareCardNumbers).map(c => c.localId),
    ['2', '10', 'TG2', 'TG10', '?']);
});

test('números equivalentes desempatam por nome, coleção e ID', () => {
  const base = {localId: '01', name: 'Eevee', setName: 'Base', id: 'a'};
  assert.equal(compareCardNumbers(base, {...base, localId: '1'}), 0);
  for (const change of [{name: 'Pikachu', setName: 'A'}, {setName: 'Jungle', id: '0'}, {id: 'b'}]) {
    assert.ok(compareCardNumbers(base, {...base, ...change}) < 0);
  }
});

test('validateState migra minPages e aplica os padrões das preferências antigas', () => {
  const source = {minPages: 8, viewMode: 1, showCardNames: true, slots: [null, card]};
  const result = validateState(source);
  assert.equal(result.totalPages, 8);
  assert.equal(result.viewMode, 2);
  assert.equal(result.showCardNames, false);
  assert.deepEqual(result.slots, source.slots);
  assert.notEqual(result.slots[1], card);
  assert.equal(source.viewMode, 1);
});

test('validateState preserva escolhas explícitas e cartas em páginas ocultas', () => {
  const result = validateState({rows: 1, cols: 1, minPages: 8, totalPages: 1, slots: [null, card],
    viewMode: 1, viewModeChosen: true, showCardNames: true, cardLabelPreferenceSet: true});
  assert.equal(result.totalPages, 1);
  assert.equal(result.viewMode, 1);
  assert.equal(result.showCardNames, true);
  assert.deepEqual(result.slots[1], card);
});

test('validateState rejeita estrutura, limites, dimensões e cartas inválidas', () => {
  for (const invalid of [null, {}, {slots: {}}, {slots: Array(7201).fill(null)},
    {slots: [], cols: 7}, {slots: [], totalPages: 1.5}, {slots: [], pocketH: 0},
    {slots: [], gutter: Infinity}, {slots: [{id: 'a'}]}, {slots: [{...card, owned: 'sim'}]}]) {
    assert.throws(() => validateState(invalid));
  }
});

test('Tenho prevalece entre duplicatas, independentemente da ordem', () => {
  const missing = {...card, owned: false};
  for (const slots of [[missing, card], [card, missing]]) {
    assert.equal(getCardBinderOwnershipStatus(card, buildOwnershipIndex(book({slots}))), 'owned');
  }
});

test('distingue falta de ausência, ignora bolsos ocultos e identifica cartas antigas sem ID', () => {
  const legacy = {setId: 'base1', localId: '58', name: 'Pikachu', owned: false};
  const index = buildOwnershipIndex(book({totalPages: 1, slots: [legacy, null, card]}));
  assert.equal(getCardBinderOwnershipStatus({...legacy}, index), 'missing');
  assert.equal(getCardBinderOwnershipStatus({...legacy, setId: 'promo'}, index), 'none');
  assert.equal(getCardBinderOwnershipStatus(card, index), 'none');
});
