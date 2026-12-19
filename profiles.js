// A static checkout works on its own. The signed-in site adds reviewed profiles.
const familyProfiles = (() => {
  const profiles = new Map();
  const host = ['patgpt.us', 'family.patgpt.us'].includes(location.hostname);
  async function load() {
    if (!host || location.protocol !== 'https:') return [];
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 7000);
    try {
      const response = await fetch('/api/relatives', {
        method: 'POST', credentials: 'same-origin', cache: 'no-store',
        signal: controller.signal, body: '{}',
        headers: {
          'content-type': 'application/json',
          'x-amz-content-sha256': '44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a'
        }
      });
      if (!response.ok) throw Error();
      const rows = await response.json();
      if (!Array.isArray(rows) || !rows.length ||
          !rows.every(row => /^[a-z0-9][a-z0-9_]+$/.test(row.id) && typeof row.name === 'string')) throw Error();
      return rows;
    } catch {
      const warning = document.getElementById('profile-warning');
      if (warning) warning.hidden = false;
      return [];
    } finally {
      clearTimeout(timeout);
    }
  }

  async function read() {
    const [response, additions] = await Promise.all([fetch('family_tree.json'), load()]);
    if (!response.ok) throw Error('Family tree unavailable');
    const {family} = await response.json();
    for (const node of additions) {
      profiles.set(node.id, node);
      family.people[node.id] = node;
    }
    return family;
  }

  function display(id) {
    const panel = document.getElementById('family-profile');
    const record = profiles.get(id);
    panel.replaceChildren();
    panel.hidden = !record;
    if (!record) return;
    const title = document.createElement('h2');
    title.textContent = record.name;
    const body = document.createElement('p');
    body.textContent = record.profile;
    panel.append(title, body);
    const links = document.createElement('div');
    for (const sibling of record.siblingIds) {
      if (!profiles.has(sibling)) continue;
      const a = document.createElement('a');
      a.href = '#' + encodeURIComponent(sibling);
      a.textContent = profiles.get(sibling).name;
      links.append(a);
    }
    if (links.childElementCount) {
      links.prepend('Siblings');
      panel.append(links);
    }
    if (record.url?.startsWith('https://')) {
      const source = document.createElement('a');
      source.href = record.url;
      source.target = '_blank';
      source.rel = 'noopener noreferrer';
      source.textContent = 'View source ↗';
      panel.append(source);
    }
  }

  function matches(person, query, normalize) {
    return [person.name, ...(profiles.get(person.id)?.names || [])]
      .some(name => normalize(name).includes(query));
  }
  return { read, display, matches };
})();
