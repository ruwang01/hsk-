import { HSK_LEVELS, levelLabel } from './levels.js';
export const relationLabels = {
  near: '近义',
  opposite: '反义',
  morpheme: '同语素',
  related: '一般关联',
  category: '同类别',
  character: '同字词',
};

export function createRelationIndex(groups, levels) {
  const index = new Map();
  function connect(source, destination, group) {
    if (source === destination || !levels.has(source) || !levels.has(destination)) return;
    if (!index.has(source)) index.set(source, new Map());
    const neighbors = index.get(source);
    if (!neighbors.has(destination)) neighbors.set(destination, new Map());
    const evidence = neighbors.get(destination);
    if (!evidence.has(group.type)) evidence.set(group.type, group.note);
  }
  for (const group of groups) {
    if (!Object.hasOwn(relationLabels, group.type)) continue;
    if (group.type === 'opposite') {
      const [left, right] = group.sides;
      for (const a of left) for (const b of right) {
        connect(a, b, group);
        connect(b, a, group);
      }
    } else {
      for (const a of group.words) for (const b of group.words) connect(a, b, group);
    }
  }
  index.characters = new Map();
  for (const word of levels.keys()) {
    for (const character of new Set(word)) {
      if (!/[\p{L}\p{N}]/u.test(character)) continue;
      if (!index.characters.has(character)) index.characters.set(character, new Set());
      index.characters.get(character).add(word);
    }
  }
  return index;
}

export function searchRelations(index, levels, { word, targetLevels, relations, excluded = [], sourceLevel }) {
  const exclude = new Set([word, ...excluded]);
  const selectedLevels = new Set(targetLevels);
  const selectedRelations = new Set(relations);
  const candidates = [];
  const neighbors = new Map(index.get(word) ?? []);
  if (selectedRelations.has('character')) {
    for (const character of new Set(word)) {
      for (const candidate of index.characters?.get(character) ?? []) {
        const existing = neighbors.get(candidate) ?? new Map();
        const evidence = new Map(existing);
        if (!evidence.has('character')) evidence.set('character', `共享汉字“${character}”，可作字形联想，需结合词义核对`);
        neighbors.set(candidate, evidence);
      }
    }
  }
  for (const [candidate, evidence] of neighbors) {
    const level = levels.get(candidate);
    if (exclude.has(candidate) || !selectedLevels.has(level)) continue;
    const matches = [...evidence].filter(([type]) => selectedRelations.has(type));
    if (matches.length) candidates.push({ word: candidate, level, matches });
  }
  const priority = Object.keys(relationLabels);
  candidates.sort((a, b) =>
    Math.min(...a.matches.map(([key]) => priority.indexOf(key))) - Math.min(...b.matches.map(([key]) => priority.indexOf(key))) ||
    Number(b.level === sourceLevel) - Number(a.level === sourceLevel) ||
    b.matches.length - a.matches.length ||
    b.level - a.level ||
    a.word.localeCompare(b.word, 'zh-CN'));
  return candidates;
}

