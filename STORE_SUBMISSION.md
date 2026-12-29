# 스토어 제출 가이드 (Chrome Web Store / Firefox AMO)

- **확장 프로그램명:** `SNU Sugang Reload`
- **개발자:** `Jason`
- **스토어 / 지원 이메일:** `jason.rekhet.dev@gmail.com`
- **버전:** `1.0.0`
- **Chrome 업로드 파일:** `dist/snu-sugang-reload-chrome-v1.0.0.zip`
- **Firefox 업로드 파일:** `dist/snu-sugang-reload-firefox-v1.0.0.zip`

---

## Step 0. GitHub 공개 저장소 & GitHub Pages 준비 (약 3분)

스토어 개인정보처리방침(Privacy Policy)과 지원 페이지용 **공개 HTTPS URL**을 먼저 확보합니다.

1. GitHub에서 새 **Public 저장소** 생성 (예: `snu-sugang-reload`, **README/.gitignore/.license 자동 생성 체크 해제**).
2. 로컬 프로젝트 폴더에서 푸시 (`.gitignore`가 `dist/`를 제외하도록 설정되어 있음):
   - **이관 번들(`snu-sugang-reload-migration.zip`)에서 이어가는 경우:** `.git`, `main` 브랜치, 초기 커밋, `origin` 원격 주소가 이미 설정되어 있으므로 바로 `git push -u origin main`만 실행하면 됩니다.
   - **처음부터 직접 초기화하는 경우:**
     ```bash
     git init -b main
     git add .
     git commit -m "Initial release v1.0.0: SNU Sugang Reload"
     git remote add origin https://github.com/Rekhet/snu-sugang-reload.git
     git push -u origin main
     ```
3. 저장소 **Settings → Pages → Build and deployment**:
   - **Source:** `Deploy from a branch`
   - **Branch:** `main` / 폴더 **`/docs`** → Save
4. 활성화 후 아래 주소를 스토어 입력란에 사용합니다.
   - **홈페이지 / 지원 URL:** `https://rekhet.github.io/snu-sugang-reload/`
   - **개인정보처리방침 URL:** `https://rekhet.github.io/snu-sugang-reload/privacy.html`

---

## Step 1. Chrome Web Store 제출

### 1) 업로드 & 스토어 등록정보 (공개 문구 — 복사해 붙여넣기)

- **패키지 업로드:** `dist/snu-sugang-reload-chrome-v1.0.0.zip`
- **카테고리:** `Productivity` (생산성)
- **기본 언어:** 한국어 (추가 로케일: 영어)
- **Contact email (개발자 대시보드):** `jason.rekhet.dev@gmail.com`

**한국어 요약(manifest 자동 반영):**
> 서울대학교 수강신청 사이트(sugang.snu.ac.kr)용 새로고침 도구입니다.

**한국어 상세 설명:**
> SNU Sugang Reload는 서울대학교 수강신청 사이트(sugang.snu.ac.kr)에서 빠르게 페이지를 새로고침할 수 있도록 돕는 브라우저 확장 프로그램입니다.
>
> 주요 기능:
> • sugang.snu.ac.kr 화면 우측 하단에 원형 새로고침 버튼 표시
> • 브라우저 툴바 팝업에서도 동일하게 실행 가능
> • 외부 서버 통신, 추적, 개인정보 수집 없음 (100% 브라우저 로컬 동작)
>
> ※ 본 확장 프로그램은 서울대학교 공식 서비스가 아닌 비공식 편의 도구입니다.
> 문의: jason.rekhet.dev@gmail.com

**English Summary (manifest auto-populated):**
> A quick reload tool for the SNU course registration site (sugang.snu.ac.kr).

**English Detailed Description:**
> SNU Sugang Reload adds a clean quick-reload button to the Seoul National University course registration site (sugang.snu.ac.kr).
>
> Features:
> • Floating circular reload button on sugang.snu.ac.kr
> • Same one-click action available from the browser toolbar popup
> • No external network requests, tracking, or data collection (100% local)
>
> Note: This is an unofficial utility and is not affiliated with Seoul National University.
> Contact: jason.rekhet.dev@gmail.com

### 2) 그래픽 자산 체크리스트

