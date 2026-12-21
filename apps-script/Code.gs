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
 *
 * 저장 형태: { open, ver, seats: { A7: { no, ok, t } }, devs: { 번호: 휴대폰 표식 } }
 *   ok = 학생이 확정해서 선생님께 보냄. devs 는 화면으로 절대 내보내지 않습니다.
 */

// ▼ 우리 반 학생 수 (번호 버튼이 1번부터 이 숫자까지 나옵니다)
var CLASS_SIZE = 26;

// 화면과 서버가 서로 맞는지 확인하는 번호
var API_VERSION = 2;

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
  getState: function (a) { return getState(a[0]); },
  registerNo: function (a) { return registerNo(a[0], a[1]); },
  claimSeat: function (a) { return claimSeat(a[0], a[1]); },
  releaseMine: function (a) { return releaseMine(a[0]); },
  confirmSeat: function (a) { return confirmSeat(a[0], a[1]); },
  teacherLogin: function (a) { return teacherLogin(a[0]); },
  setOpen: function (a) { return setOpen(a[0], a[1]); },
  teacherRelease: function (a) { return teacherRelease(a[0], a[1]); },
  teacherReleaseNo: function (a) { return teacherReleaseNo(a[0], a[1]); },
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
function parse_(raw) {
  var s;
  try { s = JSON.parse(raw) || {}; } catch (err) { s = {}; }
  return { open: !!s.open, ver: s.ver || 0, seats: s.seats || {}, devs: s.devs || {} };
}
function load_() {
  return parse_(PropertiesService.getScriptProperties().getProperty('state'));
}
function save_(s) {
  s.ver++;
  var json = JSON.stringify(s);
  PropertiesService.getScriptProperties().setProperty('state', json);
  CacheService.getScriptCache().put('state', json, 600);
}
function change_(fn, token) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) throw new Error('지금 접속이 많아요. 잠시 후 다시 눌러 주세요.');
  try {
    var s = load_();
    fn(s);
    save_(s);
    return publicState_(s, token);
  } finally { lock.releaseLock(); }
}
function publicState_(s, token) {
  var seats = {};
  Object.keys(s.seats).forEach(function (id) { seats[id] = { no: s.seats[id].no, ok: !!s.seats[id].ok }; });
  return {
    api: API_VERSION, open: s.open, seats: seats, used: Object.keys(s.devs),
    me: token ? noOf_(s, String(token)) : '', ver: s.ver, classSize: CLASS_SIZE
  };
}
function cleanNo_(v) {
  var no = String(parseInt(v, 10));
  if (!/^\d+$/.test(no) || Number(no) < 1 || Number(no) > CLASS_SIZE) throw new Error('번호를 다시 골라 주세요.');
  return no;
}
function cleanToken_(v) {
  v = String(v || '');
  if (!/^[A-Za-z0-9-]{16,64}$/.test(v)) throw new Error('화면을 새로고침한 뒤 다시 해 주세요.');
  return v;
}
function noOf_(s, token) {
  return Object.keys(s.devs).filter(function (n) { return s.devs[n] === token; })[0] || '';
}
function seatOf_(s, no) {
  return Object.keys(s.seats).filter(function (id) { return s.seats[id].no === no; })[0] || '';
}
function needNo_(s, token) {
  var no = noOf_(s, token);
  if (!no) throw new Error('번호를 먼저 골라 주세요.');
  return no;
}

// ---------- 학생용 ----------
function getState(token) {
  var cached = CacheService.getScriptCache().get('state');
  return publicState_(cached ? parse_(cached) : load_(), token);
}

// 번호를 이 휴대폰에 고정합니다. 바꾸는 것은 교사만 할 수 있습니다.
function registerNo(no, token) {
  no = cleanNo_(no); token = cleanToken_(token);
  return change_(function (s) {
    var had = noOf_(s, token);
    if (had && had !== no) throw new Error('이 휴대폰은 이미 ' + had + '번이에요. 바꾸려면 선생님께 말씀드리세요.');
    if (s.devs[no] && s.devs[no] !== token) throw new Error(no + '번은 이미 다른 휴대폰에서 쓰고 있어요. 내 번호가 맞다면 선생님께 말씀드리세요.');
    s.devs[no] = token;
  }, token);
}

function claimSeat(seatId, token) {
  seatId = String(seatId || '').toUpperCase().slice(0, 4);
  token = cleanToken_(token);
  if (seatList_().indexOf(seatId) < 0) throw new Error('11반 좌석만 고를 수 있어요.');
  return change_(function (s) {
    var no = needNo_(s, token);
    if (!s.open) throw new Error('지금은 좌석을 고를 수 없어요.');
    var old = seatOf_(s, no), cur = s.seats[seatId];
    if (old && s.seats[old].ok) throw new Error('이미 확정한 자리라 바꿀 수 없어요. 선생님께 말씀드리세요.');
    if (cur && cur.no !== no) throw new Error(seatId + ' 좌석은 방금 다른 친구가 먼저 골랐어요.');
    if (old) delete s.seats[old];   // 자리 옮기기
    s.seats[seatId] = { no: no, ok: false, t: new Date().toISOString() };
  }, token);
}

function releaseMine(token) {
  token = cleanToken_(token);
  return change_(function (s) {
    var id = seatOf_(s, needNo_(s, token));
    if (!s.open) throw new Error('선택 시간이 끝나서 바꿀 수 없어요.');
    if (id && s.seats[id].ok) throw new Error('이미 확정한 자리라 취소할 수 없어요. 선생님께 말씀드리세요.');
    if (id) delete s.seats[id];
  }, token);
}

// 마감된 뒤에도, 잡아 둔 자리를 확정하는 것은 됩니다.
function confirmSeat(seatId, token) {
  token = cleanToken_(token);
  return change_(function (s) {
    var id = seatOf_(s, needNo_(s, token));
    if (!id || id !== String(seatId)) throw new Error('자리가 바뀌었어요. 좌석을 다시 확인해 주세요.');
    s.seats[id].ok = true;
  }, token);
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
  return change_(function (s) { s.open = !!open; });
}
// 좌석만 비움. 그 학생은 같은 번호로 다시 고를 수 있습니다.
function teacherRelease(pin, seatId) {
  checkPin_(pin);
  return change_(function (s) { delete s.seats[String(seatId).toUpperCase().slice(0, 4)]; });
}
// 번호를 풀어 줌. 그 번호의 좌석도 함께 비우고, 휴대폰은 번호 고르기 화면으로 돌아갑니다.
function teacherReleaseNo(pin, no) {
  checkPin_(pin);
  no = cleanNo_(no);
  return change_(function (s) {
    delete s.devs[no];
    var id = seatOf_(s, no);
    if (id) delete s.seats[id];
  });
}
function resetAll(pin) {
  checkPin_(pin);
  return change_(function (s) { s.seats = {}; s.devs = {}; s.open = false; });
}
