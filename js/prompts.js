var TYPE_LABELS = { multiple: '객관식', ox: 'OX', essay: '주관식' };

var SAMPLE_SET = {
  title: '예시 문제 세트',
  questions: [
    {
      id: 'q1',
      type: 'multiple',
      question: 'HTTP 상태 코드 404가 의미하는 것은?',
      choices: ['요청 성공', '요청한 리소스를 찾을 수 없음', '서버 내부 오류', '접근 권한 없음'],
      answer: 1,
      explanation: '404 Not Found는 서버가 요청한 리소스를 찾지 못했을 때 반환하는 상태 코드입니다.',
      source: '3주차 슬라이드 12'
    },
    {
      id: 'q2',
      type: 'ox',
      question: 'localStorage에 저장한 데이터는 브라우저를 닫아도 유지된다.',
      answer: 0,
      explanation: 'localStorage는 명시적으로 삭제하기 전까지 데이터가 유지됩니다.',
      source: '4주차 슬라이드 7'
    },
    {
      id: 'q3',
      type: 'essay',
      question: '웹 페이지의 구조를 정의하는 마크업 언어의 약자는?',
      answer: ['HTML', '하이퍼텍스트 마크업 언어'],
      explanation: 'HTML(HyperText Markup Language)은 웹 문서의 구조를 표현합니다.',
      source: '1주차 슬라이드 5'
    }
  ]
};

var FENCE = '```';

function circled(i) {
  return i < 10 ? '①②③④⑤⑥⑦⑧⑨⑩'.charAt(i) : (i + 1) + '.';
}

function answerLabel(q) {
  if (q.type === 'multiple') return circled(q.answer) + ' ' + q.choices[q.answer];
  if (q.type === 'ox') return q.answer === 0 ? 'O' : 'X';
  return Array.isArray(q.answer) ? q.answer.join(' / ') : String(q.answer);
}

function choiceLabel(q, choice) {
  if (choice === null || choice === undefined || choice === '') return '(무응답)';
  if (q.type === 'multiple') {
    if (typeof choice === 'number' && q.choices[choice] !== undefined) return circled(choice) + ' ' + q.choices[choice];
    return String(choice);
  }
  if (q.type === 'ox') return choice === 0 ? 'O' : choice === 1 ? 'X' : String(choice);
  return String(choice);
}

function schemaBlock() {
  return FENCE + 'json\n' + JSON.stringify(SAMPLE_SET, null, 2) + '\n' + FENCE;
}

function fieldRules(idPrefix) {
  return [
    '- 최상위는 { "title": 문자열, "questions": [ ... ] } 형태입니다.',
    '- 각 문제의 필드: id, type, question, answer, explanation, source (객관식은 choices 추가).',
    '- id: 문제마다 고유한 문자열이며 ' + idPrefix + '1, ' + idPrefix + '2, ... 순서로 붙입니다.',
    '- type: "multiple"(객관식), "ox"(OX), "essay"(주관식) 중 하나입니다.',
    '- multiple: choices는 비어 있지 않은 문자열 2개 이상의 배열이고, answer는 정답 보기의 0부터 시작하는 인덱스(정수)입니다.',
    '- ox: answer는 0(O 맞음) 또는 1(X 틀림)입니다. choices는 쓰지 않습니다.',
    '- essay: answer는 짧고 정확한 정답 문자열입니다. 허용되는 다른 표현이 있으면 문자열 배열로 적습니다.',
    '- explanation: 왜 그 답이 정답인지 설명하는 해설 문자열입니다.',
    '- source: 자료 안의 위치를 구체적으로 적습니다. 예: "3주차 슬라이드 12", "교재 45쪽".'
  ].join('\n');
}

