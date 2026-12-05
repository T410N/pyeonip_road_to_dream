import { element, paragraphs, disclosure, button, safeUrl, copyText } from './dom.js';

function renderHeader(card, article, index) {
    const source = article.source === 'The Economist' ? 'THE ECONOMIST' : `타 매체 · ${article.source}`;
    card.append(
        element('div', `${String(index + 1).padStart(2, '0')} / ${source} / ${article.category || ''}`, 'kicker'),
        element('h2', article.title),
        element('div', article.koTitle || '', 'subtitle'),
        element('p', `${article.date} 브리핑 · ${article.published || '날짜 미확인'} 기사`, 'meta'),
    );
    if (article.access) card.append(element('div', article.access, 'warning'));
}

function renderReading(card, article) {
    card.append(element('h3', '핵심 내용'));
    paragraphs(card, article.summary);
    card.append(
        element('h3', 'English Reading Passage'),
        element('div', '기사 소재를 바탕으로 독립적으로 작성한 편입형 창작 지문', 'meta'),
    );
    const passage = element('div', undefined, 'passage');
    passage.lang = 'en';
    paragraphs(passage, article.passage);
    card.append(passage);

    const translation = disclosure('한국어 해석 펼치기');
    const content = element('div', undefined, 'translation');
    paragraphs(content, article.translation);
    translation.append(content);
    card.append(translation);
}

function renderVocabulary(card, article) {
    card.append(element('h3', '주요 어휘'));
    const rows = element('div');
    const controls = [];
    const all = button('뜻 모두 보기', () => {
        const show = !controls.every((control) => control.visible());
        controls.forEach((control) => control.set(show));
        updateAllLabel();
    });
    function updateAllLabel() {
        all.textContent = controls.length && controls.every((control) => control.visible())
            ? '뜻 모두 숨기기' : '뜻 모두 보기';
    }
    card.append(all);

    for (const [word, definition] of article.vocab) {
        const row = element('div', undefined, 'word');
        const meaning = element('span', '········', 'meaning');
        let visible = false;
        const toggle = button('보기', () => {
            set(!visible);
            updateAllLabel();
        });
        function set(value) {
            visible = value;
            meaning.textContent = visible ? definition : '········';
            toggle.textContent = visible ? '숨기기' : '보기';
            toggle.setAttribute('aria-pressed', String(visible));
        }
        set(false);
        controls.push({ set, visible: () => visible });
        row.append(element('strong', word), meaning, toggle);
        rows.append(row);
    }
    card.append(rows);
}

function renderGrammar(card, article) {
    const grammar = disclosure('주요 구문 및 해석');
    for (const [phrase, meaning] of article.grammar || []) {
        const row = element('p');
        row.append(element('strong', phrase), document.createTextNode(` — ${meaning}`));
        grammar.append(row);
    }
    card.append(grammar);
}

function renderQuiz(card, article, index, store) {
    card.append(element('h3', '예상 독해 문제'), element('p', article.question));
    const feedback = element('div', undefined, 'feedback');
    feedback.setAttribute('aria-live', 'polite');
    function grade(answer) {
        const correct = answer === article.answer;
        feedback.className = `feedback ${correct ? 'ok' : 'wrong'}`;
        feedback.textContent = (correct ? '정답입니다. ' : `오답입니다. 정답: ${article.answer + 1}번. `)
            + article.explanation;
    }

    article.options.forEach((option, number) => {
        const label = element('label', undefined, 'opt');
        const input = element('input');
        input.type = 'radio';
        input.name = `q-${index}`;
        input.checked = store.state.answers[article.id] === number;
        input.addEventListener('change', () => {
            store.state.answers[article.id] = number;
            store.save();
            grade(number);
        });
        label.append(input, document.createTextNode(`${number + 1}. ${option}`));
        card.append(label);
    });
    card.append(feedback);
    if (Number.isInteger(store.state.answers[article.id])) grade(store.state.answers[article.id]);
}

function renderCompletion(card, article, store, updateProgress) {
    const label = element('label', undefined, 'complete');
    const input = element('input');
    input.type = 'checkbox';
    input.checked = Boolean(store.state.done[article.id]);
    input.addEventListener('change', () => {
        store.state.done[article.id] = input.checked;
        store.save();
        updateProgress();
    });
    label.append(input, document.createTextNode('이 기사 학습 완료'));
    card.append(label);
}

function renderSource(card, article, store) {
    const source = disclosure('원문 텍스트 및 출처');
    source.className = 'source';
    const url = safeUrl(article.url);
    if (url) {
        const link = element('a', '기사 원문 열기 ↗');
        link.href = url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        source.append(link);
    }
    source.append(
        element('p', '확인된 짧은 원문 인용', 'meta'),
        element('p', article.excerpt || '확인된 인용 없음.'),
        element('p', '직접 확보한 기사 전문을 아래에 붙여넣으면 이 브라우저에 저장됩니다.', 'note'),
    );
    const note = element('textarea');
    note.placeholder = '개인 학습용 원문 붙여넣기';
    note.setAttribute('aria-label', '개인 학습용 원문');
    note.value = store.state.notes[article.id] || '';
    note.addEventListener('input', () => {
        store.state.notes[article.id] = note.value;
        store.save();
    });
    source.append(note, button('붙여넣은 원문 복사', () => copyText(note.value)));
    card.append(source);
}

// Compose one article. Each study section can be changed independently.
export function renderArticle(article, index, store, updateProgress) {
    const card = element('article', undefined, 'article');
    renderHeader(card, article, index);
    renderReading(card, article);
    renderVocabulary(card, article);
    renderGrammar(card, article);
    renderQuiz(card, article, index, store);
    renderCompletion(card, article, store, updateProgress);
    renderSource(card, article, store);
    return card;
}
