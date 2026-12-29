# SNU Sugang Reload (Cross-Browser MV3)

서울대학교 수강신청 사이트(`sugang.snu.ac.kr`)에 접속했을 때 우측 하단 플로팅 버튼(또는 툴바 팝업)으로 **`enter` 쿠키만 삭제하고 페이지를 자동으로 새로고침**하는 Chrome / Firefox 겸용 Manifest V3 확장 프로그램입니다.

## 대상 범위

- **Host**: `sugang.snu.ac.kr` (`http://`, `https://` — `.snu.ac.kr` 상위 도메인 및 다른 쿠키에는 절대 접근하지 않음)
- **Cookie Name**: `enter`
- **Path**: `/`
- **Secure**: `false` 기본 대응 (`true`로 변경되어도 자동 대응)
- **HttpOnly / Partitioned / Firefox Container**: Background `cookies` API와 `storeId`/`partitionKey` 전달로 안전하게 처리

## 주요 기능

- `sugang.snu.ac.kr` 최상위 화면에만 Shadow DOM으로 격리된 원형 아이콘 플로팅 버튼 표시 (텍스트 없음, 마우스 오버 시 툴팁 표시)
- 버튼 클릭 시 `enter` 쿠키만 삭제 후 `150ms` 뒤 자동 새로고침
- 툴바 팝업에서 대상 사이트 상태 확인, 새로고침, 권한 재허용(Firefox 등) 및 사이트 바로 열기 제공
- 외부 서버 통신, 분석 도구, 원격 코드 실행 없음 (100% 로컬 동작)

## 빌드 및 테스트

외부 런타임 의존성 없이 Python 3와 Node.js만 사용합니다.

```bash
# 확장 아이콘(PNG) 재생성
npm run icons

# 스토어 프로모션 타일(440×280, 1400×560, 24-bit RGB) 재생성
npm run store-assets

# 실사이트 1280×800 스토어 스크린샷 캡처 (헤드리스 Chrome + CDP, 24-bit RGB)
npm run screenshots

# 구문 검사 + 단위 테스트 + Chrome/Firefox 패키지 빌드
npm run verify
```

빌드 산출물:

- `dist/chrome/` — Chrome 압축해제 로드용
- `dist/firefox/` — Firefox 임시 로드용
- `dist/snu-sugang-reload-chrome-v1.0.0.zip` — Chrome Web Store 업로드용
- `dist/snu-sugang-reload-firefox-v1.0.0.zip` — Firefox AMO 업로드용
- `store-assets/promo-small-440x280.png` — Chrome Web Store 소형 프로모션 타일 (24-bit RGB)
- `store-assets/promo-marquee-1400x560.png` — Chrome Web Store 마키 프로모션 타일 (24-bit RGB)
- `store-assets/screenshot-1-floating-1280x800.png` — 스토어 스크린샷 1 (플로팅 버튼)
- `store-assets/screenshot-2-popup-1280x800.png` — 스토어 스크린샷 2 (툴바 팝업)

홈페이지 / 지원: `https://rekhet.github.io/snu-sugang-reload/`  
저장소: `https://github.com/Rekhet/snu-sugang-reload`

## 브라우저에서 로컬 테스트하기

### Chrome
1. `chrome://extensions` 열기
2. 우측 상단 **개발자 모드** 켜기
3. **압축해제된 확장 프로그램을 로드합니다** 클릭 → `dist/chrome/` 선택

### Firefox
1. `about:debugging#/runtime/this-firefox` 열기
2. **임시 부가 기능 로드** 클릭 → `dist/firefox/manifest.json` 선택

> 참고: 정식판 Firefox에서는 서명되지 않은 확장을 영구 설치할 수 없으므로, 임시 로드 외에는 AMO(공개 또는 Unlisted 서명)를 통해 설치해야 합니다.

## 디렉터리 구조

```text
src/
  manifest.base.json      공통 MV3 manifest
  background.js           메시지 검증 및 cookies API 호출 (ES module)
  content.js              Shadow DOM 플로팅 버튼 (클래식 IIFE)
  popup.html / .css / .js 툴바 팝업 (쿠키 상태 확인, 권한 요청, 삭제+새로고침)
  lib/webext.js           browser.* / chrome.* Promise 어댑터
  lib/cookie-reset.js     쿠키 매칭·URL 생성·storeId·삭제 핵심 로직
  _locales/ko, en/        한국어(기본)·영어 메시지
  icons/                  16, 32, 48, 128 RGBA PNG 아이콘
scripts/
  generate_icons.py       stdlib PNG 생성기 (128px 아이콘 16px 여백 준수)
  generate_store_assets.py 스토어 프로모션 타일 생성기 (24-bit RGB, 알파 없음)
  capture_screenshots.mjs  실사이트 1280×800 스크린샷 캡처 (CDP, 24-bit RGB)
  build.py                브라우저별 manifest 생성·검증·ZIP 패키징
docs/
  index.html              GitHub Pages 지원/소개 페이지
  privacy.html            GitHub Pages 개인정보처리방침 (한/영)
store-assets/             스토어 프로모션 타일 및 스크린샷 PNG
tests/
  cookie-reset.test.mjs   node:test 단위 테스트
```

## 문서

- 개인정보처리방침: [PRIVACY.md](./PRIVACY.md)
- 스토어 심사·배포 가이드: [STORE_SUBMISSION.md](./STORE_SUBMISSION.md)
- 라이선스: [LICENSE](./LICENSE) (MIT)
