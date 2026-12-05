import { $, element, copyText } from './dom.js';
import { createStore, filterArticles } from './store.js';
import { fetchArchive } from './archive.js';
import { renderArticle } from './article.js';

const store = createStore(localStorage, () => {
    alert('브라우저 저장소를 사용할 수 없습니다. 백업을 내려받아 기록을 보존하세요.');
});

function render() {
    const articles = filterArticles(store.state.articles, $('dates').value, $('search').value);
    const list = $('list');
    const economistCount = articles.filter((article) => article.source === 'The Economist').length;
    $('count').textContent = `${articles.length}개 기사 · The Economist ${economistCount}개`;

    function updateProgress() {
        const completed = articles.filter((article) => store.state.done[article.id]).length;
        $('progress').textContent = `학습 완료 ${completed} / ${articles.length}`;
    }
    updateProgress();
    list.replaceChildren();
    if (!articles.length) {
        list.append(element('div', '해당 조건의 기사가 없습니다.', 'empty'));
        return;
    }
    articles.forEach((article, index) => {
        list.append(renderArticle(article, index, store, updateProgress));
    });
}

function refreshDates(preferredDate) {
    const dates = [...new Set(store.state.articles.map((article) => article.date))].sort().reverse();
    const select = $('dates');
    select.replaceChildren(...[...dates, 'all'].map((date) => {
        const option = element('option', date === 'all' ? '전체 날짜' : date);
        option.value = date;
        return option;
    }));
    select.value = [...dates, 'all'].includes(preferredDate) ? preferredDate : dates[0] || 'all';
    render();
}

function downloadBackup() {
    const blob = new Blob([JSON.stringify(store.state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = element('a');
    link.href = url;
    link.download = 'daily-briefing-backup.json';
    link.click();
    URL.revokeObjectURL(url);
}

function bindEvents() {
    $('dates').addEventListener('change', render);
    $('search').addEventListener('input', render);
    $('import').addEventListener('click', () => $('importDialog').showModal());
    $('help').addEventListener('click', () => $('helpDialog').showModal());
    $('export').addEventListener('click', downloadBackup);
    $('copyPrompt').addEventListener('click', () => copyText($('prompt').value));
    document.querySelectorAll('[data-close]').forEach((button) => {
        button.addEventListener('click', () => $(button.dataset.close).close());
    });

    $('file').addEventListener('change', async () => {
        try {
            const file = $('file').files[0];
            if (file) $('json').value = await file.text();
        } catch (error) {
            $('msg').textContent = error.message;
        }
    });
    $('submit').addEventListener('click', () => {
        try {
            const newestDate = store.importBackup($('json').value);
            refreshDates(newestDate);
            $('msg').textContent = '';
            $('json').value = '';
            $('file').value = '';
            $('importDialog').close();
        } catch (error) {
            $('msg').textContent = error.message;
        }
    });
}

async function syncArchive() {
    const status = $('syncStatus');
    try {
        const { articles, failed } = await fetchArchive();
        if (store.mergeArticles(articles)) {
            store.save();
            refreshDates();
        }
        status.textContent = failed
            ? '일부 날짜를 불러오지 못했습니다. 저장된 자료를 표시합니다.'
            : '서버 브리핑 동기화 완료 · 학습 기록은 이 브라우저에 저장됩니다.';
    } catch {
        status.textContent = '서버 연결 실패 · 저장된 자료를 표시합니다.';
    }
}

bindEvents();
refreshDates();
syncArchive();
