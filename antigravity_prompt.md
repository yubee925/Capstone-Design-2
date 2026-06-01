# Antigravity IDE 개발 지시문
# 성동구 젠트리피케이션 대시보드 UI/해석 기능 개선

---

## 프로젝트 구조 (현재 상태)

수정 대상 파일:
- `dashboard/index.html` — 메인 HTML 구조
- `dashboard/app.js` — 436줄, 모드 전환 / 지도 / 에이전트 로직 전체
- `dashboard/styles.css` — 스타일

참조 데이터:
- `seongdong_grid_final.csv` — 격자 단위 공간 데이터 (인코딩: cp949)
  - 컬럼: id, left, top, right, bottom, row_index, col_index,
          상가수, 역명, 역 거리, 대로변, 대로변 거리, 일수_sum,
          상가밀도점수, 팝업 점수, 역 점수, 대로변 점수, 최종지수
  - 성동구 전체 격자 수: 1,833개
  - 주요 변수 평균값 (상대 비교 기준으로 사용):
    - 역 점수 평균: 0.693, 표준편차: 0.177
    - 대로변 점수 평균: 0.765, 표준편차: 0.186
    - 상가밀도점수 평균: 0.045, 표준편차: 0.101
    - 팝업 점수 평균: 0.0036, 표준편차: 0.037
    - 상가수 평균: 8.3개, 표준편차: 18.7개
    - 최종지수 평균: 0.453, 표준편차: 0.101

---

## 현재 코드 상태 요약

### index.html 현재 구조
- `.hero-controls` 안에 모드 토글 버튼 2개 (거시 모드 / 미시 모드)
- `.sidebar` 안에 3개 패널이 항상 함께 표시됨:
  - `.detail-panel` — 선택 행정동 점수/게이지/기여변수 (두 모드 공통)
  - `.agent-panel` — LLM Agent 채팅
  - `.ranking-panel` — 위험도 상위 지역 ranking (두 모드 공통, 숨김 처리 없음)
- `.map-footer` 안에 `.stat-card` 3개: 최고 위험도 / 선택 지역 요약 / 전조 해석

### app.js 현재 상태
- `state.mode`로 'macro'/'micro' 관리
- `renderMode()` 함수가 모드 전환 처리: 지도 마커 표시/숨김, microOverlay 표시
- `updateSelection(dong)` — 행정동 선택 시 detail-panel 업데이트
- `renderRanking()` — ranking-panel을 채우는 함수 (모드 구분 없이 항상 실행)
- 미시 모드는 현재 microOverlay(작은 팝업 카드)만 추가로 표시됨
- **격자 단위 선택 기능 없음** (미시 모드에서도 행정동 단위만 선택 가능)

---

## 개선 요청사항

### [1] 모드 안내 카드 추가 (index.html + styles.css)

`.hero-controls`의 모드 토글 버튼 바로 아래에 `.mode-guide` 영역을 추가하세요.
두 개의 카드를 가로로 배치하며, 활성 모드 카드는 강조, 비활성 카드는 흐리게 처리하세요.
모드 전환 시 app.js의 `renderMode()`에서 활성/비활성 클래스를 토글하세요.

카드 내용:
```
[거시적 모드 카드] — 왼쪽 테두리 색: 기존 accent 컬러
  제목: 거시적 모드
  항목:
  - 어느 행정동이 상대적으로 위험한가?
  - 성동구 전체 행정동의 위험도를 비교
  - 위험도 상위 지역과 주요 위험 요인 파악

[미시적 모드 카드] — 왼쪽 테두리 색: 보조 컬러 (예: #00bcd4)
  제목: 미시적 모드
  항목:
  - 행정동 내부의 어느 지점에 위험 신호가 집중되는가?
  - 100m 격자 단위의 세부 위험 분포 확인
  - 공간 특성과 위험 집중 지점 분석
```


### [2] 미시적 모드 사이드바 레이아웃 변경 (index.html + app.js)

미시 모드일 때 사이드바 패널 순서를 다음으로 변경하세요:
1. 선택 격자 리포트 (신규 추가, id="gridReportPanel")
2. 공간 유형 & 공간 특성 해석 (신규 추가, id="spatialInterpPanel")
3. AI Agent
4. 행정동 위험도 TOP10 (Accordion으로 접힌 상태 기본값)

거시 모드일 때 사이드바 패널 순서:
1. 선택 지역 분석 (기존 detail-panel, 제목 "선택 지역 요약" → "선택 지역 분석"으로 변경)
2. AI Agent
3. 위험도 상위 지역 TOP10 (기존 ranking-panel, 항상 표시)

