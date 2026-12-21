# 11반 영화관 좌석 선택

QR로 들어와서 번호를 정하고(휴대폰 한 대에 번호 하나, 변경은 교사만), 선생님이 오픈하면 선착순으로 좌석을 고른 뒤 확정해서 선생님께 보내는 웹앱입니다. (5관, 11반: A7~F10, G7·G8)

- 학생용: 이 저장소의 GitHub Pages 주소
- 교사용: 주소 뒤에 `?mode=teacher` (비밀번호 필요)

## 구조
| 파일 | 역할 |
|---|---|
| `index.html` | 화면 (GitHub Pages) |
| `config.js` | 저장 서버 주소 (`API_URL`) |
| `apps-script/Code.gs` | 저장 서버. 누가 어느 자리를 골랐는지 기억하고, 동시에 눌러도 한 명만 성공하게 잠급니다 |

GitHub Pages는 파일만 보여 줄 수 있어서, 선택 결과를 저장하고 다른 휴대폰에 보여 주는 일은 Google Apps Script가 합니다.

## 저장 서버 배포 (처음 한 번)
1. Apps Script 편집기에서 **배포 → 새 배포 → 웹 앱**
   - 실행: **나** / 액세스 권한: **모든 사용자**
2. 받은 `https://script.google.com/macros/s/.../exec` 주소를 `config.js`의 `API_URL`에 넣고 커밋합니다.

교사 비밀번호는 저장소에 올리지 않습니다. Apps Script의 `Secret.gs` 또는 **프로젝트 설정 → 스크립트 속성 → `TEACHER_PIN`** 에서 정합니다.
학생 수는 `apps-script/Code.gs`의 `CLASS_SIZE`입니다.