function buildGeneratePrompt(options) {
  var o = options || {};
  var count = parseInt(o.count, 10);
  if (!(count >= 1)) count = 10;
  if (count > 100) count = 100;
  var types = (o.types && o.types.length ? o.types : ['multiple', 'ox', 'essay']).filter(function (t) {
    return TYPE_LABELS[t];
  });
  var typeText = types.map(function (t) { return TYPE_LABELS[t] + '(' + t + ')'; }).join(', ');
  var difficulty = o.difficulty || '보통';
  var title = o.title && String(o.title).trim();

  var lines = [
    '당신은 강의 자료를 바탕으로 학습용 문제를 만드는 출제자입니다.',
    '첨부한 강의 자료를 꼼꼼히 읽고 아래 조건에 맞는 문제 세트를 만들어 주세요.',
    '',
    '[출제 조건]',
    '- 문제 수: 정확히 ' + count + '개',
    '- 문제 유형: ' + typeText + (types.length > 1 ? ' (유형을 고르게 섞어 주세요)' : ''),
    '- 난이도: ' + difficulty,
    '- 세트 제목: ' + (title ? '"' + title + '"' : '자료 내용에 맞게 직접 정해 주세요'),
    '- 반드시 첨부한 자료에 근거가 있는 내용만 출제하고, 자료에 없는 내용으로는 문제를 만들지 마세요.',
    '- 문제 id는 q1, q2, ..., q' + count + ' 순서로 붙이세요.',
    '',
    '[출력 형식]',
    '- 아래 스키마를 정확히 따르는 JSON 코드 블록 하나만 출력하세요.',
    '- 코드 블록 밖에는 어떤 설명이나 인사말도 쓰지 마세요.',
    '- 주석, 말줄임표, 후행 쉼표 없이 올바른 JSON이어야 합니다.',
    '',
    '[필드 규칙]',
    fieldRules('q'),
    '',
    '[예시]',
    schemaBlock()
  ];
  return lines.join('\n');
}

function buildAnalysisPrompt(set, wrongRecords) {
  var byId = {};
  set.questions.forEach(function (q) { byId[q.id] = q; });
  var items = [];
  (wrongRecords || []).forEach(function (r) {
    var q = byId[r.questionId];
    if (q) items.push({ q: q, r: r });
  });

  var blocks = items.map(function (it, i) {
    var q = it.q;
    var lines = [
      '### 오답 ' + (i + 1),
      '- 문제 id: ' + q.id,
      '- 유형: ' + TYPE_LABELS[q.type],
      '- 문제: ' + q.question
    ];
    if (q.type === 'multiple') {
      lines.push('- 보기: ' + q.choices.map(function (c, k) { return circled(k) + ' ' + c; }).join('  '));
    }
    lines.push('- 정답: ' + answerLabel(q));
    lines.push('- 내가 고른 답: ' + choiceLabel(q, it.r.lastChoice));
    lines.push('- 틀린 횟수: ' + it.r.wrongCount + '회');
    lines.push('- 출처: ' + q.source);
    return lines.join('\n');
  });

  var n = Math.min(30, Math.max(5, items.length * 2));

  var lines = [
    '당신은 학습 코치입니다. 아래는 제가 "' + set.title + '" 문제 세트에서 틀린 문제 목록입니다.',
    '첨부한 강의 자료를 다시 참고하여 다음 두 가지를 순서대로 수행해 주세요.',
    '',
    '[1단계: 약점 분석]',
    '- 틀린 문제들을 주제별로 묶어 제가 부족한 개념과 오답 패턴을 분석하세요.',
    '- 각 약점마다 강의 자료의 해당 위치(예: "3주차 슬라이드 12")를 근거로 인용하세요.',
    '- 무엇을 어떻게 복습하면 좋을지 간단히 안내하세요.',
    '',
    '[2단계: 보충 문제 세트 생성]',
    '- 분석한 약점 개념을 집중적으로 다루는 보충 문제 세트를 만드세요.',
    '- 문제 수: 약 ' + n + '개, 세트 제목: "' + set.title + ' 보충"',
    '- 반드시 첨부한 자료에 근거가 있는 내용만 출제하세요.',
    '- 문제 id는 r1, r2, ..., r' + n + ' 순서로 붙이세요.',
    '- 보충 문제 세트는 아래 스키마를 정확히 따르는 JSON 코드 블록 하나로 출력하세요. 분석 내용은 코드 블록 앞에 쓰고, 코드 블록 안에는 JSON만 넣으세요.',
    '- 주석, 말줄임표, 후행 쉼표 없이 올바른 JSON이어야 합니다.',
    '',
    '[필드 규칙]',
    fieldRules('r'),
    '',
    '[스키마 예시]',
    schemaBlock(),
    '',
    '[틀린 문제 목록]',
    blocks.join('\n\n'),
    '',
    '분석과 보충 문제 JSON을 받으면 저는 JSON 부분을 학습 툴의 "JSON 입력" 탭에 붙여넣을 예정입니다.'
  ];
  return lines.join('\n');
}