구현 방법: 모드 전환 시 `renderMode()`에서 각 패널의 `style.display` 또는 CSS 클래스로 제어하세요.


### [3] 행정동 위험도 TOP10 처리 (app.js + index.html)

기존 `.ranking-panel`을 다음과 같이 처리하세요:
- 거시 모드: 현재처럼 항상 표시
- 미시 모드: Accordion 처리 (기본값: 닫힘)

Accordion 구현:
- `.ranking-panel`의 헤더(`panel-head`)를 클릭하면 목록이 펼쳐지고 닫히도록 구현
- 헤더에 "▶ 행정동 위험도 TOP10 (참고용)" 텍스트와 화살표 아이콘 추가
- 미시 모드 진입 시 항상 닫힌 상태로 초기화


### [4] 선택 격자 리포트 카드 (index.html + app.js + styles.css)

`id="gridReportPanel"`인 새 패널을 추가하고, 미시 모드에서만 표시하세요.

격자가 선택되기 전: "지도에서 격자를 클릭하면 상세 분석이 표시됩니다." 안내 문구 표시

격자 선택 후 표시할 정보 (2열 그리드 카드 형태):
```
격자 위험도    | 위험등급
인접역         | 역 거리
대로변 거리    | 상가 수
역세권 접근성(역 점수)  | 대로변 접근성(대로변 점수)
```

데이터 매핑 (seongdong_grid_final.csv 컬럼 기준):
- 격자 위험도 → `최종지수` (소수 3자리)
- 위험등급 → 최종지수 기준 상대 분류 (하단 [등급 기준] 참조)
- 인접역 → `역명`
- 역 거리 → `역 거리` (m 단위, 소수점 0자리)
- 대로변 거리 → `대로변 거리` (m 단위, 소수점 0자리)
- 상가 수 → `상가수` (개)
- 역세권 접근성(Rsub) → `역 점수` (소수 3자리)
- 대로변 접근성(Rroad) → `대로변 점수` (소수 3자리)

[등급 기준] 최종지수 기준 상대 분류 (성동구 전체 분포 기준):
- 최종지수 > 0.554 (평균 + 1σ) → "위험 (상)"
- 0.352 ~ 0.554 (평균 ± 1σ) → "주의 (중)"
- 최종지수 < 0.352 (평균 - 1σ) → "안전 (하)"


### [5] 공간 특성 해석 — 상대 비교 방식 (app.js)

**절대 기준값을 사용하지 마세요.** 아래 성동구 전체 격자 통계를 상수로 정의하여 사용하세요:

```javascript
const GRID_STATS = {
  station_mean: 0.693, station_sd: 0.177,   // 역 점수
  road_mean: 0.765,    road_sd: 0.186,       // 대로변 점수
  store_mean: 0.045,   store_sd: 0.101,      // 상가밀도점수
  popup_mean: 0.0036,  popup_sd: 0.037,      // 팝업 점수
};
```

상대 수준 판단 함수:
```javascript
function relLevel(val, mean, sd) {
  if (val > mean + sd * 0.5) return 'high';   // 성동구 평균보다 높음
  if (val < mean - sd * 0.5) return 'low';    // 성동구 평균보다 낮음
  return 'avg';                                // 성동구 평균 수준
}
```

표시 텍스트:
- 'high' → "성동구 평균보다 높음"
- 'avg'  → "성동구 평균 수준"
- 'low'  → "성동구 평균보다 낮음"

각 변수마다 라벨 + 상대 수준 텍스트 + 시각적 바(avg 위치에 기준선 표시)를 렌더링하세요.


### [6] 공간 유형 자동 분류 (app.js)

아래 함수를 app.js에 추가하세요. GRID_STATS 기반 상대 수준으로만 판단합니다.

