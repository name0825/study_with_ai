var Store = (function () {
  var KEYS = { sets: 'studytool.sets', wrong: 'studytool.wrong', progress: 'studytool.progress' };
  var mem = {};
  var api = { writeFailed: false };

  function isObj(v) {
    return v !== null && typeof v === 'object' && !Array.isArray(v);
  }

  function read(key, fallback, check) {
    var raw = null;
    if (Object.prototype.hasOwnProperty.call(mem, key)) {
      raw = mem[key];
    } else {
      try { raw = localStorage.getItem(key); } catch (e) { raw = null; }
    }
    if (raw === null || raw === undefined) return fallback();
    try {
      var v = JSON.parse(raw);
      return check(v) ? v : fallback();
    } catch (e) {
      return fallback();
    }
  }

  function write(key, value) {
    var raw = JSON.stringify(value);
    try {
      localStorage.setItem(key, raw);
      delete mem[key];
      return true;
    } catch (e) {
      mem[key] = raw;
      api.writeFailed = true;
      return false;
    }
  }

  function pad(n) {
    return n < 10 ? '0' + n : String(n);
  }

  api.nowLocal = function () {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' +
      pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
  };

  api.getSets = function () {
    return read(KEYS.sets, function () { return []; }, Array.isArray).filter(function (s) {
      return isObj(s) && typeof s.id === 'string' && Array.isArray(s.questions);
    });
  };
  api.saveSets = function (sets) { return write(KEYS.sets, sets); };
  api.getSet = function (id) {
    var sets = api.getSets();
    for (var i = 0; i < sets.length; i++) if (sets[i].id === id) return sets[i];
    return null;
  };
  api.newSetId = function () {
    var sets = api.getSets();
    var id = 'set_' + Date.now();
    var taken = function (x) { return sets.some(function (s) { return s.id === x; }); };
    while (taken(id)) id = 'set_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
    return id;
  };
  api.addSet = function (set) {
    var sets = api.getSets();
    sets.push(set);
    return api.saveSets(sets);
  };
  api.deleteSet = function (id) {
    api.saveSets(api.getSets().filter(function (s) { return s.id !== id; }));
    var wrong = api.getWrong();
    delete wrong[id];
    api.saveWrong(wrong);
    var progress = api.getProgress();
    delete progress[id];
    api.saveProgress(progress);
  };

  api.getWrong = function () {
    var all = read(KEYS.wrong, function () { return {}; }, isObj);
    var out = {};
    Object.keys(all).forEach(function (k) {
      if (isObj(all[k]) && Array.isArray(all[k].list)) out[k] = all[k];
    });
    return out;
  };
  api.saveWrong = function (wrong) { return write(KEYS.wrong, wrong); };
  api.removeWrongRecord = function (setId, questionId) {
    var wrong = api.getWrong();
    var rec = wrong[setId];
    if (!rec) return false;
    var before = rec.list.length;
    rec.list = rec.list.filter(function (r) { return r.questionId !== questionId; });
    if (rec.list.length === before) return false;
    if (!rec.list.length) delete wrong[setId];
    api.saveWrong(wrong);
    return true;
  };
  api.clearWrong = function (setId) {
    var wrong = api.getWrong();
    delete wrong[setId];
    api.saveWrong(wrong);
  };

  api.getProgress = function () {
    return read(KEYS.progress, function () { return {}; }, isObj);
  };
  api.saveProgress = function (progress) { return write(KEYS.progress, progress); };
  api.getSetProgress = function (setId) {
    var p = api.getProgress()[setId];
    if (!isObj(p)) p = {};
    return {
      answered: isObj(p.answered) ? p.answered : {},
      lastIndex: typeof p.lastIndex === 'number' ? p.lastIndex : 0
    };
  };
  api.setSetProgress = function (setId, p) {
    var all = api.getProgress();
    all[setId] = p;
    return api.saveProgress(all);
  };
  api.resetProgress = function (setId) {
    api.setSetProgress(setId, { answered: {}, lastIndex: 0 });
  };

  return api;
})();
