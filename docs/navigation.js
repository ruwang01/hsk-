export function connectNavigation(onView) {
  const $ = id => document.getElementById(id);
  const tabs = ['analysis', 'lookup', 'vocabulary', 'similar'];
  const toggle = $('sidebar-toggle');
  const titles = {
    analysis: ['全文分析', '粘贴文字或上传文档，查看 HSK 等级、占比与词数分布。'],
    lookup: ['单词查询', '按原词表查询词语的 HSK 等级。'],
    vocabulary: ['等级词表', '选择等级浏览全部词语，并导出 TXT 或 Excel。'],
    similar: ['相近词查询', '按等级查找近义、反义、同语素词，并用类别和字形联想补充候选。'],
  };
  function show(name) {
    if (!tabs.includes(name)) name = 'analysis';
    for (const tab of tabs) {
      const active = name === tab;
      $(`${tab}-view`).hidden = !active;
      $(`${tab}-tab`).classList.toggle('active', active);
      $(`${tab}-tab`).setAttribute('aria-pressed', String(active));
      if (active) $(`${tab}-tab`).setAttribute('aria-current', 'page');
      else $(`${tab}-tab`).removeAttribute('aria-current');
    }
    $('workspace-title').textContent = titles[name][0];
    $('workspace-description').textContent = titles[name][1];
    onView(name);
    if (window.matchMedia('(max-width: 700px)').matches) collapse(true);
  }
  function collapse(value) {
    document.body.classList.toggle('sidebar-collapsed', value);
    toggle.setAttribute('aria-expanded', String(!value));
    toggle.setAttribute('aria-label', value ? '展开功能侧栏' : '收起功能侧栏');
    try { localStorage.setItem('hsk-sidebar-collapsed', String(value)); } catch {}
  }
  let stored;
  try { stored = localStorage.getItem('hsk-sidebar-collapsed'); } catch {}
  collapse(stored === null || stored === undefined ? window.matchMedia('(max-width: 700px)').matches : stored === 'true');
  toggle.addEventListener('click', () => collapse(toggle.getAttribute('aria-expanded') === 'true'));
  for (const tab of tabs) {
    $(`${tab}-tab`).addEventListener('click', () => {
      const hash = `#${tab}`;
      if (location.hash === hash) show(tab);
      else location.hash = hash;
    });
  }
  window.addEventListener('hashchange', () => show(location.hash.slice(1)));
  show(location.hash.slice(1));
}
