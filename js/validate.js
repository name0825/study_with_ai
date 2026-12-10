function extractJsonText(raw) {
  var t = String(raw).replace(/^﻿/, '').trim();
  t = t.replace(/^```[a-zA-Z0-9]*[ \t]*\r?\n?/, '').replace(/\r?\n?```\s*$/, '').trim();
  var c = t.charAt(0);
  if (c !== '{' && c !== '[') {
    var a = t.indexOf('{');
    var b = t.lastIndexOf('}');
    if (a !== -1 && b > a) t = t.slice(a, b + 1);
  }
  return t;
}

function isNonEmptyString(v) {
  return typeof v === 'string' && v.trim() !== '';
}

function validateQuestionSet(input) {
  var errors = [];
  var obj = input;

  if (typeof input === 'string') {
    var text = extractJsonText(input);
    if (!text) return { ok: false, errors: ['입력된 내용이 없습니다.'], set: null };
    try {
      obj = JSON.parse(text);
    } catch (e) {
      return { ok: false, errors: ['JSON 형식 오류: ' + e.message], set: null };
    }
  }

  if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) {
    return { ok: false, errors: ['최상위 값은 { "title": ..., "questions": [...] } 형태의 객체여야 합니다.'], set: null };
  }

  var clean = { title: '', questions: [] };

  if (!isNonEmptyString(obj.title)) {
    errors.push('title: 세트 제목은 비어 있지 않은 문자열이어야 합니다');
  } else {
    clean.title = obj.title.trim();
  }

  if (!Array.isArray(obj.questions) || obj.questions.length === 0) {
    errors.push('questions: 문제 배열이 비어 있거나 배열이 아닙니다');
    return { ok: false, errors: errors, set: null };
  }

  var seen = Object.create(null);

  obj.questions.forEach(function (q, i) {
    var p = 'questions[' + i + ']';
    if (q === null || typeof q !== 'object' || Array.isArray(q)) {
      errors.push(p + ': 문제는 객체여야 합니다');
      return;
    }
    var cq = {};

    if (!isNonEmptyString(q.id)) {
      errors.push(p + '.id: id는 비어 있지 않은 문자열이어야 합니다');
    } else {
      cq.id = q.id.trim();
      if (cq.id in seen) {
        errors.push(p + ".id: id '" + cq.id + "'가 questions[" + seen[cq.id] + ']와 중복됩니다');
      } else {
        seen[cq.id] = i;
      }
    }

    var type = q.type;
    var typeOk = type === 'multiple' || type === 'ox' || type === 'essay';
    if (!typeOk) {
      errors.push(p + '.type: "multiple", "ox", "essay" 중 하나여야 합니다');
    } else {
      cq.type = type;
    }

    if (!isNonEmptyString(q.question)) {
      errors.push(p + '.question: 문제 내용은 비어 있지 않은 문자열이어야 합니다');
    } else {
      cq.question = q.question.trim();
    }

    if (typeOk) {
      if (type === 'multiple') {
        var choicesOk = Array.isArray(q.choices) && q.choices.length >= 2 && q.choices.every(isNonEmptyString);
        if (!choicesOk) {
          errors.push(p + '.choices: 객관식 보기는 비어 있지 않은 문자열 2개 이상의 배열이어야 합니다');
        } else {
          cq.choices = q.choices.map(function (c) { return c.trim(); });
        }
        if (q.answer === undefined) {
          errors.push(p + '.answer: 정답(answer)이 없습니다');
        } else if (!Number.isInteger(q.answer) || q.answer < 0 || (choicesOk && q.answer >= q.choices.length)) {
          var max = choicesOk ? q.choices.length - 1 : 'n';
          errors.push(p + '.answer: 객관식 정답은 0~' + max + ' 사이 정수여야 합니다 (현재 값: ' + JSON.stringify(q.answer) + ')');
        } else {
          cq.answer = q.answer;
        }
      } else if (type === 'ox') {
        if (q.answer === undefined) {
          errors.push(p + '.answer: 정답(answer)이 없습니다');
        } else if (q.answer !== 0 && q.answer !== 1) {
          errors.push(p + '.answer: OX 정답은 0(O) 또는 1(X)이어야 합니다 (현재 값: ' + JSON.stringify(q.answer) + ')');
        } else {
          cq.answer = q.answer;
        }
      } else {
        if (q.answer === undefined) {
          errors.push(p + '.answer: 정답(answer)이 없습니다');
        } else if (isNonEmptyString(q.answer)) {
          cq.answer = q.answer.trim();
        } else if (Array.isArray(q.answer) && q.answer.length > 0 && q.answer.every(isNonEmptyString)) {
          cq.answer = q.answer.map(function (a) { return a.trim(); });
        } else {
          errors.push(p + '.answer: 주관식 정답은 비어 있지 않은 문자열 또는 문자열 배열이어야 합니다');
        }
      }
    }

    if (!isNonEmptyString(q.explanation)) {
      errors.push(p + '.explanation: 해설은 비어 있지 않은 문자열이어야 합니다');
    } else {
      cq.explanation = q.explanation.trim();
    }

    if (!isNonEmptyString(q.source)) {
      errors.push(p + '.source: 출처는 비어 있지 않은 문자열이어야 합니다');
    } else {
      cq.source = q.source.trim();
    }

    clean.questions.push(cq);
  });

  var ok = errors.length === 0;
  return { ok: ok, errors: errors, set: ok ? clean : null };
}