| 항목 | 파일 / 규격 | 상태 |
| :--- | :--- | :--- |
| 스토어 아이콘 (128×128 PNG, 16px 투명 여백) | `src/icons/icon-128.png` | 준비 완료 |
| 소형 프로모션 타일 (440×280, 24-bit RGB, 알파 없음) | `store-assets/promo-small-440x280.png` | 준비 완료 |
| 마키 프로모션 타일 (1400×560, 24-bit RGB, 알파 없음) | `store-assets/promo-marquee-1400x560.png` | 준비 완료 |
| 스크린샷 1 (1280×800, 24-bit RGB, 알파 없음) | `store-assets/screenshot-1-floating-1280x800.png` (실제 `sugang.snu.ac.kr` + 플로팅 버튼) | 준비 완료 |
| 스크린샷 2 (1280×800, 24-bit RGB, 알파 없음) | `store-assets/screenshot-2-popup-1280x800.png` (실제 `sugang.snu.ac.kr` + 툴바 팝업) | 준비 완료 |

> 두 스크린샷은 공개 첫 화면(로그인 전) 기준으로 촬영되어 학번·이름 등 개인정보가 전혀 포함되지 않습니다.

### 3) 개인정보 보호 탭 (Privacy Practices — 심사자 전용)

- **단일 목적 (Single Purpose):**
  > `sugang.snu.ac.kr`에서 클릭 한 번으로 해당 사이트의 `enter` 쿠키(`path: /`)를 삭제하고 페이지를 새로고침하는 단일 기능 유틸리티입니다.
- **`cookies` 권한 사유:**
  > `sugang.snu.ac.kr`의 `enter` 쿠키가 `HttpOnly`이거나 속성(`path`/`domain`/`partitionKey`)이 지정되어 있어도 정확히 조회·삭제하기 위해 필요합니다. 삭제 대상은 `name === "enter"`, `domain === "sugang.snu.ac.kr"`(또는 `.sugang.snu.ac.kr`), `path === "/"`로 엄격히 제한되어 있으며 `.snu.ac.kr` 상위 도메인이나 다른 쿠키는 건드리지 않습니다.
- **호스트 권한 `*://sugang.snu.ac.kr/*` 사유:**
  > 해당 사이트에서만 새로고침 버튼을 표시하고, `Secure: false` 및 `https://` 환경 모두에서 동작할 수 있도록 접근 범위를 단일 호스트로 최소화했습니다. (`tabs` 권한은 요청하지 않습니다.)
- **원격 코드 사용 여부:** `아니요 (No, I am not using remote code)`
- **데이터 수집 여부:** 모든 수집 항목 **미체크** (어떠한 데이터도 수집·전송하지 않음)
- **개인정보처리방침 URL:** `https://rekhet.github.io/snu-sugang-reload/privacy.html`
- **준수 인증 체크박스 3개:** 모두 확인 후 체크

---

## Step 2. Firefox Add-ons (AMO) 제출

### 1) `gecko.id` (확정됨)

- `scripts/build.py`의 `FIREFOX_GECKO_ID`: `snu-sugang-reload@rekhet.github.io`
- **최초 업로드 이후에는 절대 변경 불가**합니다. (업데이트 시 반드시 이 ID 유지)

### 2) 업로드 & 메타데이터

- **파일 업로드:** `dist/snu-sugang-reload-firefox-v1.0.0.zip`
- **개발자 표기(`manifest.json` 자동 포함):** `Jason` (`https://rekhet.github.io/snu-sugang-reload/`)
- **Support email:** `jason.rekhet.dev@gmail.com`
- **Homepage / Support URL:** `https://rekhet.github.io/snu-sugang-reload/`
- **Privacy Policy URL:** `https://rekhet.github.io/snu-sugang-reload/privacy.html`
- **License:** `MIT`
- **`data_collection_permissions.required`:** `["none"]` (`strict_min_version: "140.0"` 자동 설정)
- **소스 코드 별도 제출:** 난독화·번들링·축소 없는 순수 Vanilla JS이므로 불필요
- **Notes to reviewers (복사해 붙여넣기):**
  > This extension targets only `sugang.snu.ac.kr` and, when the user clicks the floating reload button or popup button, removes only the cookie named `enter` at path `/` (never parent `.snu.ac.kr` cookies or other cookie names), then reloads the page. No external network requests, remote code, or `innerHTML` are used. Vanilla unminified JS is shipped directly.
