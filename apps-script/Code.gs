/**
 * 11반 영화관 좌석 선택 — 저장 서버 (Google Apps Script)
 *
 * 화면은 GitHub Pages에 있고, 이 스크립트는 "누가 어느 자리를 골랐는지"만 저장합니다.
 *
 * 배포: [배포] > [새 배포] > 유형 "웹 앱"
 *   - 다음 사용자 인증 정보로 실행: 나
 *   - 액세스 권한이 있는 사용자: 모든 사용자
 * 받은 .../exec 주소를 GitHub 저장소의 config.js 에 넣습니다.
 * 코드를 고친 뒤에는 [배포 관리] > 연필 > 버전 "새 버전" > [배포].
 *
 * 교사 비밀번호: 프로젝트 설정(톱니바퀴) > 스크립트 속성 > TEACHER_PIN
 *   (없으면 GitHub에 올리지 않는 Secret.gs 의 TEACHER_PIN 을 씁니다)
 */

// ▼ 우리 반 학생 수 (번호 버튼이 1번부터 이 숫자까지 나옵니다)
var CLASS_SIZE = 26;

// 11반 좌석 (5관 A7~F10, G7~G8). 2반·6반·8반은 화면에만 보이고 선택할 수 없습니다.
var ROWS = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];
function seatList_() {
  var list = [];
  ROWS.forEach(function (r) {
    (r === 'G' ? [7, 8] : [7, 8, 9, 10]).forEach(function (c) { list.push(r + c); });
  });
  return list;
}

// ---------- API ----------
var API = {
  getState: function () { return getState(); },
  claimSeat: function (a) { return claimSeat(a[0], a[1]); },
  releaseMine: function (a) { return releaseMine(a[0]); },
  teacherLogin: function (a) { return teacherLogin(a[0]); },
  setOpen: function (a) { return setOpen(a[0], a[1]); },
  teacherRelease: function (a) { return teacherRelease(a[0], a[1]); },
  resetAll: function (a) { return resetAll(a[0]); }
};

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var fn = API[body.fn];
    if (!fn) throw new Error('알 수 없는 요청이에요.');
    return json_({ ok: true, data: fn(Array.isArray(body.args) ? body.args : []) });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

// 브라우저로 주소를 열어 보면 현재 상태가 보입니다(확인용).
function doGet() {
  return json_({ ok: true, data: getState() });
}

// ---------- 저장소 ----------
function load_() {
  var raw = PropertiesService.getScriptProperties().getProperty('state');
  if (!raw) return { open: false, seats: {}, ver: 0 };
  try { return JSON.parse(raw); } catch (err) { return { open: false, seats: {}, ver: 0 }; }
}
function save_(s) {
  s.ver = (s.ver || 0) + 1;
  var json = JSON.stringify(s);
  PropertiesService.getScriptProperties().setProperty('state', json);
  CacheService.getScriptCache().put('state', json, 600);
}
function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) throw new Error('지금 접속이 많아요. 잠시 후 다시 눌러 주세요.');
  try { return fn(); } finally { lock.releaseLock(); }
}
function publicState_(s) {
  var seats = {};
  Object.keys(s.seats).forEach(function (id) { seats[id] = { no: s.seats[id].no }; });
  return { open: !!s.open, seats: seats, ver: s.ver || 0, classSize: CLASS_SIZE };
}
function cleanNo_(v) {
  var no = String(parseInt(v, 10));
  if (!/^\d+$/.test(no) || Number(no) < 1 || Number(no) > CLASS_SIZE) throw new Error('번호를 다시 골라 주세요.');
  return no;
}

// ---------- 학생용 ----------
function getState() {
  var cached = CacheService.getScriptCache().get('state');
  return publicState_(cached ? JSON.parse(cached) : load_());
}

function claimSeat(seatId, no) {
  seatId = String(seatId || '').toUpperCase().slice(0, 4);
  no = cleanNo_(no);
  if (seatList_().indexOf(seatId) < 0) throw new Error('11반 좌석만 고를 수 있어요.');

  return withLock_(function () {
    var s = load_();
    if (!s.open) throw new Error('아직 좌석 선택이 열리지 않았어요.');
    var cur = s.seats[seatId];
    if (cur && cur.no !== no) throw new Error(seatId + ' 좌석은 방금 다른 친구가 먼저 골랐어요.');
    Object.keys(s.seats).forEach(function (id) {   // 같은 번호의 이전 자리는 비움(자리 옮기기)
      if (id !== seatId && s.seats[id].no === no) delete s.seats[id];
    });
    s.seats[seatId] = { no: no, t: new Date().toISOString() };
    save_(s);
    return publicState_(s);
  });
}

function releaseMine(no) {
  no = cleanNo_(no);
  return withLock_(function () {
    var s = load_();
    if (!s.open) throw new Error('선택 시간이 끝나서 바꿀 수 없어요.');
    Object.keys(s.seats).forEach(function (id) { if (s.seats[id].no === no) delete s.seats[id]; });
    save_(s);
    return publicState_(s);
  });
}

// ---------- 교사용 ----------
function pin_() {
  var p = PropertiesService.getScriptProperties().getProperty('TEACHER_PIN');
  if (p) return p;
  if (typeof TEACHER_PIN !== 'undefined' && TEACHER_PIN) return String(TEACHER_PIN);
  throw new Error('교사 비밀번호가 아직 설정되지 않았어요.');
}
function checkPin_(pin) {
  var cache = CacheService.getScriptCache();
  var fails = Number(cache.get('pinFails') || 0);
  if (fails >= 10) throw new Error('비밀번호를 너무 많이 틀렸어요. 10분 뒤에 다시 해 주세요.');
  if (String(pin) !== pin_()) {
    cache.put('pinFails', String(fails + 1), 600);
    throw new Error('교사 비밀번호가 맞지 않아요.');
  }
}
function teacherLogin(pin) { checkPin_(pin); return getState(); }

function setOpen(pin, open) {
  checkPin_(pin);
  return withLock_(function () {
    var s = load_(); s.open = !!open; save_(s); return publicState_(s);
  });
}
function teacherRelease(pin, seatId) {
  checkPin_(pin);
  return withLock_(function () {
    var s = load_(); delete s.seats[String(seatId).toUpperCase().slice(0, 4)]; save_(s); return publicState_(s);
  });
}
function resetAll(pin) {
  checkPin_(pin);
  return withLock_(function () {
    var s = load_(); s.seats = {}; s.open = false; save_(s); return publicState_(s);
  });
}
