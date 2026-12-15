import React, { useState, useEffect, useMemo } from 'react';
import { collection, onSnapshot, doc, setDoc, deleteDoc } from 'firebase/firestore';

// ---------- Templates ----------
export const JOURNAL_TEMPLATES = {
  happiness: {
    label: 'Happiness Advantage',
    color: '#d4891a',
    fields: [
      { key: 'positiveWhat', group: 'What was a positive experience today?', label: 'What happened — describe the experience in detail' },
      { key: 'positiveWhy', group: 'What was a positive experience today?', label: 'Why was it positive? (What made it enjoyable, satisfying or meaningful)' },
      { key: 'positiveFeel', group: 'What was a positive experience today?', label: 'How did it make me feel? (Specific emotions: energized, relieved, connected…)' },
      { key: 'grateful', label: 'Things I am grateful for' },
      { key: 'kindness', label: 'Act of kindness' },
    ],
  },
  energy: {
    label: 'Energy',
    color: '#2d7fd4',
    fields: [
      { key: 'drained', label: 'What drained your energy today?' },
      { key: 'gave', label: 'What gave you energy?' },
    ],
  },
  freeform: {
    label: 'Free Form',
    color: '#6b7a8f',
    fields: [{ key: 'body', label: '' }],
  },
};

// Date helpers — everything in Eastern time.
const TZ = 'America/New_York';
const estDateKey = (d = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d); // YYYY-MM-DD
const prettyDate = (key) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' });
};
const prettyDateLong = (key) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
};
const autoTitle = (template, dateKey) => `${prettyDate(dateKey)} ${JOURNAL_TEMPLATES[template].label}`;
const entryTitle = (e) => (e.template === 'freeform' && e.title?.trim()) ? e.title.trim() : autoTitle(e.template, e.date);