```javascript
function classifySpatialType(grid) {
  const stationLvl = relLevel(grid['역 점수'], GRID_STATS.station_mean, GRID_STATS.station_sd);
  const roadLvl    = relLevel(grid['대로변 점수'], GRID_STATS.road_mean, GRID_STATS.road_sd);
  const storeLvl   = relLevel(grid['상가밀도점수'], GRID_STATS.store_mean, GRID_STATS.store_sd);
  const popupLvl   = relLevel(grid['팝업 점수'], GRID_STATS.popup_mean, GRID_STATS.popup_sd);

  // 우선순위: 트렌드 소비 > 상권 밀집 > 상권 확장 가능 > 생활권 기반 > 저활성
  if (popupLvl === 'high' && storeLvl === 'high') return {
    type: 'trend',
    label: '트렌드 소비 집중 지역',
    desc: '팝업스토어와 소비 활동이 집중되는 지역으로 트렌드 변화가 빠르게 나타나는 공간입니다.'
  };
  if (storeLvl === 'high' && stationLvl === 'high' && roadLvl === 'high') return {
    type: 'dense',
    label: '상권 밀집 지역',
    desc: '상업시설이 집중되어 있으며 접근성이 우수한 지역입니다. 상권 변화가 빠르게 나타날 가능성이 있습니다.'
  };
  if ((stationLvl === 'high' || roadLvl === 'high') && storeLvl === 'low') return {
    type: 'expand',
    label: '상권 확장 가능 지역',
    desc: '현재 상업시설 밀도는 높지 않지만 향후 상권이 확장될 가능성이 있는 지역입니다.'
  };
  if (storeLvl === 'high' && stationLvl !== 'high' && roadLvl !== 'high') return {
    type: 'local',
    label: '생활권 기반 상권 지역',
    desc: '주변 생활권 수요를 기반으로 형성된 상권 특성을 보이는 지역입니다.'
  };
  return {
    type: 'low',
    label: '저활성 지역',
    desc: '현재 기준으로는 상권 변화 압력이 상대적으로 낮은 지역입니다.'
  };
}
```


### [7] 공간 특성 해석 영역 렌더링 (app.js + index.html)

`id="spatialInterpPanel"` 패널 안에 격자 선택 시 다음을 렌더링하세요:

```
[공간 유형 배지]  예: "상권 밀집 지역"  (유형별로 다른 컬러 배지)

[상대 비교 바 3개]
  역세권 접근성    ────●────|─────    성동구 평균보다 높음
  대로변 접근성    ───────|──●──      성동구 평균 수준
  상가 밀도        ──────|──────●     성동구 평균보다 낮음

[공간 특성 해석 텍스트 박스]
  이 격자는 성동구 평균 대비 역세권 접근성이 [높고/낮고/비슷하고],
  대로변 접근성이 [높으며/낮으며/평균 수준이며],
  상가 밀도는 [높습니다/낮습니다/평균 수준입니다].
  [공간 유형 설명]
```

해석 텍스트는 변수 수준을 조합해 자동 생성하세요. 수작업 입력 금지.


### [8] AI Agent 역할 안내 텍스트 수정 (index.html)

`.agent-panel`의 `.agent-intro` 문단을 다음으로 교체하세요:

```
AI Agent는 대시보드에서 산출된 행정동 위험도와 선택 격자의 공간 특성을 바탕으로
위험 원인과 대응 방향을 설명하는 해석 보조 인터페이스입니다.
위험도를 새로 계산하지 않으며, 이미 분석된 결과를 맥락에 맞게 풀어 설명합니다.
상담 지역과 도움 분야를 선택한 뒤 질문하세요.
```

이 문구를 시각적으로 구분되는 info-box(회색 배경, 왼쪽 테두리 강조) 형태로 표시하세요.


### [9] 거시 모드 선택 지역 분석 개선 (index.html + app.js)

1. `.map-footer` 안의 `stat-card`에서 "선택 지역 요약" 텍스트를 "선택 지역 분석"으로 변경
2. `.detail-panel` 제목(panel-head > h3)도 "선택 지역 분석"으로 변경
3. `.detail-panel` 안에 다음 3개 영역이 명확하게 구분되도록 재구성:
   - **위험도**: 위험도 점수 + 위험등급 (기존 score-grid 유지)
   - **주요 위험 요인**: 기존 `driversText` + `metricTable` 바 차트
   - **지역 해석**: 기존 `detailInterpretation` 텍스트를 강조 박스 형태로 감싸기
     (배경색 살짝 다른 박스, 왼쪽 accent 테두리 라인)

---

## 주의사항

- 기존 `window.SEONGDONG_DASHBOARD_DATA` 구조와 `projected` 배열은 변경하지 마세요.
- `seongdong_grid_final.csv`의 격자 데이터는 현재 app.js에 로드되어 있지 않습니다.
  미시 모드 격자 클릭 기능을 구현하려면 별도의 `dashboard_grid_data.js` 파일을 생성하거나
  fetch로 CSV를 로드하는 방식을 선택하세요. CSV 인코딩은 cp949입니다.
- 모든 상대 비교는 위에 정의된 `GRID_STATS` 상수만 사용하세요. 절대 기준값(예: 역 300m 이내 등) 사용 금지.
- 기존 styles.css의 색상 변수와 폰트 스타일을 최대한 재사용하세요.
