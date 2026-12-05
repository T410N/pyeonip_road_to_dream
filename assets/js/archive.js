import { isArticle } from './store.js';

const DATE_FILE = /^\d{4}-\d{2}-\d{2}\.json$/;

// Resolve relative to the website, not the GitHub Pages domain root.
export async function fetchArchive(fetcher = fetch) {
    async function readJson(path) {
        const response = await fetcher(path, { cache: 'no-store' });
        if (!response.ok) throw new Error(`Cannot read ${path}`);
        return response.json();
    }

    const files = await readJson('./data/index.json');
    if (!Array.isArray(files) || !files.every((file) => typeof file === 'string' && DATE_FILE.test(file))) {
        throw new Error('목록 형식 오류');
    }

    const results = await Promise.allSettled([...new Set(files)].map(async (file) => {
        const articles = await readJson(`./data/${file}`);
        if (!Array.isArray(articles) || !articles.every(isArticle)) {
            throw new Error(`Invalid articles in ${file}`);
        }
        return articles;
    }));

    const articles = [];
    let failed = 0;
    for (const result of results) {
        if (result.status === 'fulfilled') articles.push(...result.value);
        else failed += 1;
    }
    return { articles, failed };
}
