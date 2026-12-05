import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore, isArticle, filterArticles } from '../assets/js/store.js';
import { fetchArchive } from '../assets/js/archive.js';

const article = {
    id: '2026-12-05-01', date: '2026-12-05', source: 'The Economist',
    title: 'Test', summary: 'Summary', passage: 'Passage', translation: 'Translation',
    vocab: [['word', '뜻']], question: 'Question', options: ['A', 'B'],
    answer: 1, explanation: 'Explanation',
};

test('retains existing v1 study data and replaces articles by ID', () => {
    const saved = { articles: [article], notes: { [article.id]: 'note' }, answers: { [article.id]: 1 }, done: { [article.id]: true } };
    let data = JSON.stringify(saved);
    const store = createStore({ getItem: () => data, setItem: (key, value) => { assert.equal(key, 'daily-briefing-v1'); data = value; } });
    const cached = store.state.articles;
    assert.equal(store.mergeArticles([{ ...article }]), false);
    assert.equal(store.state.articles, cached);
    assert.equal(store.mergeArticles([{ ...article, title: 'Updated' }]), true);
    store.save();
    assert.equal(store.state.articles.length, 1);
    assert.equal(JSON.parse(data).articles[0].title, 'Updated');
    assert.deepEqual(JSON.parse(data).notes, saved.notes);
    assert.deepEqual(JSON.parse(data).answers, saved.answers);
    assert.deepEqual(JSON.parse(data).done, saved.done);
});

test('validates imports and filters search results', () => {
    const store = createStore({ getItem: () => null, setItem: () => {} });
    assert.equal(store.importBackup(JSON.stringify([article])), article.date);
    assert.equal(isArticle({ ...article, answer: 5 }), false);
    assert.throws(() => store.importBackup('{}'));
    assert.equal(filterArticles(store.state.articles, 'all', 'test').length, 1);
    assert.equal(filterArticles(store.state.articles, '2026-12-06', '').length, 0);
});

test('archive deduplicates dates and tolerates partial failure', async () => {
    const get = async (url) => ({
        ok: !url.includes('2026-12-06'),
        json: async () => url.endsWith('index.json')
            ? ['2026-12-05.json', '2026-12-05.json', '2026-12-06.json'] : [article],
    });
    const result = await fetchArchive(get);
    assert.deepEqual(result, { articles: [article], failed: 1 });
});

test('stores vocabulary results and restores them from a backup without dropping other study data', () => {
    const key = '["2026-12-05-01","word","뜻"]';
    const attempt = { answer: '의미', correct: true, accepted: ['의미'] };
    let raw = JSON.stringify({ articles: [article], done: { [article.id]: true } });
    const storage = { getItem: () => raw, setItem: (_, value) => { raw = value; } };
    const store = createStore(storage);
    assert.deepEqual(store.state.vocabProgress, {});
    store.state.vocabProgress[key] = attempt;
    store.save();
    assert.deepEqual(createStore(storage).state.vocabProgress[key], attempt);

    const restored = createStore({ getItem: () => null, setItem: () => {} });
    restored.importBackup(raw);
    assert.deepEqual(restored.state.vocabProgress[key], attempt);
    assert.equal(restored.state.done[article.id], true);

    restored.importBackup(JSON.stringify([article]));
    assert.deepEqual(restored.state.vocabProgress[key], attempt);
});
