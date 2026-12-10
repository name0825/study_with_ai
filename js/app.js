(function () {
  var root = document.getElementById('view');
  var tabs = document.getElementById('tabs');
  var toastEl = document.getElementById('toast');
  var toastTimer = null;

  var state = {
    view: 'sets',
    shuffle: false,
    quiz: null,
    promptSetId: null,
    focusAnalysis: false,
    parentId: null,
    jsonText: '',
    warned: false,
    gen: { title: '', count: 10, types: { multiple: true, ox: true, essay: true }, difficulty: '보통' }
  };

  var DIRECT = { value: 1, checked: 1, disabled: 1, readOnly: 1, selected: 1 };

  function el(tag, props, kids) {
    var n = document.createElement(tag);
    if (props) {
      Object.keys(props).forEach(function (k) {
        var v = props[k];
        if (v === null || v === undefined) return;
        if (k === 'class') n.className = v;
        else if (k === 'text') n.textContent = v;
        else if (k.indexOf('on') === 0) n.addEventListener(k.slice(2), v);
        else if (DIRECT[k]) n[k] = v;
        else n.setAttribute(k, v);
      });
    }
    (function add(k) {
      if (k === null || k === undefined || k === false) return;
      if (Array.isArray(k)) k.forEach(add);
      else n.appendChild(typeof k === 'object' ? k : document.createTextNode(String(k)));
    })(kids);
    return n;
  }

  function btn(text, onclick, cls, disabled) {
    return el('button', { type: 'button', class: 'btn' + (cls ? ' ' + cls : ''), text: text, onclick: onclick, disabled: !!disabled });
  }

  function mount(node) {
    while (root.firstChild) root.removeChild(root.firstChild);
    root.appendChild(node);
  }

  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 2600);
  }

  function warnStorage() {
    if (Store.writeFailed && !state.warned) {
      state.warned = true;
      toast('브라우저 저장소에 쓸 수 없어 기록이 새로고침 후 사라질 수 있습니다.');
    }
  }

  function copyText(text, textarea) {
    function fallback() {
      var ta = textarea;
      var temp = false;
      if (!ta) {
        ta = el('textarea', { value: text });
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        temp = true;
      }
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      if (temp) document.body.removeChild(ta);
      return ok;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return fallback(); });
    }
    return Promise.resolve(fallback());
  }

  function copyButton(ta, onCopied) {
    var b = btn('복사', null, 'primary');
    b.addEventListener('click', function () {
      if (!ta.value) { toast('복사할 내용이 없습니다.'); return; }
      copyText(ta.value, ta).then(function (ok) {
        if (ok) {
          b.textContent = '복사됨';
          setTimeout(function () { b.textContent = '복사'; }, 1500);
          if (onCopied) onCopied();
        } else {
          toast('복사하지 못했습니다. 텍스트를 직접 선택해 복사하세요.');
        }
      });
    });
    return b;
  }

  function fmtTime(s) {
    return String(s || '').replace('T', ' ').slice(0, 16);
  }

  function typeCountText(set) {
    var c = { multiple: 0, ox: 0, essay: 0 };
    set.questions.forEach(function (q) { if (c[q.type] !== undefined) c[q.type]++; });
    return Object.keys(c).filter(function (k) { return c[k] > 0; }).map(function (k) {
      return TYPE_LABELS[k] + ' ' + c[k];
    }).join(' · ');
  }

  function go(view) {
    state.view = view;
    if (view !== 'quiz') state.quiz = null;
    render();
  }

  function render() {
    Array.prototype.forEach.call(tabs.querySelectorAll('.tab'), function (t) {
      t.classList.toggle('active', t.getAttribute('data-view') === state.view);
    });
    window.scrollTo(0, 0);
    if (state.view === 'prompts') renderPrompts();
    else if (state.view === 'json') renderJson();
    else if (state.view === 'wrong') renderWrong();
    else if (state.view === 'quiz') renderQuiz();
    else renderSets();
  }

  function validWrongCount(set, rec) {
    if (!rec) return 0;
    var ids = {};
    set.questions.forEach(function (q) { ids[q.id] = true; });
    return rec.list.filter(function (r) { return ids[r.questionId] === true; }).length;
  }

  tabs.addEventListener('click', function (e) {
    var b = e.target.closest('button[data-view]');
    if (b) go(b.getAttribute('data-view'));
  });

  function startQuiz(setId, mode, resume) {
    var set = Store.getSet(setId);
    if (!set) return;
    var session = Quiz.createSession(set, { mode: mode, shuffle: state.shuffle, resume: !!resume });
    if (!session.queue.length) { toast('풀 문제가 없습니다.'); return; }
    state.quiz = { session: session, answered: false, result: null };
    state.view = 'quiz';
    render();
  }

  function gotoAnalysis(setId) {
    state.promptSetId = setId;
    state.focusAnalysis = true;
    go('prompts');
  }

  function emptyState() {
    var steps = [
      '프롬프트 탭에서 문제 생성 프롬프트를 만들어 복사합니다.',
      '강의 자료와 함께 프롬프트를 AI에 붙여넣어 JSON 문제 세트를 받습니다.',
      'JSON 입력 탭에서 검증한 뒤 저장합니다.',
      '문제 세트 탭에서 문제를 풉니다.',
      '틀린 문제는 오답 노트에 쌓입니다.',
      '오답 노트에서 분석 프롬프트를 만들어 AI에게 약점 분석과 보충 문제를 받고, 다시 JSON 입력으로 저장합니다.'
    ];
    return el('div', { class: 'card empty' }, [
      el('h2', { text: '아직 문제 세트가 없습니다' }),
      el('p', { class: 'muted', text: '아래 순서로 AI와 함께 학습해 보세요.' }),
      el('ol', { class: 'steps' }, steps.map(function (t) { return el('li', { text: t }); })),
      el('div', { class: 'row' }, [
        btn('문제 생성 프롬프트 만들기', function () { go('prompts'); }, 'primary'),
        btn('JSON 입력으로 이동', function () { go('json'); })
      ])
    ]);
  }

  function renderSets() {
    var sets = Store.getSets();
    var wrap = el('div');
    if (!sets.length) {
      wrap.appendChild(emptyState());
      mount(wrap);
      return;
    }
    var wrong = Store.getWrong();
    var progress = Store.getProgress();
    wrap.appendChild(el('div', { class: 'toolbar' }, [
      el('h2', { text: '문제 세트' }),
      el('label', { class: 'check' }, [
        el('input', { type: 'checkbox', checked: state.shuffle, onchange: function (e) { state.shuffle = e.target.checked; } }),
        ' 섞기'
      ])
    ]));
    sets.forEach(function (set) {
      var p = progress[set.id] && progress[set.id].answered ? progress[set.id] : { answered: {}, lastIndex: 0 };
      var solved = 0;
      var correct = 0;
      set.questions.forEach(function (q) {
        var a = p.answered[q.id];
        if (a) { solved++; if (a.correct) correct++; }
      });
      var wrongCount = validWrongCount(set, wrong[set.id]);
      var canResume = p.lastIndex > 0 && p.lastIndex < set.questions.length;
      var parent = set.parentSetId ? Store.getSet(set.parentSetId) : null;
      wrap.appendChild(el('div', { class: 'card' }, [
        el('h3', { text: set.title }),
        el('p', { class: 'muted', text: '총 ' + set.questions.length + '문제 (' + typeCountText(set) + ')' }),
        el('p', { class: 'muted', text: '푼 문제 ' + solved + ' · 정답 ' + correct + ' · 오답 기록 ' + wrongCount }),
        el('p', { class: 'muted', text: '생성: ' + fmtTime(set.createdAt) + (parent ? ' · 보충 대상: ' + parent.title : '') }),
        el('div', { class: 'row' }, [
          btn('풀기', function () { startQuiz(set.id, 'all', false); }, 'primary'),
          canResume ? btn('이어서 풀기 (' + (p.lastIndex + 1) + '번)', function () { startQuiz(set.id, 'all', true); }) : null,
          btn('오답만 풀기', function () { startQuiz(set.id, 'wrong'); }, '', wrongCount === 0),
          btn('JSON 내보내기', function () {
            copyText(JSON.stringify({ title: set.title, questions: set.questions }, null, 2)).then(function (ok) {
              toast(ok ? 'JSON을 클립보드에 복사했습니다.' : '복사하지 못했습니다.');
            });
          }),
          btn('삭제', function () {
            if (confirm('"' + set.title + '" 세트와 관련 오답 기록, 진행 상황을 모두 삭제할까요?')) {
              Store.deleteSet(set.id);
              toast('삭제했습니다.');
              renderSets();
            }
          }, 'danger')
        ])
      ]));
    });
    mount(wrap);
  }

  function renderPrompts() {
    var wrap = el('div');
    var g = state.gen;

    var genOut = el('textarea', { class: 'prompt-box', readOnly: true, rows: 14 });
    function refreshGen() {
      var types = Object.keys(g.types).filter(function (k) { return g.types[k]; });
      if (!types.length) { genOut.value = '문제 유형을 하나 이상 선택하세요.'; return; }
      genOut.value = buildGeneratePrompt({ title: g.title, count: g.count, types: types, difficulty: g.difficulty });
    }

    var titleIn = el('input', { type: 'text', value: g.title, placeholder: '비워 두면 AI가 정합니다', oninput: function () { g.title = titleIn.value; refreshGen(); } });
    var countIn = el('input', { type: 'number', min: 1, max: 100, value: g.count, oninput: function () { g.count = countIn.value; refreshGen(); } });
    var diffSel = el('select', { onchange: function () { g.difficulty = diffSel.value; refreshGen(); } },
      ['쉬움', '보통', '어려움'].map(function (d) { return el('option', { value: d, text: d, selected: d === g.difficulty }); }));
    var typeChecks = Object.keys(TYPE_LABELS).map(function (k) {
      return el('label', { class: 'check' }, [
        el('input', { type: 'checkbox', checked: g.types[k], onchange: function (e) { g.types[k] = e.target.checked; refreshGen(); } }),
        ' ' + TYPE_LABELS[k]
      ]);
    });

    wrap.appendChild(el('section', { class: 'card' }, [
      el('h2', { text: '문제 생성 프롬프트' }),
      el('p', { class: 'muted', text: '이 프롬프트를 강의 자료와 함께 AI에 붙여넣으면 이 툴에서 바로 쓸 수 있는 JSON 문제 세트를 만들어 줍니다.' }),
      el('div', { class: 'form-grid' }, [
        el('label', { class: 'field' }, [el('span', { text: '세트 제목 (선택)' }), titleIn]),
        el('label', { class: 'field' }, [el('span', { text: '문제 수' }), countIn]),
        el('label', { class: 'field' }, [el('span', { text: '난이도' }), diffSel]),
        el('div', { class: 'field' }, [el('span', { text: '문제 유형' }), el('div', { class: 'row' }, typeChecks)])
      ]),
      genOut,
      el('div', { class: 'row' }, [copyButton(genOut)])
    ]));
    refreshGen();

    var sets = Store.getSets();
    var wrongAll = Store.getWrong();
    var section = el('section', { class: 'card' }, [
      el('h2', { text: '오답 분석 프롬프트' }),
      el('p', { class: 'muted', text: '틀린 문제를 AI에게 보여 주고 약점 분석과 보충 문제 세트를 받습니다. 강의 자료도 함께 첨부하세요.' })
    ]);
    if (!sets.length) {
      section.appendChild(el('p', { class: 'muted', text: '저장된 문제 세트가 없습니다.' }));
    } else {
      var ids = sets.map(function (s) { return s.id; });
      if (ids.indexOf(state.promptSetId) === -1) {
        var withWrong = sets.filter(function (s) { return wrongAll[s.id] && wrongAll[s.id].list.length; });
        state.promptSetId = (withWrong[0] || sets[0]).id;
      }
      var note = el('p', { class: 'muted' });
      var aOut = el('textarea', { class: 'prompt-box', readOnly: true, rows: 14 });
      var sel = el('select', { onchange: function () { state.promptSetId = sel.value; refreshA(); } },
        sets.map(function (s) {
          var n = wrongAll[s.id] ? wrongAll[s.id].list.length : 0;
          return el('option', { value: s.id, text: s.title + ' (오답 ' + n + ')', selected: s.id === state.promptSetId });
        }));
      var refreshA = function () {
        var set = Store.getSet(state.promptSetId);
        var rec = wrongAll[state.promptSetId];
        if (!set || !rec || !rec.list.length) {
          aOut.value = '';
          note.textContent = '이 세트에는 오답 기록이 없습니다.';
        } else {
          aOut.value = buildAnalysisPrompt(set, rec.list);
          note.textContent = '';
        }
      };
      section.appendChild(el('label', { class: 'field' }, [el('span', { text: '문제 세트' }), sel]));
      section.appendChild(note);
      section.appendChild(aOut);
      section.appendChild(el('div', { class: 'row' }, [
        copyButton(aOut, function () { state.parentId = state.promptSetId; })
      ]));
      refreshA();
    }
    wrap.appendChild(section);
    mount(wrap);
    if (state.focusAnalysis) {
      state.focusAnalysis = false;
      section.scrollIntoView();
    }
  }

  function renderJson() {
    var sets = Store.getSets();
    var validated = null;
    var wrap = el('div');
    var result = el('div');
    var saveBtn = btn('저장', null, 'primary', true);

    var ta = el('textarea', {
      class: 'json-box',
      rows: 16,
      value: state.jsonText,
      placeholder: 'AI가 만든 JSON을 여기에 붙여넣으세요. ```json 코드 블록째로 붙여넣어도 됩니다.',
      oninput: function () {
        state.jsonText = ta.value;
        validated = null;
        saveBtn.disabled = true;
        clearResult();
      }
    });

    function clearResult() {
      while (result.firstChild) result.removeChild(result.firstChild);
    }

    var parentSel = null;
    if (sets.length) {
      parentSel = el('select', null, [el('option', { value: '', text: '없음' })].concat(sets.map(function (s) {
        return el('option', { value: s.id, text: s.title, selected: s.id === state.parentId });
      })));
    }

    function validate() {
      clearResult();
      var res = validateQuestionSet(ta.value);
      if (!res.ok) {
        validated = null;
        saveBtn.disabled = true;
        result.appendChild(el('div', { class: 'card error-box' }, [
          el('h3', { text: '오류 ' + res.errors.length + '건' }),
          el('ul', null, res.errors.map(function (m) { return el('li', { text: m }); }))
        ]));
        return;
      }
      validated = res.set;
      saveBtn.disabled = false;
      result.appendChild(el('div', { class: 'card ok-box' }, [
        el('h3', { text: '검증 통과: ' + validated.title }),
        el('p', { class: 'muted', text: '총 ' + validated.questions.length + '문제 (' + typeCountText(validated) + ')' }),
        el('ol', { class: 'preview' }, validated.questions.map(function (q) {
          var t = q.question.length > 60 ? q.question.slice(0, 60) + '…' : q.question;
          return el('li', { text: '[' + TYPE_LABELS[q.type] + '] ' + t });
        }))
      ]));
    }

    saveBtn.addEventListener('click', function () {
      if (!validated) return;
      var set = {
        id: Store.newSetId(),
        title: validated.title,
        questions: validated.questions,
        createdAt: Store.nowLocal()
      };
      if (parentSel && parentSel.value) set.parentSetId = parentSel.value;
      var persisted = Store.addSet(set);
      state.jsonText = '';
      state.parentId = null;
      toast(persisted ? '문제 세트를 저장했습니다.' : '브라우저 저장소에 쓸 수 없어 이번 세션에서만 유지됩니다.');
      go('sets');
    });

    wrap.appendChild(el('section', { class: 'card' }, [
      el('h2', { text: 'JSON 입력' }),
      el('p', { class: 'muted', text: 'AI가 만든 JSON 문제 세트를 붙여넣고 검증한 뒤 저장하세요.' }),
      ta,
      parentSel ? el('label', { class: 'field' }, [el('span', { text: '보충 대상 원본 세트 (선택)' }), parentSel]) : null,
      el('div', { class: 'row' }, [
        btn('검증', validate),
        saveBtn,
        btn('예시 불러오기', function () {
          ta.value = JSON.stringify(SAMPLE_SET, null, 2);
          state.jsonText = ta.value;
          validated = null;
          saveBtn.disabled = true;
          clearResult();
        })
      ])
    ]));
    wrap.appendChild(result);
    mount(wrap);
  }

  function renderWrong() {
    var wrong = Store.getWrong();
    var sets = Store.getSets();
    var wrap = el('div');
    wrap.appendChild(el('div', { class: 'toolbar' }, [el('h2', { text: '오답 노트' })]));
    var any = false;
    sets.forEach(function (set) {
      var rec = wrong[set.id];
      if (!rec || !rec.list.length) return;
      var byId = {};
      set.questions.forEach(function (q) { byId[q.id] = q; });
      var rows = rec.list.filter(function (r) { return byId[r.questionId]; });
      if (!rows.length) return;
      any = true;
      wrap.appendChild(el('section', { class: 'card' }, [
        el('h3', { text: set.title + ' (' + rows.length + '문제)' }),
        el('div', { class: 'row' }, [
          btn('오답만 풀기', function () { startQuiz(set.id, 'wrong'); }, 'primary'),
          btn('분석 프롬프트 만들기', function () { gotoAnalysis(set.id); }),
          btn('전체 삭제', function () {
            if (confirm('"' + set.title + '"의 오답 기록을 모두 삭제할까요?')) {
              Store.clearWrong(set.id);
              renderWrong();
            }
          }, 'danger')
        ]),
        el('div', { class: 'wrong-list' }, rows.map(function (r) {
          var q = byId[r.questionId];
          return el('div', { class: 'wrong-item' }, [
            el('div', { class: 'q-text', text: q.question }),
            el('p', { class: 'muted', text: '[' + TYPE_LABELS[q.type] + '] 오답 ' + r.wrongCount + '회 · 마지막 시도 ' + fmtTime(r.lastAttempt) }),
            el('p', { text: '내 답: ' + choiceLabel(q, r.lastChoice) }),
            el('p', { text: '정답: ' + answerLabel(q) }),
            btn('삭제', function () {
              Store.removeWrongRecord(set.id, q.id);
              renderWrong();
            }, 'small danger')
          ]);
        }))
      ]));
    });
    if (!any) {
      wrap.appendChild(el('div', { class: 'card empty' }, [
        el('p', { class: 'muted', text: '오답 기록이 없습니다. 문제를 풀다가 틀리면 여기에 쌓입니다.' }),
        el('div', { class: 'row' }, [btn('문제 세트로 이동', function () { go('sets'); }, 'primary')])
      ]));
    }
    mount(wrap);
  }

  function submit(choice) {
    var qz = state.quiz;
    if (qz.answered) return;
    qz.result = Quiz.answer(qz.session, choice);
    qz.answered = true;
    warnStorage();
    renderQuiz();
  }

  function renderQuiz() {
    var qz = state.quiz;
    var s = qz.session;
    if (s.index >= s.queue.length) { renderSummary(); return; }
    var q = s.queue[s.index];
    var r = qz.answered ? qz.result : null;
    var wrap = el('div', { class: 'quiz' });

    wrap.appendChild(el('div', { class: 'quiz-head' }, [
      el('span', { class: 'muted', text: s.setTitle + (s.mode === 'wrong' ? ' · 오답만' : '') }),
      el('strong', { text: (s.index + 1) + ' / ' + s.queue.length }),
      btn('그만두기', function () { go('sets'); }, 'small')
    ]));
    wrap.appendChild(el('div', { class: 'bar' }, [
      el('div', { class: 'bar-fill', style: 'width:' + Math.round((s.index / s.queue.length) * 100) + '%' })
    ]));

    var card = el('div', { class: 'card' }, [
      el('span', { class: 'badge', text: TYPE_LABELS[q.type] }),
      el('div', { class: 'q-text', text: q.question })
    ]);

    function optionBtn(label, idx, cls) {
      var c = 'choice' + (cls ? ' ' + cls : '');
      if (r) {
        if (idx === q.answer) c += ' correct';
        else if (idx === r.choice) c += ' wrong';
        else c += ' dim';
      }
      return el('button', { type: 'button', class: c, disabled: !!r, onclick: function () { submit(idx); } }, label);
    }

    var essayIn = null;
    if (q.type === 'multiple') {
      card.appendChild(el('div', { class: 'choices' }, q.choices.map(function (c, i) {
        return optionBtn([el('span', { class: 'mark', text: circled(i) }), el('span', { text: c })], i);
      })));
    } else if (q.type === 'ox') {
      card.appendChild(el('div', { class: 'choices ox-row' }, [
        optionBtn('O', 0, 'ox'),
        optionBtn('X', 1, 'ox')
      ]));
    } else {
      var doSubmit = function () {
        var v = essayIn.value.trim();
        if (!v) { toast('답을 입력하세요.'); return; }
        submit(v);
      };
      essayIn = el('input', {
        type: 'text',
        class: 'essay-input',
        placeholder: '정답을 입력하세요',
        autocomplete: 'off',
        disabled: !!r,
        value: r ? String(r.choice) : '',
        onkeydown: function (e) {
          if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); doSubmit(); }
        }
      });
      card.appendChild(el('div', { class: 'row essay-row' }, [essayIn, btn('제출', doSubmit, 'primary', !!r)]));
    }
    wrap.appendChild(card);

    if (r) {
      var last = s.index === s.queue.length - 1;
      var fb = el('div', { class: 'card feedback ' + (r.correct ? 'ok' : 'bad') }, [
        el('span', { class: 'badge ' + (r.correct ? 'ok' : 'bad'), text: r.correct ? (r.overridden ? '정답 (직접 인정)' : '정답') : '오답' }),
        r.correct ? null : el('p', { text: '내 답: ' + choiceLabel(q, r.choice) }),
        el('p', { text: '정답: ' + answerLabel(q) }),
        el('p', { class: 'pre', text: '해설: ' + q.explanation }),
        el('p', { class: 'muted', text: '출처: ' + q.source }),
        el('div', { class: 'row' }, [
          q.type === 'essay' && !r.correct ? btn('정답으로 인정', function () {
            Quiz.override(s);
            warnStorage();
            renderQuiz();
          }) : null,
          btn(last ? '결과 보기' : '다음', function () {
            s.index++;
            qz.answered = false;
            qz.result = null;
            renderQuiz();
            window.scrollTo(0, 0);
          }, 'primary')
        ])
      ]);
      wrap.appendChild(fb);
    }

    mount(wrap);
    if (essayIn && !r) essayIn.focus();
  }

  function renderSummary() {
    var qz = state.quiz;
    var s = qz.session;
    var byId = {};
    s.queue.forEach(function (q) { byId[q.id] = q; });
    var total = s.results.length;
    var correct = s.results.filter(function (r) { return r.correct; }).length;
    var wrongs = s.results.filter(function (r) { return !r.correct && byId[r.questionId]; });
    var wrongStore = Store.getWrong()[s.setId];
    var storedIds = {};
    if (wrongStore) wrongStore.list.forEach(function (x) { storedIds[x.questionId] = true; });
    var removable = s.results.some(function (r) { return r.correct && storedIds[r.questionId] === true; });
    var hasWrongRecords = validWrongCount(Store.getSet(s.setId) || { questions: [] }, wrongStore) > 0;
    var pct = total ? Math.round((correct / total) * 100) : 0;

    var wrap = el('div');
    wrap.appendChild(el('div', { class: 'card summary' }, [
      el('h2', { text: '결과' }),
      el('p', { class: 'score', text: correct + ' / ' + total + ' (' + pct + '%)' }),
      el('p', { class: 'muted', text: s.setTitle + (s.mode === 'wrong' ? ' · 오답만 풀기' : '') })
    ]));

    if (wrongs.length) {
      wrap.appendChild(el('div', { class: 'card' }, [
        el('h3', { text: '이번에 틀린 문제' }),
        el('div', { class: 'wrong-list' }, wrongs.map(function (r) {
          var q = byId[r.questionId];
          return el('div', { class: 'wrong-item' }, [
            el('div', { class: 'q-text', text: q.question }),
            el('p', { text: '내 답: ' + choiceLabel(q, r.choice) }),
            el('p', { text: '정답: ' + answerLabel(q) })
          ]);
        }))
      ]));
    }

    var actions = el('div', { class: 'row' });
    actions.appendChild(btn('다시 풀기', function () { startQuiz(s.setId, s.mode, false); }, 'primary'));
    actions.appendChild(btn('오답만 풀기', function () { startQuiz(s.setId, 'wrong'); }, '', !hasWrongRecords));
    if (removable) {
      actions.appendChild(btn('맞힌 문제 오답노트에서 제거', function () {
        var n = Quiz.removeCorrectRecords(s);
        toast(n + '개 문제를 오답 노트에서 제거했습니다.');
        renderSummary();
      }));
    }
    actions.appendChild(btn('분석 프롬프트 만들기', function () { gotoAnalysis(s.setId); }, '', !hasWrongRecords));
    actions.appendChild(btn('목록으로', function () { go('sets'); }));
    wrap.appendChild(actions);
    mount(wrap);
  }

  render();
})();