export function connectSimilar(levelBadge) {
  const $ = id => document.getElementById(id);
  const form = $('similar-form');
  const query = $('similar-word');
  const source = $('similar-source');
  const message = $('similar-message');
  const cards = $('similar-results');
  let levels;
  let index;
  let loading;
  let searched = false;
  let searchRequest = 0;
  let selectedManually = false;

  function checks(name) {
    return [...form.querySelectorAll(`input[name="${name}"]:checked`)].map(input => input.value);
  }

  function sourceLevel() {
    return Number(source.value) || levels?.get(query.value.trim()) || null;
  }

  function setTargetLevels(values) {
    for (const checkbox of form.querySelectorAll('input[name="target-level"]')) {
      checkbox.checked = values.includes(Number(checkbox.value));
    }
  }

  function syncSource() {
    const word = query.value.trim();
    const level = levels?.get(word);
    $('similar-detected').textContent = word ? level ? `词表等级 · ${levelLabel(level)}` : '词表未收录该词，可手动选择输入等级。' : '';
    if (!selectedManually && sourceLevel()) {
      const n = sourceLevel();
      setTargetLevels([n, n - 1].filter(value => value >= 1));
    }
  }

  async function getIndex() {
    if (index) return index;
    if (!loading) {
      loading = fetch(new URL('./relations.json', import.meta.url)).then(async response => {
        if (!response.ok) throw new Error('关系词库加载失败，请重试。');
        const data = await response.json();
        index = createRelationIndex(data.groups, levels);
        $('similar-coverage').textContent = `语义关系覆盖 ${index.size.toLocaleString('zh-CN')} 个词 · 同字词作为补充 · 候选等级来自原词表`;
        return index;
      }).catch(error => { loading = null; throw error; });
    }
    return loading;
  }

  async function run() {
    const request = ++searchRequest;
    if (!levels || !query.value.trim()) {
      cards.replaceChildren();
      message.textContent = '请输入要查询的词语。';
      return;
    }
    searched = true;
    const state = {
      word: query.value.trim(),
      sourceLevel: sourceLevel(),
      targetLevels: checks('target-level').map(Number),
      relations: checks('relation'),
      excluded: $('similar-excluded').value.split(/[\s,，、;；]+/u).filter(Boolean),
    };
    cards.replaceChildren();
    if (!state.targetLevels.length || !state.relations.length) {
      message.textContent = '请至少勾选一个目标等级和一种词语关系。';
      return;
    }
    message.textContent = '正在查询…';
    try {
      await getIndex();
      // Inputs may change while the relation file is loading.
      if (request !== searchRequest || query.value.trim() !== state.word ||
          JSON.stringify(checks('target-level').map(Number)) !== JSON.stringify(state.targetLevels) ||
          JSON.stringify(checks('relation')) !== JSON.stringify(state.relations) ||
          sourceLevel() !== state.sourceLevel ||
          $('similar-excluded').value.split(/[\s,，、;；]+/u).filter(Boolean).join('\0') !== state.excluded.join('\0')) return;
      const results = searchRelations(index, levels, state);
      if (!results.length) {
        message.textContent = index.has(state.word)
          ? '当前筛选条件下没有候选词，可以调整等级、关系或排除词。'
          : '初版关系词库尚未收录这个词的配对。';
        return;
      }
      message.textContent = `「${state.word}」找到 ${results.length} 个候选词`;
      const fragment = document.createDocumentFragment();
      for (const result of results) {
        const card = document.createElement('article');
        card.className = 'similar-card';
        const heading = document.createElement('div');
        heading.className = 'similar-card-heading';
        const word = document.createElement('strong');
        word.textContent = result.word;
        heading.append(word, levelBadge(result.level));
        const tags = document.createElement('div');
        tags.className = 'relation-tags';
        for (const [type] of result.matches) {
          const tag = document.createElement('span');
          tag.textContent = relationLabels[type];
          tags.append(tag);
        }
        const reason = document.createElement('p');
        reason.textContent = [...new Set(result.matches.map(([, note]) => note))].join('；');
        card.append(heading, tags, reason);
        fragment.append(card);
      }
      cards.replaceChildren(fragment);
    } catch (error) {
      if (request === searchRequest) message.textContent = error.message;
    }
  }

  form.addEventListener('submit', event => { event.preventDefault(); return run(); });
  query.addEventListener('input', () => {
    searched = false;
    searchRequest++;
    cards.replaceChildren();
    message.textContent = '';
    source.value = '';
    syncSource();
  });
  source.addEventListener('change', () => {
    syncSource();
    if (searched) run();
  });
  form.addEventListener('change', event => {
    if (event.target.name === 'target-level') selectedManually = true;
    if (event.target.name === 'target-level' || event.target.name === 'relation') {
      if (searched) run();
    }
  });
  $('similar-excluded').addEventListener('input', () => { if (searched) run(); });
  for (const mode of ['same', 'lower', 'both', 'all']) {
    $(`similar-${mode}`).addEventListener('click', () => {
      const n = sourceLevel();
      if (!n && mode !== 'all') {
        message.textContent = '请先输入词语，或选择输入词等级。';
        return;
      }
      if (mode === 'lower' && n === 1) {
        message.textContent = '1 级词没有更低一级，当前等级选择已保留。';
        return;
      }
      const values = mode === 'all' ? HSK_LEVELS :
        mode === 'same' ? [n] : mode === 'lower' ? [n - 1] : [n, n - 1].filter(level => level >= 1);
      setTargetLevels(values);
      selectedManually = true;
      if (searched) run();
    });
  }
  return {
    setDictionary(dictionary) {
      levels = dictionary;
      $('similar-submit').disabled = false;
      syncSource();
    },
  };
}
