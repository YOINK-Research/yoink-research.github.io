<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset=".github/readme/banner-still.webp">
  <img src=".github/readme/banner.webp" alt="거꾸로 도는 공급망. 폐기된 가속기가 분쇄기에서 되돌아 나와 하드웨어 분석, 런타임 개발, 커널 작업을 지난다. START OF LIFE.">
</picture>

# YOINK Research

THEIR SILICON. OUR RULES. 공식 사이트 소스.

[YOINK Research 홈페이지](https://yoink-research.github.io/) · [배포 기록](https://github.com/YOINK-Research/yoink-research.github.io/actions/workflows/pages.yml)

## 실행

Node.js 24를 사용합니다. `main`에 푸시하면 GitHub Actions가 타입 검사와 빌드를 거쳐 `dist/`만 GitHub Pages에 배포합니다.

```sh
npm ci --ignore-scripts
npm run dev              # http://localhost:5173
npm run build            # dist/, 아무 정적 호스팅에나 올리면 됩니다 (상대 경로)
npm run build:artifact   # claude.ai 아티팩트용. .glb를 받지 않는 호스트라 모델을 .json으로 감쌉니다
```

## 자료 교체

아래 경로는 `public/` 기준입니다. 자료를 교체하고 `main`에 푸시하면 변경 사항이 배포됩니다.

| 대상 | 파일 | 방법 |
|---|---|---|
| 영수증 | `data/receipt.json` | 개인정보를 지운 스캔을 `data/`에 넣고 `"image": "data/파일명.png"`, `"status": "original"`로 변경. 비율은 이미지에서 읽고 색은 흑백으로 바뀝니다. "TEMPORARY ASSET" 표기는 자동으로 사라집니다 |
| 제품 모델 | `models/y1.glb`, `data/product.json` | 아래 규격의 GLB로 교체. 실물 확인이 끝나면 `product.json`의 `notice`도 고칩니다 |
| 부품 설명과 출처 | `data/product.json` | `parts`의 `lines`와 `basis` |
| 연구 목록, 상태, 자료 | `data/research.json` | 상태는 `PLANNED`, `IN DEVELOPMENT`, `EXPERIMENTAL`, `VERIFIED` 중 하나 |
| GitHub, 연락처 | `data/site.json` | `null`이면 "NOT YET PUBLIC"으로 표시됩니다 |

모델 규격: 1 단위 = 100 mm, x 길이, y 위(방열판 쪽), z 앞(PCIe 단자 쪽). 원점은 XPU 패키지 중심의 PCB 윗면. 노드 이름은 `부품.재질`입니다. 부품은 `heatsink shroud bracket tim xpu hbm pcb connector backplate`, 재질은 `src/stage/card/Card.ts`의 `MATS`에 있습니다. 정점 색은 R = 차폐광, G = 모서리 마모, B = 임의값.

## 디자인 시스템

색, 글자 크기, 간격, 선 굵기는 Claude에 있는 YOINK Research 디자인 시스템에서 정합니다. `design/tokens.json`은 그 시스템의 `tokens.json` 사본이고, `scripts/design.ts`가 빌드할 때 이 파일을 CSS 변수와 3D 장면의 색으로 바꿉니다. 사이트 코드에는 값을 직접 적지 않습니다.

- **값을 바꿀 때:** 디자인 시스템에서 고친 뒤 새 `tokens.json`으로 `design/tokens.json`을 덮어쓰고 푸시합니다. 이 파일만 따로 고치면 두 곳이 어긋납니다.
- **CSS에서:** `var(--ink)`, `var(--fluid-margin)`, `font: var(--type-entry)`, `letter-spacing: var(--track-entry)`
- **장면에서:** `import { COLOR, GLSL } from 'virtual:design'`
- **바탕:** `data-theme="carbon"`, `data-theme="paper"`. `html.paper`도 Paper로 칩니다.
- `src/style.css`가 쓰는 토큰이 `design/tokens.json`에 없으면 빌드가 멈추고 배포되지 않습니다.
- **자동으로 따라가지 않는 것:** 글꼴 파일, 레터링 외곽선(`src/stage/type-data.json`), 카드와 다이의 재질, 정지 이미지(`public/stills`). 색을 바꾸면 정지 이미지는 `node assets-src/stills.mjs`로 다시 찍습니다.

## 임시 자료와 확인된 자료

| 항목 | 상태 |
|---|---|
| 카드 3D 모델 | 개념 모델. 외형 치수와 사양은 공개 자료 기준, 내부 배치는 실물과 대조하지 않음 |
| 다이와 기판 배선 | 창작. 실제 KL1 다이 사진이 아님 |
| 영수증 | 자리표시. 브리프에 있던 사실(품목, 수량, 총액 상한, 연도)만 적음 |
| 합산 성능 수치 | 공개된 카드당 사양 × 4. 측정값 아님 |
| 연구 항목 | `yoink`, `sovereign-megakernels` 저장소의 문서와 코드 기준 |

공개 자료: [Hot Chips 32 발표](https://hc32.hotchips.org/assets/program/conference/day2/HotChips2020_ML_Inference_Baidu_Kunlun_v5.pdf), [K200 분해 기사](https://www.chargerlab.com/teardown-of-the-baidu-kunlunxin-ai-accelerator-card-k200)

## 구조

```
design       디자인 시스템 토큰의 사본
src/app      화면 진행(show.ts), 페이지 레이어, 연구 인덱스, WebGL 없는 판(Print.tsx)
src/stage    렌더러(Stage.ts)와 장면(acts/)
src/audio    합성음. 기본 꺼짐
assets-src   Blender, 글꼴, 텍스처 생성 스크립트 (sh assets-src/build.sh)
```

모든 프레임은 스크롤 위치의 함수입니다. 되감아도 같은 그림이 나오고, 어느 지점이든 바로 그릴 수 있습니다. 그래서 GSAP 타임라인 대신 각 장면의 `update(p)`를 씁니다. 장면 안의 박자는 각 파일의 상수(`Y1_BEATS`, `NUMBERS`, `SUPPLY`, `DESK`)에서 조절합니다. 영수증 장면의 박자(`LEDGER`)와 전체 장면 길이(`LENGTH`)는 `src/stage/timing.ts`에 있습니다.

인스타그램 인앱 브라우저에서는 화면을 한 번 탭하면 당기는 연출이 이어집니다. 로딩 중에 누른 탭도 반영합니다. 기본 품질은 `low`이며 3D 로딩이 12초를 넘거나 탭 후 연출이 8초 안에 끝나지 않으면 정지 이미지로 본문을 엽니다. 다른 브라우저에서는 1.5초간 길게 누릅니다. 모든 브라우저에서 로딩 중 `SKIP INTRO`를 누르면 정지 이미지로 바로 넘어갑니다.

## 점검용 주소

| 주소 | 용도 |
|---|---|
| `#fps` | 프레임 시간과 현재 품질 단계 |
| `#bench` | 전체를 60초 동안 재생하고 장면별 프레임 시간 출력 |
| `?tier=low`, `mid`, `high` | 품질 단계 고정 |
| `?still` | 동작 줄이기 |
| `?nogl` | WebGL 없는 판 |

## 라이선스

Roboto Flex, Fragment Mono: SIL Open Font License 1.1 (`public/fonts/LICENSE-*.txt`).
