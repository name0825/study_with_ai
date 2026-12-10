var Quiz = (function () {
  function normalizeEssay(s) {
    return String(s).normalize('NFC').toLowerCase().replace(/[\s,·・()\[\]{}_'"`!?;:~]/g, '');
  }

  function isCorrect(q, choice) {
    if (q.type === 'essay') {
      var n = normalizeEssay(choice);
      var raw = String(choice).trim();
      var answers = Array.isArray(q.answer) ? q.answer : [q.answer];
      return answers.some(function (a) {
        var na = normalizeEssay(a);
        if (na === '') return raw !== '' && String(a).trim() === raw;
        return na === n;
      });
    }
    return choice === q.answer;
  }

  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i];
      a[i] = a[j];
      a[j] = t;
    }
    return a;
  }

  function findRecord(rec, questionId) {
    for (var i = 0; i < rec.list.length; i++) if (rec.list[i].questionId === questionId) return i;
    return -1;
  }

  function createSession(set, opts) {
    var mode = opts.mode === 'wrong' ? 'wrong' : 'all';
    var queue;
    if (mode === 'wrong') {
      var rec = Store.getWrong()[set.id];
      var ids = {};
      if (rec) rec.list.forEach(function (r) { ids[r.questionId] = true; });
      queue = set.questions.filter(function (q) { return ids[q.id] === true; });
    } else {
      queue = set.questions.slice();
    }
    var session = {
      setId: set.id,
      setTitle: set.title,
      mode: mode,
      shuffle: !!opts.shuffle && !opts.resume,
      queue: queue,
      index: 0,
      results: []
    };
    session.tracked = mode === 'all' && !session.shuffle;
    if (session.shuffle) {
      shuffle(queue);
    } else if (mode === 'all' && opts.resume) {
      var p = Store.getSetProgress(set.id);
      if (p.lastIndex > 0 && p.lastIndex < queue.length) {
        session.index = p.lastIndex;
        for (var i = 0; i < p.lastIndex; i++) {
          var a = p.answered[queue[i].id];
          if (a) session.results.push({ questionId: queue[i].id, correct: !!a.correct, choice: a.choice, prev: null, overridden: false });
        }
      }
    }
    if (session.tracked && session.index === 0) Store.resetProgress(set.id);
    return session;
  }

  function answer(session, choice) {
    var q = session.queue[session.index];
    var correct = isCorrect(q, choice);
    var prev = null;
    if (!correct) {
      var wrong = Store.getWrong();
      var rec = wrong[session.setId];
      if (!rec) {
        rec = { setTitle: session.setTitle, list: [] };
        wrong[session.setId] = rec;
      }
      rec.setTitle = session.setTitle;
      var idx = findRecord(rec, q.id);
      var now = Store.nowLocal();
      if (idx >= 0) {
        prev = JSON.parse(JSON.stringify(rec.list[idx]));
        rec.list[idx].wrongCount = (rec.list[idx].wrongCount || 0) + 1;
        rec.list[idx].lastChoice = choice;
        rec.list[idx].lastAttempt = now;
      } else {
        rec.list.push({ questionId: q.id, wrongCount: 1, lastChoice: choice, lastAttempt: now });
      }
      Store.saveWrong(wrong);
    }
    if (session.tracked) {
      var p = Store.getSetProgress(session.setId);
      p.answered[q.id] = { correct: correct, choice: choice };
      p.lastIndex = session.index + 1;
      Store.setSetProgress(session.setId, p);
    }
    var result = { questionId: q.id, correct: correct, choice: choice, prev: prev, overridden: false };
    session.results.push(result);
    return result;
  }

  function override(session) {
    var r = session.results[session.results.length - 1];
    if (!r || r.correct) return;
    r.correct = true;
    r.overridden = true;
    var wrong = Store.getWrong();
    var rec = wrong[session.setId];
    if (rec) {
      var idx = findRecord(rec, r.questionId);
      if (idx >= 0) {
        if (r.prev === null) rec.list.splice(idx, 1);
        else rec.list[idx] = r.prev;
      }
      if (!rec.list.length) delete wrong[session.setId];
      Store.saveWrong(wrong);
    }
    if (session.tracked) {
      var p = Store.getSetProgress(session.setId);
      p.answered[r.questionId] = { correct: true, choice: r.choice };
      Store.setSetProgress(session.setId, p);
    }
  }

  function removeCorrectRecords(session) {
    var n = 0;
    session.results.forEach(function (r) {
      if (r.correct && Store.removeWrongRecord(session.setId, r.questionId)) n++;
    });
    return n;
  }

  return {
    normalizeEssay: normalizeEssay,
    isCorrect: isCorrect,
    createSession: createSession,
    answer: answer,
    override: override,
    removeCorrectRecords: removeCorrectRecords
  };
})();