const download = (name, text, type) => {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

const toMarkdown = (entries) => entries.map((e) => {
  const t = JOURNAL_TEMPLATES[e.template];
  let out = `# ${entryTitle(e)}\n\n_${prettyDateLong(e.date)} · ${t.label}${e.tags?.length ? ' · ' + e.tags.map((x) => '#' + x).join(' ') : ''}_\n\n`;
  let lastGroup = null;
  t.fields.forEach((f) => {
    const v = (e.fields?.[f.key] || '').trim();
    if (f.group && f.group !== lastGroup) { out += `## ${f.group}\n\n`; lastGroup = f.group; }
    if (f.label) out += `${f.group ? '###' : '##'} ${f.label}\n\n`;
    out += (v || '_—_') + '\n\n';
  });
  return out;
}).join('\n---\n\n');

// ---------- Styles ----------
const C = { ink: '#1a2e44', muted: '#7a8796', line: '#e3e7ec', bg: '#fafbfc', accent: '#1a2e44' };
const btn = (primary) => ({
  fontFamily: "'Inter', sans-serif", fontSize: '0.85rem', fontWeight: 500, cursor: 'pointer',
  padding: '0.5rem 0.9rem', borderRadius: 6,
  border: primary ? `1px solid ${C.accent}` : `1px solid ${C.line}`,
  background: primary ? C.accent : '#fff', color: primary ? '#fff' : C.ink,
});
const input = {
  width: '100%', boxSizing: 'border-box', fontFamily: "'Inter', sans-serif", fontSize: '0.95rem',
  padding: '0.65rem 0.75rem', border: `1px solid ${C.line}`, borderRadius: 6, color: C.ink, background: '#fff',
};
const label = { display: 'block', fontFamily: "'Inter', sans-serif", fontSize: '0.85rem', fontWeight: 600, color: C.ink, margin: '1.25rem 0 0.4rem' };
const Tag = ({ children, color, onClick, active }) => (
  <span onClick={onClick} style={{
    display: 'inline-block', fontSize: '0.72rem', fontWeight: 600, letterSpacing: '0.02em',
    padding: '0.2rem 0.55rem', borderRadius: 999, marginRight: 6, marginBottom: 4,
    cursor: onClick ? 'pointer' : 'default',
    color: active === false ? C.muted : '#fff', background: active === false ? '#fff' : (color || C.muted),
    border: `1px solid ${color || C.muted}`,
  }}>{children}</span>
);

// ---------- Component ----------
export default function JournalPage({ user, db, appId }) {
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [view, setView] = useState({ mode: 'list' }); // list | view(id) | edit(draft)
  const [filterTpl, setFilterTpl] = useState('all');
  const [filterTag, setFilterTag] = useState('');
  const [search, setSearch] = useState('');

  const colPath = user ? `artifacts/${appId}/users/${user.uid}/journal` : null;

  useEffect(() => {
    if (!colPath) return;
    return onSnapshot(collection(db, colPath),
      (snap) => { setEntries(snap.docs.map((d) => ({ id: d.id, ...d.data() }))); setLoading(false); },
      (e) => { setErr(e.message); setLoading(false); });
  }, [colPath, db]);

  const sorted = useMemo(() => [...entries].sort((a, b) =>
    (b.date || '').localeCompare(a.date || '') || (b.createdAt || 0) - (a.createdAt || 0)), [entries]);

  const allTags = useMemo(() => [...new Set(entries.flatMap((e) => e.tags || []))].sort(), [entries]);

  const filtered = sorted.filter((e) => {
    if (filterTpl !== 'all' && e.template !== filterTpl) return false;
    if (filterTag && !(e.tags || []).includes(filterTag)) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      const hay = [entryTitle(e), ...(e.tags || []), ...Object.values(e.fields || {})].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const startNew = (template) => setView({
    mode: 'edit',
    draft: { template, date: estDateKey(), title: '', fields: {}, tags: [], tagInput: '' },
  });

  const save = async (draft) => {
    const id = draft.id || `${draft.date}_${draft.template}_${Date.now()}`;
    const data = {
      template: draft.template, date: draft.date,
      title: draft.template === 'freeform' ? (draft.title || '') : '',
      fields: draft.fields || {}, tags: draft.tags || [],
      createdAt: draft.createdAt || Date.now(), updatedAt: Date.now(),
    };
    try {
      await setDoc(doc(db, colPath, id), data);
      setView({ mode: 'view', id });
    } catch (e) { alert('Save failed: ' + e.message); }
  };

  const remove = async (id) => {
    if (!window.confirm('Delete this entry? This cannot be undone.')) return;
    try { await deleteDoc(doc(db, colPath, id)); setView({ mode: 'list' }); }
    catch (e) { alert('Delete failed: ' + e.message); }
  };

  const exportAs = (fmt, list) => {
    const stamp = estDateKey();
    if (fmt === 'json') download(`journal-${stamp}.json`, JSON.stringify(list.map(({ id, ...r }) => ({ id, title: entryTitle({ ...r }), ...r })), null, 2), 'application/json');
    else download(`journal-${stamp}.md`, toMarkdown(list), 'text/markdown');
  };

  const wrap = (children) => (
    <div style={{ maxWidth: 760, margin: '0 auto', padding: '2.5rem 2rem 4rem', fontFamily: "'Inter', sans-serif", color: C.ink }}>{children}</div>
  );

  if (!user) return wrap(<p>Sign in as admin to view your journal.</p>);

  // ----- EDIT -----
  if (view.mode === 'edit') {
    const d = view.draft;
    const t = JOURNAL_TEMPLATES[d.template];
    const set = (patch) => setView({ mode: 'edit', draft: { ...d, ...patch } });
    const setField = (k, v) => set({ fields: { ...d.fields, [k]: v } });
    const addTag = () => {
      const v = (d.tagInput || '').trim().replace(/^#/, '').toLowerCase();
      if (v && !d.tags.includes(v)) set({ tags: [...d.tags, v], tagInput: '' }); else set({ tagInput: '' });
    };
    let lastGroup = null;
    return wrap(<>
      <button style={{ ...btn(false), marginBottom: '1.5rem' }} onClick={() => setView(d.id ? { mode: 'view', id: d.id } : { mode: 'list' })}>← Cancel</button>
      <Tag color={t.color}>{t.label}</Tag>
      {d.template === 'freeform' ? (
        <input style={{ ...input, fontSize: '1.5rem', fontWeight: 600, border: 'none', padding: '0.5rem 0', marginTop: '0.5rem' }}
          placeholder={autoTitle('freeform', d.date)} value={d.title} onChange={(e) => set({ title: e.target.value })} />
      ) : (
        <h1 style={{ fontSize: '1.6rem', fontWeight: 600, margin: '0.5rem 0' }}>{autoTitle(d.template, d.date)}</h1>
      )}
      <label style={label}>Date</label>
      <input type="date" style={{ ...input, width: 200 }} value={d.date} onChange={(e) => e.target.value && set({ date: e.target.value })} />

      {t.fields.map((f) => {
        const header = f.group && f.group !== lastGroup ? (lastGroup = f.group, <h3 key={f.group} style={{ fontSize: '1.05rem', margin: '2rem 0 0', fontWeight: 600 }}>{f.group}</h3>) : null;
        return (
          <div key={f.key} style={f.group ? { paddingLeft: '1rem', borderLeft: `2px solid ${C.line}` } : {}}>
            {header}
            {f.label && <label style={{ ...label, fontWeight: f.group ? 500 : 600 }}>{f.label}</label>}
            <textarea style={{ ...input, minHeight: d.template === 'freeform' ? 320 : 100, resize: 'vertical', lineHeight: 1.6, marginTop: f.label ? 0 : '1.25rem' }}
              value={d.fields[f.key] || ''} onChange={(e) => setField(f.key, e.target.value)} />
          </div>
        );
      })}

      <label style={label}>Tags</label>
      <div style={{ marginBottom: 8 }}>
        {d.tags.map((tg) => <Tag key={tg} color={C.ink} onClick={() => set({ tags: d.tags.filter((x) => x !== tg) })}>#{tg} ×</Tag>)}
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <input style={{ ...input, flex: 1 }} placeholder="Add a tag and press Enter" value={d.tagInput || ''}
          list="journal-tags" onChange={(e) => set({ tagInput: e.target.value })}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTag(); } }} />
        <button style={btn(false)} onClick={addTag}>Add</button>
        <datalist id="journal-tags">{allTags.map((tg) => <option key={tg} value={tg} />)}</datalist>
      </div>

      <div style={{ marginTop: '2rem', display: 'flex', gap: 8 }}>
        <button style={btn(true)} onClick={() => save(d)}>Save entry</button>
      </div>
    </>);
  }

  // ----- VIEW -----
  if (view.mode === 'view') {
    const e = entries.find((x) => x.id === view.id);
    if (!e) return wrap(<><button style={btn(false)} onClick={() => setView({ mode: 'list' })}>← All entries</button><p style={{ color: C.muted }}>{loading ? 'Loading…' : 'Entry not found.'}</p></>);
    const t = JOURNAL_TEMPLATES[e.template];
    let lastGroup = null;
    return wrap(<>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', marginBottom: '1.5rem' }}>
        <button style={btn(false)} onClick={() => setView({ mode: 'list' })}>← All entries</button>
        <div style={{ display: 'flex', gap: 8 }}>
          <button style={btn(false)} onClick={() => exportAs('md', [e])}>Export</button>
          <button style={btn(false)} onClick={() => setView({ mode: 'edit', draft: { ...e, fields: { ...(e.fields || {}) }, tags: e.tags || [], tagInput: '', title: e.title || '' } })}>Edit</button>
          <button style={{ ...btn(false), color: '#c0392b' }} onClick={() => remove(e.id)}>Delete</button>
        </div>
      </div>
      <h1 style={{ fontSize: '1.75rem', fontWeight: 600, margin: '0 0 0.25rem' }}>{entryTitle(e)}</h1>
      <p style={{ color: C.muted, margin: '0 0 0.75rem', fontSize: '0.9rem' }}>{prettyDateLong(e.date)}</p>
      <div><Tag color={t.color}>{t.label}</Tag>{(e.tags || []).map((tg) => <Tag key={tg} color={C.ink}>#{tg}</Tag>)}</div>
      {t.fields.map((f) => {
        const v = (e.fields?.[f.key] || '').trim();
        const header = f.group && f.group !== lastGroup ? (lastGroup = f.group, <h3 style={{ fontSize: '1.1rem', margin: '2rem 0 0', fontWeight: 600 }}>{f.group}</h3>) : null;
        return (
          <div key={f.key}>
            {header}
            <div style={f.group ? { paddingLeft: '1rem', borderLeft: `2px solid ${C.line}` } : {}}>
              {f.label && <p style={{ ...label, color: f.group ? C.muted : C.ink, fontWeight: f.group ? 500 : 600, marginTop: '1.5rem' }}>{f.label}</p>}
              <p style={{ whiteSpace: 'pre-wrap', lineHeight: 1.75, margin: f.label ? 0 : '1.5rem 0 0', color: v ? C.ink : C.muted, fontSize: '1rem' }}>{v || '—'}</p>
            </div>
          </div>
        );
      })}
    </>);
  }

  // ----- LIST -----
  const today = estDateKey();
  return wrap(<>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }}>
      <h1 style={{ fontSize: '1.75rem', fontWeight: 600, margin: 0 }}>Journal</h1>
      <span style={{ color: C.muted, fontSize: '0.85rem' }}>{prettyDateLong(today)} · private</span>
    </div>

    <p style={{ ...label, marginTop: '1.75rem' }}>New entry</p>
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      {Object.entries(JOURNAL_TEMPLATES).map(([k, t]) => (
        <button key={k} onClick={() => startNew(k)} style={{ ...btn(false), borderLeft: `4px solid ${t.color}` }}>+ {t.label}</button>
      ))}
    </div>

    <div style={{ marginTop: '2.25rem', paddingTop: '1.5rem', borderTop: `1px solid ${C.line}` }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <input style={{ ...input, flex: '1 1 200px' }} placeholder="Search entries…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <button style={btn(false)} onClick={() => exportAs('md', filtered)} disabled={!filtered.length}>Export .md</button>
        <button style={btn(false)} onClick={() => exportAs('json', filtered)} disabled={!filtered.length}>Export .json</button>
      </div>
      <div style={{ marginTop: '0.9rem' }}>
        <Tag color={C.ink} active={filterTpl === 'all'} onClick={() => setFilterTpl('all')}>All</Tag>
        {Object.entries(JOURNAL_TEMPLATES).map(([k, t]) => (
          <Tag key={k} color={t.color} active={filterTpl === k} onClick={() => setFilterTpl(filterTpl === k ? 'all' : k)}>{t.label}</Tag>
        ))}
      </div>
      {allTags.length > 0 && (
        <div style={{ marginTop: 4 }}>
          {allTags.map((tg) => <Tag key={tg} color="#4a5a6e" active={filterTag === tg} onClick={() => setFilterTag(filterTag === tg ? '' : tg)}>#{tg}</Tag>)}
        </div>
      )}
    </div>

    {err && <p style={{ color: '#c0392b' }}>Couldn't load journal: {err}</p>}
    {loading ? <p style={{ color: C.muted }}>Loading…</p> : filtered.length === 0 ? (
      <p style={{ color: C.muted, marginTop: '2rem' }}>{entries.length ? 'No entries match these filters.' : 'No entries yet — pick a template above to write your first one.'}</p>
    ) : (
      <div style={{ marginTop: '1.25rem' }}>
        {filtered.map((e) => {
          const t = JOURNAL_TEMPLATES[e.template] || JOURNAL_TEMPLATES.freeform;
          const preview = Object.values(e.fields || {}).find((v) => v && v.trim()) || '';
          return (
            <div key={e.id} onClick={() => setView({ mode: 'view', id: e.id })}
              style={{ padding: '1rem 0', borderBottom: `1px solid ${C.line}`, cursor: 'pointer' }}
              onMouseEnter={(ev) => (ev.currentTarget.style.background = C.bg)}
              onMouseLeave={(ev) => (ev.currentTarget.style.background = 'transparent')}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'baseline' }}>
                <span style={{ fontWeight: 600, fontSize: '1.02rem' }}>{entryTitle(e)}</span>
                <Tag color={t.color}>{t.label}</Tag>
              </div>
              {preview && <p style={{ margin: '0.3rem 0 0', color: C.muted, fontSize: '0.9rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{preview}</p>}
              {(e.tags || []).length > 0 && <div style={{ marginTop: 6 }}>{e.tags.map((tg) => <Tag key={tg} color="#4a5a6e">#{tg}</Tag>)}</div>}
            </div>
          );
        })}
      </div>
    )}
  </>);
}
