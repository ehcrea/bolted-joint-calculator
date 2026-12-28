/*
 * Form helpers without any page access, so the tests can run them:
 *   history(limit)                    undo and redo of the whole design
 *   changed(keys, state, standard)    does one of these inputs differ from its standard value?
 * In the basic view an input is hidden only while it has its standard value, so nothing hidden can surprise.
 */
(function (root) {
  'use strict';
  function history(limit) {
    let past = [], future = [], now = null, last = null;
    return {
      // entry: { s: design as JSON, … }; source: the field being typed in, so that one number is one step
      record(entry, source) {
        if (now && now.s === entry.s) { now = entry; return false; }
        const typing = !!source && source === last;
        if (now && !typing) { past.push(now); if (past.length > (limit || 100)) past.shift(); }
        now = entry; future = []; last = source || null;
        return !typing;
      },
      pause() { last = null; }, // the field was left: typing in it again is a new step
      before(entry) { if (now && entry.s !== now.s) past.unshift(entry); },
      undo() { if (!past.length) return null; future.push(now); now = past.pop(); last = null; return now; },
      redo() { if (!future.length) return null; past.push(now); now = future.pop(); last = null; return now; },
      get canUndo() { return past.length > 0; },
      get canRedo() { return future.length > 0; },
    };
  }
  // keys: "nu mode"; "friction=custom" asks for one particular value
  const differs = (key, state, standard) => {
    const [k, v] = key.split('=');
    return v === undefined ? JSON.stringify(state[k]) !== JSON.stringify(standard[k]) : state[k] === v;
  };
  const changed = (keys, state, standard) => keys.split(' ').filter(k => differs(k, state, standard));
  const api = { history, changed };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.BJ_FORM = api;
})(typeof window !== 'undefined' ? window : globalThis);
