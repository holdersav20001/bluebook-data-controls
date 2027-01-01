const collator = new Intl.Collator(undefined, {numeric: true, sensitivity: 'base'});
const overscan = 8;
const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const button = (label, action, extra = '') => `<button type="button" class="bb-grid__button" data-action="${action}" ${extra}>${escape(label)}</button>`;
const option = (value, label, active) => `<option value="${escape(value)}"${value === active ? ' selected' : ''}>${escape(label)}</option>`;
const splitHash = () => location.hash.split(/\?(.*)/s);
const safelyRead = key => {
  try { return JSON.parse(localStorage.getItem(key)) ?? {}; } catch { return {}; }
};

export function grid(container, {route, rows, columns, filters = [], bulk = [], selectedId, onSelect, rowAction} = {}) {
  const storageKey = `bluebook-grid:${route}`;
  const queryKeys = ['q', 'sort', 'group', 'density', 'cols', ...filters];
  const [initialPath, hashQuery] = splitHash();
  const query = new URLSearchParams(hashQuery);
  const known = new Map(columns.map(column => [column.key, column]));
  const primary = columns[0]?.key;
  const choices=(row,key)=>Array.isArray(row[key])?row[key]:[String(value(row,known.get(key))??'')];
  const filterChoices = new Map(filters.filter(key => known.has(key)).map(key => [key, [...new Set(rows.flatMap(row => choices(row,key)))].filter(Boolean).sort(collator.compare)]));
  const rowSearch = new Map(rows.map(row => [row.id, columns.map(column => value(row, column)).filter(item => item != null).join(' ').toLocaleLowerCase()]));
  const state = {
    q: '', sort: [], group: '', density: 'standard', order: columns.map(column => column.key),
    hidden: new Set(), widths: {}, filters: {}, views: safelyRead(storageKey), panel: '',
    checked: new Set(), collapsed: new Set(), selectedId,
  };
  let activeView = '';
  let matches = [];
  let entries = [];
  let visible = [];
  let height = 40;
  let frame = 0;
  let lastRange = '';
  let focusCell = {index: 0, col: primary};
  const root = document.createElement('section');
  root.className = 'bb-grid';
  root.setAttribute('aria-label', 'Data table');
  root.innerHTML = `
    <div class="bb-grid__toolbar" role="toolbar" aria-label="Table controls"></div>
    <div class="bb-grid__panel" id="bb-grid-panel" hidden></div>
    <div class="bb-grid__scroll" role="grid" aria-label="Records" aria-multiselectable="true" tabindex="0">
      <div class="bb-grid__surface" role="presentation">
        <div class="bb-grid__head" role="row" aria-rowindex="1"></div>
        <div class="bb-grid__body" role="rowgroup"></div>
      </div>
    </div>
    <div class="bb-grid__footer"></div>`;
  container.replaceChildren(root);
  const toolbar = root.querySelector('.bb-grid__toolbar');
  const panel = root.querySelector('.bb-grid__panel');
  const scroller = root.querySelector('.bb-grid__scroll');
  const head = root.querySelector('.bb-grid__head');
  const body = root.querySelector('.bb-grid__body');
  const footer = root.querySelector('.bb-grid__footer');
  const canCheck = Boolean(bulk.length);
  scroller.setAttribute('aria-multiselectable', String(canCheck));
  const resizeObserver = new ResizeObserver(schedulePaint);
  resizeObserver.observe(scroller);

  function value(row, column) {
    return column.value ? column.value(row) : row[column.key];
  }

  function snapshot() {
    return {q: state.q, sort: state.sort, group: state.group, density: state.density, order: state.order, hidden: [...state.hidden], widths: state.widths, filters: state.filters};
  }

  function applySnapshot(config) {
    state.q = typeof config.q === 'string' ? config.q : '';
    state.sort = (config.sort ?? []).filter(([key, dir]) => known.has(key) && ['asc','desc'].includes(dir));
    state.group = known.has(config.group) ? config.group : '';
    state.density = ['compact','comfortable'].includes(config.density) ? config.density : 'standard';
    state.order = [...new Set([primary, ...(config.order ?? []), ...known.keys()].filter(key => known.has(key)))];
    state.hidden = new Set((config.hidden ?? []).filter(key => known.has(key) && key !== primary));
    state.widths = Object.fromEntries(Object.entries(config.widths ?? {}).filter(([key, size]) => known.has(key) && Number.isFinite(size) && size >= 72 && size <= 720));
    state.filters = Object.fromEntries(Object.entries(config.filters ?? {}).filter(([key, item]) => filterChoices.has(key) && item !== ''));
    state.collapsed.clear();
  }

  function readQuery(params) {
    let settings = {};
    try { settings = JSON.parse(params.get('cols')) ?? {}; } catch {}
    applySnapshot({
      ...settings, q: params.get('q') ?? '',
      sort: (params.get('sort') ?? '').split(',').map(item => item.split(':')),
      group: params.get('group'), density: params.get('density'),
      filters: Object.fromEntries(filters.filter(key => params.has(key)).map(key => [key, params.get(key)])),
    });
  }

  function updateQuery() {
    const [path, currentQuery] = splitHash();
    if (!path || (initialPath && path.split('/')[1] !== initialPath.split('/')[1])) return;
    const params = new URLSearchParams(currentQuery);
    queryKeys.forEach(key => params.delete(key));
    if (state.q) params.set('q', state.q);
    if (state.sort.length) params.set('sort', state.sort.map(entry => entry.join(':')).join(','));
    if (state.group) params.set('group', state.group);
    if (state.density !== 'standard') params.set('density', state.density);
    for (const [key, item] of Object.entries(state.filters)) params.set(key, item);
    if (state.hidden.size || Object.keys(state.widths).length || state.order.some((key, i) => key !== columns[i]?.key)) {
      params.set('cols', JSON.stringify({order: state.order, hidden: [...state.hidden], widths: state.widths}));
    }
    const tail = params.toString();
    sessionStorage.setItem('query-'+route,tail);
    history.replaceState(history.state, '', `${path}${tail ? '?' + tail : ''}`);
  }

  function renderToolbar() {
    const filterCount = Object.keys(state.filters).length;
    toolbar.innerHTML = `
      <input type="search" class="bb-grid__input" aria-label="Search records" placeholder="Search records…" data-field="q" value="${escape(state.q)}">
      ${filterChoices.size ? button(filterCount ? `Filters (${filterCount})` : 'Filters', 'filters', `aria-expanded="${state.panel === 'filters'}" aria-controls="bb-grid-panel"`) : ''}
      ${button('Columns', 'columns', `aria-expanded="${state.panel === 'columns'}" aria-controls="bb-grid-panel"`)}
      ${button('Display', 'display', `aria-expanded="${state.panel === 'display'}" aria-controls="bb-grid-panel"`)}
      <span class="bb-grid__toolbar-spacer"></span>
      <select class="bb-grid__select" aria-label="Saved views" data-field="view">
        ${option('', 'Views', activeView)}
        ${Object.keys(state.views).sort(collator.compare).map(name => option(name, name, activeView)).join('')}
      </select>
      ${button('Save view', 'save-view', `aria-expanded="${state.panel === 'save-view'}" aria-controls="bb-grid-panel"`)}
      ${button('Export CSV', 'export')}`;
  }

  function renderPanel() {
    panel.hidden = !state.panel;
    let content = '';
    if (state.panel === 'filters') {
      content = [...filterChoices].map(([key, choices]) => {
        const current = state.filters[key] ?? '';
        const items = current && !choices.includes(current) ? [current, ...choices] : choices;
        return `<label class="bb-grid__field">${escape(known.get(key).label)}
          <select class="bb-grid__select" data-field="filter" data-key="${escape(key)}">
            ${option('', 'All', current)}${items.map(item => option(item, item, current)).join('')}
          </select></label>`;
      }).join('') + button('Clear filters', 'clear-filters');
    } else if (state.panel === 'columns') {
      content = `<div class="bb-grid__columns">${state.order.map((key, index) => `
        <div class="bb-grid__column-choice">
          <label><input type="checkbox" data-field="column" data-key="${escape(key)}" ${state.hidden.has(key) ? '' : 'checked'} ${index === 0 ? 'disabled' : ''}> ${escape(known.get(key).label)}</label>
          <button type="button" class="bb-grid__command" title="Move left" aria-label="Move ${escape(known.get(key).label)} left" data-action="left" data-key="${escape(key)}" ${index < 2 ? 'disabled' : ''}>←</button>
          <button type="button" class="bb-grid__command" title="Move right" aria-label="Move ${escape(known.get(key).label)} right" data-action="right" data-key="${escape(key)}" ${index === 0 || index === state.order.length - 1 ? 'disabled' : ''}>→</button>
        </div>`).join('')}</div>${button('Reset columns', 'reset-columns')}`;
    } else if (state.panel === 'display') {
      content = `
        <label class="bb-grid__field">Row density <select class="bb-grid__select" data-field="density">${['Compact','Standard','Comfortable'].map(item => option(item.toLowerCase(), item, state.density)).join('')}</select></label>
        <label class="bb-grid__field">Group by <select class="bb-grid__select" data-field="group">${option('', 'None', state.group)}${columns.map(column => option(column.key, column.label, state.group)).join('')}</select></label>`;
    } else if (state.panel === 'save-view') {
      content = `<form class="bb-grid__field" data-form="view"><label for="bb-grid-view-name">View name</label>
        <div><input class="bb-grid__input" id="bb-grid-view-name" name="name" required maxlength="80" value="${escape(activeView)}">
        <button class="bb-grid__button">Save</button> ${activeView ? button('Delete view', 'delete-view') : ''}</div></form>`;
    }
    panel.innerHTML = content;
  }

  function derive() {
    const terms = state.q.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    const predicates = Object.entries(state.filters);
    matches = rows.filter(row => terms.every(term => rowSearch.get(row.id).includes(term)) &&
      predicates.every(([key, item]) => choices(row,key).includes(item)));
    if (state.sort.length) {
      matches.sort((first, second) => {
        for (const [key, dir] of state.sort) {
          const column = known.get(key);
          const a = value(first, column);
          const b = value(second, column);
          const result = typeof a === 'number' && typeof b === 'number' ? a - b : collator.compare(a ?? '', b ?? '');
          if (result) return dir === 'asc' ? result : -result;
        }
        return 0;
      });
    }
    entries = matches.map(row => ({row}));
    if (state.group) {
      const groups = new Map();
      for (const row of matches) {
        const label = String(value(row, known.get(state.group)) ?? '');
        if (!groups.has(label)) groups.set(label, []);
        groups.get(label).push(row);
      }
      entries = [...groups].flatMap(([label, groupRows]) => [
        {group: label, count: groupRows.length},
        ...(state.collapsed.has(label) ? [] : groupRows.map(row => ({row}))),
      ]);
    }
    if (!entries[focusCell.index]) focusCell.index = 0;
  }

  function setLayout() {
    visible = state.order.filter(key => !state.hidden.has(key)).map(key => known.get(key));
    const widths = [...(canCheck ? [42] : []), ...visible.map((column,i) => Math.max(rowAction && i===0 ? 210 : 0, state.widths[column.key] ?? column.width ?? 155))];
    height = {compact: 31, standard: 40, comfortable: 51}[state.density];
    const tracks = widths.map((width, index) => {
      const fixed = index < Number(canCheck) || index === Number(canCheck) && visible.length > 1;
      return fixed ? `${width}px` : `minmax(${width}px, 1fr)`;
    });
    root.style.setProperty('--grid-columns', tracks.join(' '));
    root.style.setProperty('--grid-width', `${widths.reduce((sum, width) => sum + width, 0)}px`);
    root.style.setProperty('--grid-row', `${height}px`);
    body.style.height = `${entries.length ? entries.length * height : 78}px`;
    scroller.setAttribute('aria-rowcount', String(entries.length + 1));
    scroller.setAttribute('aria-colcount', String(visible.length + Number(canCheck)));
  }

  function renderHead() {
    const selectHead = canCheck ? `<div class="bb-grid__col bb-grid__col--select" role="columnheader" aria-colindex="1"><input type="checkbox" data-field="check-all" aria-label="Select all filtered records"></div>` : '';
    head.innerHTML = selectHead + visible.map((column, index) => {
      const sortIndex = state.sort.findIndex(([key]) => key === column.key);
      const order = state.sort[sortIndex]?.[1];
      const frozen = index === 0 ? ` bb-grid__col--freeze${canCheck ? '' : ' bb-grid__col--no-select'}` : '';
      return `<div role="columnheader" aria-colindex="${index + 1 + Number(canCheck)}" ${sortIndex === 0 ? `aria-sort="${order === 'asc' ? 'ascending' : 'descending'}"` : ''} class="bb-grid__col${frozen}">
        <button type="button" class="bb-grid__head-button" data-action="sort" data-key="${escape(column.key)}" title="Sort by ${escape(column.label)}. Hold Shift to sort by multiple columns."><span class="bb-grid__ellipsis">${escape(column.label)}</span>${order ? `<span class="bb-grid__sort">${order === 'asc' ? '↑' : '↓'}${state.sort.length > 1 ? sortIndex + 1 : ''}</span>` : ''}</button>
        <button type="button" class="bb-grid__resize" data-resize="${escape(column.key)}" aria-label="Resize ${escape(column.label)} with left or right arrow keys"></button>
      </div>`;
    }).join('');
    updateCheckAll();
  }

  function updateCheckAll() {
    const input = head.querySelector('[data-field="check-all"]');
    if (!input) return;
    const count = matches.filter(row => state.checked.has(row.id)).length;
    input.checked = matches.length > 0 && count === matches.length;
    input.indeterminate = count > 0 && !input.checked;
    input.disabled = matches.length === 0;
  }

  function renderFooter() {
    const selected = state.checked.size;
    const stats = matches.length === rows.length ? `${rows.length.toLocaleString()} records` : `${matches.length.toLocaleString()} of ${rows.length.toLocaleString()} records`;
    footer.innerHTML = `<span role="status">${stats}</span>${selected ? `<div class="bb-grid__selection"><strong>${selected.toLocaleString()} selected</strong>${bulk.map(({label}, index) => `<button type="button" data-action="bulk" data-index="${index}">${escape(label)}</button>`).join('')}<button type="button" data-action="clear-selection">Clear selection</button></div>` : ''}`;
  }

  function renderRow(entry, index) {
    const top = index * height;
    if (!entry.row) {
      const collapsed = state.collapsed.has(entry.group);
      return `<div role="row" aria-rowindex="${index + 2}" class="bb-grid__row bb-grid__group" style="top:${top}px"><div role="gridcell" aria-colspan="${visible.length + Number(canCheck)}"><button type="button" data-action="collapse" data-key="${escape(entry.group)}" aria-expanded="${!collapsed}">${collapsed ? '▸' : '▾'} ${escape(entry.group || 'Unspecified')} <span class="muted">(${entry.count})</span></button></div></div>`;
    }
    const {row} = entry;
    const edit = rowAction?.(row);
    const editButton = edit ? `<button type="button" class="bb-grid__edit" data-action="row-action" title="${escape(edit.label+' '+edit.code)}">${escape(edit.label)}</button>` : '';
    const checkbox = canCheck ? `<div role="gridcell" aria-colindex="1" class="bb-grid__cell bb-grid__cell--select"><input type="checkbox" data-field="check-row" data-key="${escape(row.id)}" aria-label="Select ${escape(row.id)}" ${state.checked.has(row.id) ? 'checked' : ''}></div>` : '';
    const selected = state.checked.has(row.id) || row.id === state.selectedId;
    return `<div role="row" aria-rowindex="${index + 2}" aria-selected="${selected}" class="bb-grid__row${index % 2 ? ' bb-grid__row--stripe' : ''}" data-row="${index}" style="top:${top}px">${checkbox}${visible.map((column, colIndex) => {
      const raw = value(row, column);
      const frozen = colIndex === 0 ? ` bb-grid__primary bb-grid__cell--freeze${canCheck ? '' : ' bb-grid__cell--no-select'}` : '';
      const numeric = typeof raw === 'number' && colIndex !== 0;
      const isActive = index === focusCell.index && column.key === focusCell.col;
      const rendered = column.render ? column.render(row) : escape(raw === '' || raw == null ? '—' : raw);
      return `<div role="gridcell" aria-colindex="${colIndex + 1 + Number(canCheck)}" data-col="${escape(column.key)}" tabindex="${isActive ? '0' : '-1'}" class="bb-grid__cell${frozen}${numeric ? ' bb-grid__number' : ''}"><span class="bb-grid__ellipsis" title="${escape(raw)}">${rendered}</span>${colIndex===0 ? editButton : ''}</div>`;
    }).join('')}</div>`;
  }

  function paint(force = false) {
    frame = 0;
    if (!entries.length) {
      body.innerHTML = '<div class="bb-grid__empty">No records match this view.</div>';
      lastRange = '';
      return;
    }
    const start = Math.max(0, Math.floor(scroller.scrollTop / height) - overscan);
    const end = Math.min(entries.length, start + Math.ceil(scroller.clientHeight / height) + overscan * 2);
    const range = `${start}:${end}`;
    if (!force && lastRange === range) return;
    const focused = body.contains(document.activeElement) ? document.activeElement : null;
    const focusRow = focused?.closest('[data-row]')?.dataset.row;
    const focusColumn = focused?.dataset.col;
    body.innerHTML = entries.slice(start, end).map((entry, index) => renderRow(entry, start + index)).join('');
    lastRange = range;
    if (focusRow && focusColumn) body.querySelector(`[data-row="${CSS.escape(focusRow)}"] [data-col="${CSS.escape(focusColumn)}"]`)?.focus({preventScroll: true});
  }

  function schedulePaint() {
    if (!frame) frame = requestAnimationFrame(() => paint());
  }

  function refresh({resetScroll = true, sync = true, chrome = true, header = true} = {}) {
    if (resetScroll) {
      scroller.scrollTop = 0;
      focusCell = {index: 0, col: primary};
    }
    derive();
    setLayout();
    if (chrome) {
      renderToolbar();
      renderPanel();
    }
    if (header) renderHead();
    else updateCheckAll();
    renderFooter();
    paint(true);
    if (sync) updateQuery();
    container.dispatchEvent(new CustomEvent('grid-filters',{detail:state.filters}))
  }

  function restoreControl(selector) {
    root.querySelector(selector)?.focus();
  }

  function changeSort(key, multiple) {
    const previous = state.sort.find(([column]) => column === key)?.[1];
    const next = previous === 'asc' ? 'desc' : previous === 'desc' ? '' : 'asc';
    const result = multiple ? [...state.sort] : [];
    const index = result.findIndex(([column]) => column === key);
    if (index !== -1) {
      if (next) result[index] = [key, next];
      else result.splice(index, 1);
    } else if (next) {
      result.push([key, next]);
    }
    state.sort = result;
    activeView = '';
    refresh();
    restoreControl(`[data-action="sort"][data-key="${CSS.escape(key)}"]`);
  }

  function exportCsv() {
    const csvCell = input => {
      const string = String(input ?? '');
      const text = typeof input !== 'number' && /^[\s]*[=+@-]/.test(string) ? "'" + string : string;
      return '"' + text.replaceAll('"', '""') + '"';
    };
    const lines = [visible.map(column => csvCell(column.label)).join(','), ...matches.map(row => visible.map(column => csvCell(value(row, column))).join(','))];
    const url = URL.createObjectURL(new Blob(['\uFEFF', lines.join('\r\n')], {type: 'text/csv;charset=utf-8'}));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${String(route).replace(/[^a-z0-9_-]+/gi, '-').replace(/^-|-$/g, '') || 'records'}.csv`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function storeViews() {
    try { localStorage.setItem(storageKey, JSON.stringify(state.views)); } catch {}
  }

  function filter(changes) {
    state.q = '';
    state.filters = {};
    const fields = typeof changes?.key === 'string' && Object.hasOwn(changes, 'value')
      ? {[changes.key]: changes.value}
      : changes ?? {};
    for (const [key, item] of Object.entries(fields)) {
      if (key === 'q') state.q = String(item ?? '');
      else if (filterChoices.has(key)) {
        if (item == null || item === '') delete state.filters[key];
        else state.filters[key] = String(item);
      }
    }
    activeView = '';
    refresh();
  }

  function select(id) {
    state.selectedId = id;
    paint(true);
  }

  function selectEntry(index) {
    const row = entries[index]?.row;
    if (!row) return;
    state.selectedId = row.id;
    paint(true);
    onSelect?.(row);
  }

  function resizeColumn(key, width) {
    state.widths[key] = Math.round(Math.min(720, Math.max(72, width)));
    setLayout();
  }

  function activateCell(index, key) {
    focusCell = {index, col: key};
    const top = index * height;
    const viewport = scroller.clientHeight - head.offsetHeight;
    if (top < scroller.scrollTop) scroller.scrollTop = top;
    if (top + height > scroller.scrollTop + viewport) scroller.scrollTop = top + height - viewport;
    paint(true);
    const cell = body.querySelector(`[data-row="${index}"] [data-col="${CSS.escape(key)}"]`);
    if (!cell) return;
    const cellRect = cell.getBoundingClientRect();
    const viewRect = scroller.getBoundingClientRect();
    const frozen = head.querySelector('.bb-grid__col--freeze');
    const left = key === primary ? viewRect.left : (frozen?.getBoundingClientRect().right ?? viewRect.left);
    if (cellRect.left < left) scroller.scrollLeft -= left - cellRect.left;
    else if (cellRect.right > viewRect.right) scroller.scrollLeft += cellRect.right - viewRect.right;
    cell.focus({preventScroll: true});
  }

  root.addEventListener('click', async event => {
    const control = event.target.closest('[data-action]');
    if (!control) {
      const cell = event.target.closest('[data-col]');
      if (cell && !event.target.closest('a,input,button,select')) {
        const index = Number(cell.closest('[data-row]').dataset.row);
        focusCell = {index, col: cell.dataset.col};
        selectEntry(index);
      }
      return;
    }
    const {action, key} = control.dataset;
    if (action === 'row-action') {
      const row = entries[Number(control.closest('[data-row]').dataset.row)]?.row;
      if (row) rowAction?.(row)?.run();
      return;
    }
    if (['filters','columns','display','save-view'].includes(action)) {
      state.panel = state.panel === action ? '' : action;
      renderToolbar();
      renderPanel();
      if (state.panel === 'save-view') restoreControl('#bb-grid-view-name');
      else restoreControl(`[data-action="${action}"]`);
      return;
    }
    if (action === 'sort') return changeSort(key, event.shiftKey);
    if (action === 'export') return exportCsv();
    if (action === 'bulk') {
      const selected = rows.filter(row => state.checked.has(row.id));
      try {
        await bulk[Number(control.dataset.index)].run(selected);
      } catch (error) {
        if (root.isConnected) footer.querySelector('[role="status"]').textContent = error?.message || 'Bulk action could not be completed.';
      }
      return;
    }
    if (action === 'clear-selection') {
      state.checked.clear();
      updateCheckAll();
      renderFooter();
      paint(true);
      scroller.focus();
      return;
    }
    if (action === 'collapse') {
      if (state.collapsed.has(key)) state.collapsed.delete(key);
      else state.collapsed.add(key);
      refresh({resetScroll: false, sync: false, chrome: false, header: false});
      restoreControl(`[data-action="collapse"][data-key="${CSS.escape(key)}"]`);
      return;
    }
    if (action === 'delete-view') {
      delete state.views[activeView];
      storeViews();
      activeView = '';
      state.panel = '';
      renderToolbar();
      renderPanel();
      restoreControl('[data-field="view"]');
      return;
    }
    if (action === 'clear-filters') {
      state.filters = {};
    } else if (action === 'reset-columns') {
      state.order = columns.map(column => column.key);
      state.hidden.clear();
      state.widths = {};
    } else if (action === 'left' || action === 'right') {
      const index = state.order.indexOf(key);
      const other = index + (action === 'left' ? -1 : 1);
      [state.order[index], state.order[other]] = [state.order[other], state.order[index]];
    }
    activeView = '';
    refresh();
    restoreControl(`[data-action="${action}"]${key ? `[data-key="${CSS.escape(key)}"]` : ''}`);
  });

  root.addEventListener('input', event => {
    if (event.target.dataset.field !== 'q') return;
    state.q = event.target.value;
    activeView = '';
    toolbar.querySelector('[data-field="view"]').value = '';
    refresh({chrome: false, header: false});
  });

  root.addEventListener('change', event => {
    const control = event.target;
    const {field, key} = control.dataset;
    if (field === 'check-all' || field === 'check-row') {
      const checked = control.checked;
      const ids = field === 'check-all' ? matches.map(row => row.id) : [key];
      ids.forEach(id => checked ? state.checked.add(id) : state.checked.delete(id));
      renderFooter();
      updateCheckAll();
      paint(true);
      if (field === 'check-row') restoreControl(`[data-field="check-row"][data-key="${CSS.escape(key)}"]`);
      return;
    }
    if (field === 'view') {
      if (control.value && Object.hasOwn(state.views, control.value)) {
        activeView = control.value;
        applySnapshot(state.views[activeView]);
        refresh();
        restoreControl('[data-field="view"]');
      } else {
        activeView = '';
        applySnapshot({});
        refresh();
        restoreControl('[data-field="view"]');
      }
      return;
    }
    if (field === 'column') {
      if (control.checked) state.hidden.delete(key);
      else state.hidden.add(key);
    } else if (field === 'filter') {
      if (control.value) state.filters[key] = control.value;
      else delete state.filters[key];
    } else if (field === 'group' || field === 'density') {
      state[field] = control.value;
      state.collapsed.clear();
    } else return;
    activeView = '';
    refresh();
    restoreControl(`[data-field="${field}"]${key ? `[data-key="${CSS.escape(key)}"]` : ''}`);
  });

  root.addEventListener('submit', event => {
    if (event.target.dataset.form !== 'view') return;
    event.preventDefault();
    const name = new FormData(event.target).get('name').trim();
    if (!name) {
      const input = event.target.elements.name;
      input.setCustomValidity('Enter a view name.');
      input.reportValidity();
      input.addEventListener('input', () => input.setCustomValidity(''), {once: true});
      return;
    }
    state.views = {...state.views, [name]: structuredClone(snapshot())};
    activeView = name;
    storeViews();
    state.panel = '';
    renderToolbar();
    renderPanel();
    restoreControl('[data-field="view"]');
  });

  root.addEventListener('pointerdown', event => {
    const control = event.target.closest('[data-resize]');
    if (!control || event.button !== 0) return;
    const key = control.dataset.resize;
    const x = event.clientX;
    const start = control.parentElement.offsetWidth;
    control.setPointerCapture(event.pointerId);
    const move = moveEvent => resizeColumn(key, start + moveEvent.clientX - x);
    control.addEventListener('pointermove', move);
    control.addEventListener('lostpointercapture', () => {
      control.removeEventListener('pointermove', move);
      if (state.widths[key] !== undefined) {
        activeView = '';
        toolbar.querySelector('[data-field="view"]').value = '';
        updateQuery();
      }
    }, {once: true});
  });

  root.addEventListener('keydown', event => {
    if (event.target.dataset.action === 'row-action') return;
    if (event.key === 'Escape' && state.panel) {
      const previous = state.panel;
      state.panel = '';
      renderToolbar();
      renderPanel();
      restoreControl(`[data-action="${previous}"]`);
      return;
    }
    const resizeKey = event.target.dataset.resize;
    if (resizeKey && ['ArrowLeft','ArrowRight'].includes(event.key)) {
      event.preventDefault();
      resizeColumn(resizeKey, event.target.parentElement.offsetWidth + (event.key === 'ArrowRight' ? 12 : -12));
      activeView = '';
      toolbar.querySelector('[data-field="view"]').value = '';
      updateQuery();
      return;
    }
    const cell = event.target.closest('[data-col]');
    if (!cell && event.target !== scroller) return;
    const rowIndex = Number(cell?.closest('[data-row]')?.dataset.row ?? focusCell.index);
    const colIndex = Math.max(0, visible.findIndex(column => column.key === (cell?.dataset.col ?? focusCell.col)));
    if (event.key === 'Enter' && cell) {
      event.preventDefault();
      return selectEntry(rowIndex);
    }
    if (event.key === ' ' && cell && canCheck) {
      event.preventDefault();
      const id = entries[rowIndex]?.row?.id;
      if (state.checked.has(id)) state.checked.delete(id);
      else state.checked.add(id);
      updateCheckAll();
      renderFooter();
      paint(true);
      return;
    }
    const shift = {ArrowDown: 1, ArrowUp: -1, PageDown: Math.max(1, Math.floor(scroller.clientHeight / height) - 1), PageUp: -Math.max(1, Math.floor(scroller.clientHeight / height) - 1)};
    if (!event.target.closest('[data-col]') && event.key === 'Enter' && entries.length) {
      event.preventDefault();
      const index = entries.findIndex(entry => entry.row);
      if (index >= 0) activateCell(index, primary);
      return;
    }
    if (!entries.length || !['ArrowDown','ArrowUp','ArrowLeft','ArrowRight','PageDown','PageUp','Home','End'].includes(event.key)) return;
    event.preventDefault();
    const rowDirection = Math.sign(shift[event.key] ?? (event.key === 'End' ? -1 : 1));
    const edge = event.ctrlKey && ['Home','End'].includes(event.key);
    let nextRow = edge ? (event.key === 'End' ? entries.length - 1 : 0) : Math.min(entries.length - 1, Math.max(0, rowIndex + (shift[event.key] ?? 0)));
    while (entries[nextRow] && !entries[nextRow].row) nextRow += rowDirection;
    if (!entries[nextRow]?.row) return;
    const nextCol = {ArrowLeft: colIndex - 1, ArrowRight: colIndex + 1, Home: 0, End: visible.length - 1}[event.key] ?? colIndex;
    activateCell(nextRow, visible[Math.max(0, Math.min(nextCol, visible.length - 1))].key);
  });

  scroller.addEventListener('scroll', schedulePaint, {passive: true});
  readQuery(query);
  refresh({sync: false});
  return {
    destroy() {
      resizeObserver.disconnect();
      if (frame) cancelAnimationFrame(frame);
      root.remove();
    },
    filter,
    select,
  };
}
