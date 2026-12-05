// Keep the original storage key so existing progress and notes survive the update.
const STORAGE_KEY = 'daily-briefing-v1';
const REQUIRED_TEXT = [
    'id', 'date', 'source', 'title', 'summary', 'passage',
    'translation', 'question', 'explanation',
];
const isTextPair = (pair) => Array.isArray(pair) && pair.length === 2
    && pair.every((item) => typeof item === 'string');

export function isArticle(article) {
    return Boolean(article)
        && REQUIRED_TEXT.every((key) => typeof article[key] === 'string')
        && /^\d{4}-\d{2}-\d{2}$/.test(article.date)
        && Array.isArray(article.vocab) && article.vocab.every(isTextPair)
        && (!article.grammar || (Array.isArray(article.grammar) && article.grammar.every(isTextPair)))
        && Array.isArray(article.options) && article.options.length > 1
        && article.options.every((option) => typeof option === 'string')
        && Number.isInteger(article.answer)
        && article.answer >= 0 && article.answer < article.options.length;
}

function record(value) {
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function vocabularyProgress(value) {
    const entries = Object.entries(record(value)).filter(([, attempt]) =>
        attempt && typeof attempt.answer === 'string' && typeof attempt.correct === 'boolean'
        && Array.isArray(attempt.accepted) && attempt.accepted.every((answer) => typeof answer === 'string'));
    return Object.fromEntries(entries);
}

export function createStore(storage, onStorageError = () => {}) {
    let initial = {};
    try {
        initial = record(JSON.parse(storage.getItem(STORAGE_KEY) || '{}'));
    } catch {
        // A corrupt or unavailable cache must not prevent loading the archive.
    }

    const state = {
        articles: Array.isArray(initial.articles) ? initial.articles.filter(isArticle) : [],
        notes: record(initial.notes),
        answers: record(initial.answers),
        done: record(initial.done),
        vocabProgress: vocabularyProgress(initial.vocabProgress),
    };
    let warned = false;

    function save() {
        try {
            storage.setItem(STORAGE_KEY, JSON.stringify(state));
        } catch {
            if (!warned) {
                warned = true;
                onStorageError();
            }
        }
    }

    function mergeArticles(articles) {
        const byId = new Map(state.articles.map((article) => [article.id, article]));
        let changed = false;
        for (const article of articles) {
            const previous = byId.get(article.id);
            if (previous && JSON.stringify(previous) === JSON.stringify(article)) continue;
            byId.set(article.id, article);
            changed = true;
        }
        if (changed) state.articles = [...byId.values()];
        return changed;
    }

    function importBackup(raw) {
        const data = JSON.parse(raw);
        const articles = Array.isArray(data) ? data : data?.articles;
        if (!Array.isArray(articles) || !articles.length || !articles.every(isArticle)) {
            throw new Error('JSON 형식이 올바르지 않습니다. 사용법의 스키마를 확인하세요.');
        }
        mergeArticles(articles);
        if (!Array.isArray(data)) {
            for (const key of ['notes', 'answers', 'done']) {
                state[key] = { ...state[key], ...record(data[key]) };
            }
            state.vocabProgress = { ...state.vocabProgress, ...vocabularyProgress(data.vocabProgress) };
        }
        save();
        return articles.map((article) => article.date).sort().at(-1);
    }

    return { state, save, mergeArticles, importBackup };
}

export function filterArticles(articles, date, query) {
    const q = query.toLowerCase().trim();
    return articles.filter((article) => {
        const searchable = [article.title, article.koTitle, article.category,
            article.source, article.passage, JSON.stringify(article.vocab)].join(' ').toLowerCase();
        return (date === 'all' || article.date === date) && (!q || searchable.includes(q));
    }).sort((a, b) => b.date.localeCompare(a.date)
        || Number(b.source === 'The Economist') - Number(a.source === 'The Economist')
        || a.id.localeCompare(b.id));
}
