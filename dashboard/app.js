(function () {
  const data = window.SEONGDONG_DASHBOARD_DATA;
  if (!data || !Array.isArray(data.records)) {
    document.body.innerHTML = "<p style='padding:24px'>대시보드 데이터를 불러오지 못했습니다.</p>";
    return;
  }

  const GRID_STATS = {
    station_mean: 0.693, station_sd: 0.177,   // 역 점수
    road_mean: 0.765,    road_sd: 0.186,       // 대로변 점수
    store_mean: 0.045,   store_sd: 0.101,      // 상가밀도점수
    popup_mean: 0.0036,  popup_sd: 0.037,      // 팝업 점수
  };

  const state = {
    mode: "macro",
    selectedDong: data.records[0].dong,
    agentDong: data.records[0].dong,
    agentTopic: "risk_summary",
    selectedGrid: null,
  };

  const driverNameMap = {
    "인구(A)": "인구",
    "소비성향(B)": "소비성향",
    "회전율(C)": "회전율",
    "영업기간 역지표(D)": "영업기간 역지표",
    "프랜차이즈(E)": "프랜차이즈비율",
    "유동인구(F)": "유동인구",
    "팝업비율(G1)": "팝업비율",
    "팝업강도(G2)": "팝업강도",
  };

  const elements = {
    mapSvg: document.getElementById("mapSvg"),
    microOverlay: document.getElementById("microOverlay"),
    mapTitle: document.getElementById("mapTitle"),
    dongSelect: document.getElementById("dongSelect"),
    detailDong: document.getElementById("detailDong"),
    riskScore: document.getElementById("riskScore"),
    riskLevel: document.getElementById("riskLevel"),
    intensityScore: document.getElementById("intensityScore"),
    intensityLevel: document.getElementById("intensityLevel"),
    gaugeFill: document.getElementById("gaugeFill"),
    gaugePercent: document.getElementById("gaugePercent"),
    driversText: document.getElementById("driversText"),
    metricTable: document.getElementById("metricTable"),
    rankingList: document.getElementById("rankingList"),
    agentDongSelect: document.getElementById("agentDongSelect"),
    agentTopicSelect: document.getElementById("agentTopicSelect"),
    agentInput: document.getElementById("agentInput"),
    agentSendButton: document.getElementById("agentSendButton"),
    agentMessages: document.getElementById("agentMessages"),
    topDong: document.getElementById("topDong"),
    topDongMeta: document.getElementById("topDongMeta"),
    selectedSummaryTitle: document.getElementById("selectedSummaryTitle"),
    selectedSummaryMeta: document.getElementById("selectedSummaryMeta"),
    detailInterpretation: document.getElementById("detailInterpretation"),
    
    // New panels
    gridReportPanel: document.getElementById("gridReportPanel"),
    spatialInterpPanel: document.getElementById("spatialInterpPanel"),
    detailPanel: document.querySelector(".detail-panel"),
    rankingPanel: document.querySelector(".ranking-panel"),
  };

  // Map projection coordinates outer variables
  const width = 1000;
  const height = 860;
  const pad = 54;
  let scale;

  const bounds = getBounds(data.records);
  const scaleX = (width - pad * 2) / (bounds.maxX - bounds.minX);
  const scaleY = (height - pad * 2) / (bounds.maxY - bounds.minY);
  scale = Math.min(scaleX, scaleY);
  const projected = projectRecords(data.records, bounds);

  initControls();
  renderMap();
  renderRanking();
  updateHeaderStats();
  updateSelection(state.selectedDong);

  function relLevel(val, mean, sd) {
    if (val > mean + sd * 0.5) return 'high';   // 성동구 평균보다 높음
    if (val < mean - sd * 0.5) return 'low';    // 성동구 평균보다 낮음
    return 'avg';                                // 성동구 평균 수준
  }

  function classifySpatialType(grid) {
    const stationLvl = relLevel(grid.station_score, GRID_STATS.station_mean, GRID_STATS.station_sd);
    const roadLvl    = relLevel(grid.road_score, GRID_STATS.road_mean, GRID_STATS.road_sd);
    const storeLvl   = relLevel(grid.store_density_score, GRID_STATS.store_mean, GRID_STATS.store_sd);
    const popupLvl   = relLevel(grid.popup_score, GRID_STATS.popup_mean, GRID_STATS.popup_sd);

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

  function selectGridCell(grid) {
    state.selectedGrid = grid;

    // Highlight active cell on map
    elements.mapSvg.querySelectorAll(".grid-cell").forEach((n) => {
      n.classList.toggle("active", n.dataset.gridId == grid.id);
    });

    // Populate Selected Grid Report
    const riskLabel = grid.final_score > 0.554 ? "위험 (상)" : (grid.final_score >= 0.352 ? "주의 (중)" : "안전 (하)");
    elements.gridReportPanel.querySelector(".grid-report-content").innerHTML = `
      <div class="grid-report-grid">
        <div class="grid-report-card">
          <span>격자 위험도</span>
          <strong>${grid.final_score.toFixed(3)}</strong>
        </div>
        <div class="grid-report-card">
          <span>위험등급</span>
          <strong>${riskLabel}</strong>
        </div>
        <div class="grid-report-card">
          <span>인접역</span>
          <strong>${grid.station_name || "-"}</strong>
        </div>
        <div class="grid-report-card">
          <span>역 거리</span>
          <strong>${grid.station_distance.toFixed(0)}m</strong>
        </div>
        <div class="grid-report-card">
          <span>대로변 거리</span>
          <strong>${grid.road_distance.toFixed(0)}m</strong>
        </div>
        <div class="grid-report-card">
          <span>상가 수</span>
          <strong>${grid.store_count}개</strong>
        </div>
        <div class="grid-report-card">
          <span>역세권 접근성(Rsub)</span>
          <strong>${grid.station_score.toFixed(3)}</strong>
        </div>
        <div class="grid-report-card">
          <span>대로변 접근성(Rroad)</span>
          <strong>${grid.road_score.toFixed(3)}</strong>
        </div>
      </div>
    `;

    // Populate Spatial Interpretation
    const spatialType = classifySpatialType(grid);
    const stationLvl = relLevel(grid.station_score, GRID_STATS.station_mean, GRID_STATS.station_sd);
    const roadLvl    = relLevel(grid.road_score, GRID_STATS.road_mean, GRID_STATS.road_sd);
    const storeLvl   = relLevel(grid.store_density_score, GRID_STATS.store_mean, GRID_STATS.store_sd);

    const stationText = stationLvl === "high" ? "높고" : (stationLvl === "low" ? "낮고" : "비슷하고");
    const roadText    = roadLvl === "high" ? "높으며" : (roadLvl === "low" ? "낮으며" : "평균 수준이며");
    const storeText   = storeLvl === "high" ? "높습니다" : (storeLvl === "low" ? "낮습니다" : "평균 수준입니다");

    const stationLabelText = stationLvl === "high" ? "성동구 평균보다 높음" : (stationLvl === "low" ? "성동구 평균보다 낮음" : "성동구 평균 수준");
    const roadLabelText    = roadLvl === "high" ? "성동구 평균보다 높음" : (roadLvl === "low" ? "성동구 평균보다 낮음" : "성동구 평균 수준");
    const storeLabelText   = storeLvl === "high" ? "성동구 평균보다 높음" : (storeLvl === "low" ? "성동구 평균보다 낮음" : "성동구 평균 수준");

    const interpText = `이 격자는 성동구 평균 대비 역세권 접근성이 ${stationText}, 대로변 접근성이 ${roadText}, 상가 밀도는 ${storeText}. ${spatialType.desc}`;

    elements.spatialInterpPanel.querySelector(".spatial-interp-content").innerHTML = `
      <div class="spatial-badge ${spatialType.type}">${spatialType.label}</div>
      
      <div class="relative-bar-container">
        <div class="relative-bar-label">역세권 접근성</div>
        <div class="relative-bar-track">
          <div class="relative-bar-center-line"></div>
          <div class="relative-bar-dot level-${stationLvl}"></div>
        </div>
        <div class="relative-bar-leveltext status-${stationLvl}">${stationLabelText}</div>
      </div>

      <div class="relative-bar-container">
        <div class="relative-bar-label">대로변 접근성</div>
        <div class="relative-bar-track">
          <div class="relative-bar-center-line"></div>
          <div class="relative-bar-dot level-${roadLvl}"></div>
        </div>
        <div class="relative-bar-leveltext status-${roadLvl}">${roadLabelText}</div>
      </div>

      <div class="relative-bar-container">
        <div class="relative-bar-label">상가 밀도</div>
        <div class="relative-bar-track">
          <div class="relative-bar-center-line"></div>
          <div class="relative-bar-dot level-${storeLvl}"></div>
        </div>
        <div class="relative-bar-leveltext status-${storeLvl}">${storeLabelText}</div>
      </div>

      <div class="spatial-textbox">${interpText}</div>
    `;
  }

  function resetGridSelection() {
    state.selectedGrid = null;
    if (elements.gridReportPanel) {
      elements.gridReportPanel.querySelector(".grid-report-content").innerHTML = `
        <p class="placeholder-text">지도에서 격자를 클릭하면 상세 분석이 표시됩니다.</p>
      `;
    }
    if (elements.spatialInterpPanel) {
      elements.spatialInterpPanel.querySelector(".spatial-interp-content").innerHTML = `
        <p class="placeholder-text">지도에서 격자를 클릭하면 상세 분석이 표시됩니다.</p>
      `;
    }
  }

  function initControls() {
    projected.forEach((record) => {
      const option = document.createElement("option");
      option.value = record.dong;
      option.textContent = record.dong;
      elements.dongSelect.appendChild(option);

      const agentOption = document.createElement("option");
      agentOption.value = record.dong;
      agentOption.textContent = record.dong;
      elements.agentDongSelect.appendChild(agentOption);
    });

    elements.dongSelect.value = state.selectedDong;
    elements.agentDongSelect.value = state.agentDong;
    elements.dongSelect.addEventListener("change", (event) => {
      updateSelection(event.target.value);
    });
    elements.agentDongSelect.addEventListener("change", (event) => {
      state.agentDong = event.target.value;
      seedAgentConversation();
    });
    elements.agentTopicSelect.addEventListener("change", (event) => {
      state.agentTopic = event.target.value;
      seedAgentConversation();
    });

    document.querySelectorAll(".mode-button").forEach((button) => {
      button.addEventListener("click", () => {
        document.querySelectorAll(".mode-button").forEach((item) => item.classList.remove("active"));
        button.classList.add("active");
        state.mode = button.dataset.mode;
        renderMode();
      });
    });

    const rankingHead = document.querySelector(".ranking-panel .panel-head");
    rankingHead.addEventListener("click", () => {
      if (state.mode === "micro") {
        elements.rankingPanel.classList.toggle("collapsed");
        updateRankingAccordionUI();
      }
    });

    elements.agentSendButton.addEventListener("click", handleAgentSend);
    elements.agentInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        handleAgentSend();
      }
    });

    seedAgentConversation();
  }

  function updateRankingAccordionUI() {
    const h3 = elements.rankingPanel.querySelector("h3");
    if (state.mode === "micro") {
      const isCollapsed = elements.rankingPanel.classList.contains("collapsed");
      h3.innerHTML = isCollapsed
        ? '<span class="accordion-arrow">▶</span> 행정동 위험도 TOP10 (참고용)'
        : '<span class="accordion-arrow">▼</span> 행정동 위험도 TOP10 (참고용)';
      
      const list = document.getElementById("rankingList");
      if (isCollapsed) {
        list.style.display = "none";
      } else {
        list.style.display = "grid";
      }
    } else {
      h3.innerHTML = "위험도 상위 지역";
      document.getElementById("rankingList").style.display = "grid";
    }
  }

  function colorForGridScore(score) {
    if (score > 0.554) return "#bb3f2a";
    if (score >= 0.352) return "#d88c1f";
    return "#2f7a54";
  }

  function renderGrids() {
    elements.mapSvg.querySelectorAll(".grid-cell").forEach(n => n.remove());

    if (state.mode !== "micro") return;
    if (!window.SEONGDONG_GRID_DATA || !Array.isArray(window.SEONGDONG_GRID_DATA)) return;

    const filteredGrids = window.SEONGDONG_GRID_DATA.filter(g => g.dong === state.selectedDong);

    filteredGrids.forEach((grid) => {
      const pt1 = projectPoint(grid.bounds[0][1], grid.bounds[0][0], bounds, scale, width, height, pad);
      const pt2 = projectPoint(grid.bounds[1][1], grid.bounds[0][0], bounds, scale, width, height, pad);
      const pt3 = projectPoint(grid.bounds[1][1], grid.bounds[1][0], bounds, scale, width, height, pad);
      const pt4 = projectPoint(grid.bounds[0][1], grid.bounds[1][0], bounds, scale, width, height, pad);

      const pointsAttr = `${pt1[0]},${pt1[1]} ${pt2[0]},${pt2[1]} ${pt3[0]},${pt3[1]} ${pt4[0]},${pt4[1]}`;

      const polygon = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
      polygon.setAttribute("points", pointsAttr);
      polygon.setAttribute("class", "grid-cell");
      polygon.setAttribute("fill", colorForGridScore(grid.final_score));
      if (state.selectedGrid && state.selectedGrid.id === grid.id) {
        polygon.classList.add("active");
      }
      polygon.dataset.gridId = grid.id;
      polygon.addEventListener("click", (e) => {
        e.stopPropagation();
        selectGridCell(grid);
      });
      elements.mapSvg.appendChild(polygon);
    });
  }

  function renderMap() {
    elements.mapSvg.innerHTML = "";
    projected.forEach((record) => {
      record.paths.forEach((pathData) => {
        const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
        path.setAttribute("d", pathData);
        path.setAttribute("fill", colorForLevel(record.risk_level));
        path.setAttribute("class", "district");
        path.dataset.dong = record.dong;
        path.addEventListener("click", () => updateSelection(record.dong));
        elements.mapSvg.appendChild(path);
      });

      const ring = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      ring.setAttribute("cx", record.screenCentroid[0]);
      ring.setAttribute("cy", record.screenCentroid[1]);
      ring.setAttribute("r", state.mode === "micro" ? "16" : "0");
      ring.setAttribute("class", "marker-ring");
      ring.dataset.markerRing = record.dong;
      elements.mapSvg.appendChild(ring);

      const marker = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      marker.setAttribute("cx", record.screenCentroid[0]);
      marker.setAttribute("cy", record.screenCentroid[1]);
      marker.setAttribute("r", state.mode === "micro" ? "6" : "0");
      marker.setAttribute("class", "marker");
      marker.dataset.marker = record.dong;
      marker.addEventListener("click", () => updateSelection(record.dong));
      elements.mapSvg.appendChild(marker);

      const label = document.createElementNS("http://www.w3.org/2000/svg", "text");
      label.setAttribute("x", record.screenCentroid[0]);
      label.setAttribute("y", record.screenCentroid[1] - 12);
      label.setAttribute("class", "district-label");
      label.textContent = record.dong;
      elements.mapSvg.appendChild(label);

      const score = document.createElementNS("http://www.w3.org/2000/svg", "text");
      score.setAttribute("x", record.screenCentroid[0]);
      score.setAttribute("y", record.screenCentroid[1] + 10);
      score.setAttribute("class", "district-score");
      score.textContent = record.risk_score.toFixed(1);
      elements.mapSvg.appendChild(score);
    });

    renderMode();
  }

  function renderMode() {
    const micro = state.mode === "micro";
    elements.mapTitle.textContent = micro
      ? "미시 모드: 선택 구역의 세부 지표와 대응 가이드"
      : "거시 모드: 성동구 전체 위험 분포";

    elements.mapSvg.querySelectorAll("[data-marker]").forEach((node) => {
      node.setAttribute("r", micro ? "6" : "0");
    });
    elements.mapSvg.querySelectorAll("[data-marker-ring]").forEach((node) => {
      node.setAttribute("r", micro ? "16" : "0");
    });

    const macroGuide = document.querySelector(".guide-card.macro");
    const microGuide = document.querySelector(".guide-card.micro");
    if (macroGuide && microGuide) {
      macroGuide.classList.toggle("active", !micro);
      microGuide.classList.toggle("active", micro);
    }

    if (micro) {
      elements.microOverlay.classList.remove("hidden");
      updateMicroOverlay();
      
      elements.detailPanel.style.display = "none";
      elements.gridReportPanel.style.display = "block";
      elements.spatialInterpPanel.style.display = "block";
      elements.rankingPanel.classList.add("accordion-active");
      elements.rankingPanel.classList.add("collapsed");
    } else {
      elements.microOverlay.classList.add("hidden");
      elements.microOverlay.innerHTML = "";

      elements.detailPanel.style.display = "block";
      elements.gridReportPanel.style.display = "none";
      elements.spatialInterpPanel.style.display = "none";
      elements.rankingPanel.classList.remove("accordion-active");
      elements.rankingPanel.classList.remove("collapsed");
    }

    updateRankingAccordionUI();
    resetGridSelection();
    renderGrids();
  }

  function updateSelection(dong) {
    state.selectedDong = dong;
    elements.dongSelect.value = dong;
    const record = projected.find((item) => item.dong === dong);
    if (!record) return;

    elements.mapSvg.querySelectorAll(".district").forEach((node) => {
      node.classList.toggle("active", node.dataset.dong === dong);
    });

    elements.detailDong.textContent = record.dong;
    elements.riskScore.textContent = record.risk_score.toFixed(1);
    elements.riskLevel.textContent = `위험등급 ${record.risk_level}`;
    elements.intensityScore.textContent = record.intensity_score.toFixed(1);
    elements.intensityLevel.textContent = `보조강도 ${record.intensity_level}`;
    elements.gaugeFill.style.width = `${record.risk_score}%`;
    elements.gaugePercent.textContent = `${record.risk_percentile ? (record.risk_percentile * 100).toFixed(1) : "0.0"} pct`;
    elements.driversText.textContent = formatDrivers(record.top2_drivers);
    elements.detailInterpretation.textContent = formatInterpretation(record.interpretation);
    elements.selectedSummaryTitle.textContent = `${record.dong} · ${record.risk_level}`;
    elements.selectedSummaryMeta.textContent = `${formatDrivers(record.top2_drivers)} 영향이 크게 반영됨`;
    if (state.agentDong === dong) seedAgentConversation();
    renderMetrics(record);
    
    if (state.mode === "micro") {
      updateMicroOverlay();
      resetGridSelection();
      renderGrids();
    }
  }

  function updateMicroOverlay() {
    const record = projected.find((item) => item.dong === state.selectedDong);
    const drivers = formatDrivers(record.top2_drivers);
    elements.microOverlay.innerHTML = `
      <div class="micro-card">
        <div class="section-label">Micro Focus</div>
        <strong>${record.dong}</strong>
        <p>위험도 ${record.risk_score.toFixed(1)}점 · 보조강도 ${record.intensity_score.toFixed(1)}점</p>
        <p>핵심 요인: ${drivers}</p>
        <p>${formatInterpretation(record.interpretation)}</p>
      </div>
    `;
  }


  function seedAgentConversation() {
    const record = getAgentRecord();
    const topicLabel = getTopicLabel(state.agentTopic);
    const opening = buildScopedResponse(record, state.agentTopic, "현재 상태 요약");
    elements.agentMessages.innerHTML = "";
    appendMessage(
      "assistant",
      `${record.dong} 지역의 ${topicLabel} 상담을 시작합니다. 이 대화는 선택된 지역의 점수와 지표를 중심으로만 안내합니다.`
    );
    appendMessage("assistant", opening);
  }

  function handleAgentSend() {
    const question = elements.agentInput.value.trim();
    if (!question) return;
    const record = getAgentRecord();
    appendMessage("user", question);
    appendMessage("assistant", buildScopedResponse(record, state.agentTopic, question));
    elements.agentInput.value = "";
  }

  function formatDrivers(text) {
    return String(text)
      .split(",")
      .map((item) => item.trim())
      .map((item) => driverNameMap[item] || item)
      .join(", ");
  }

  function formatInterpretation(text) {
    return String(text)
      .replaceAll("유동인구(F)", "유동인구")
      .replaceAll("프랜차이즈(E)", "프랜차이즈비율")
      .replaceAll("인구(A)", "인구")
      .replaceAll("소비성향(B)", "소비성향")
      .replaceAll("회전율(C)", "회전율")
      .replaceAll("영업기간 역지표(D)", "영업기간 역지표")
      .replaceAll("팝업비율(G1)", "팝업비율")
      .replaceAll("팝업강도(G2)", "팝업강도");
  }

  function getAgentRecord() {
    return projected.find((item) => item.dong === state.agentDong) || projected[0];
  }

  function getTopicLabel(topic) {
    const labels = {
      risk_summary: "위험도 해석",
      store_strategy: "점포 운영 전략",
      policy_support: "정책·지원 안내",
      monitoring: "추적 지표 제안",
    };
    return labels[topic] || "상담";
  }

  function appendMessage(role, text) {
    const bubble = document.createElement("div");
    bubble.className = `chat-bubble ${role}`;
    bubble.innerHTML = `<small>${role === "user" ? "사용자" : "상담 에이전트"}</small><div>${text}</div>`;
    elements.agentMessages.appendChild(bubble);
    elements.agentMessages.scrollTop = elements.agentMessages.scrollHeight;
  }

  function buildScopedResponse(record, topic, question) {
    const drivers = formatDrivers(record.top2_drivers);
    const intro = `${record.dong}은 위험도 ${record.risk_score.toFixed(1)}점, 위험등급 ${record.risk_level}, 보조 강도 ${record.intensity_score.toFixed(1)}점입니다.`;

    if (topic === "risk_summary") {
      return `${intro} 핵심 영향 요인은 ${drivers}입니다. 현재 질문에 대해서는 이 지역의 상대 위험 신호와 지표 흐름 중심으로 해석하는 것이 적절합니다. ${formatInterpretation(record.interpretation)}`;
    }

    if (topic === "store_strategy") {
      const strategy =
        record.risk_level === "상"
          ? "단기 매출보다 임대료 변동, 유사 업종 증가, 고객층 변화에 먼저 대응하는 전략이 필요합니다."
          : record.risk_level === "중"
            ? "고정 고객 유지와 업종 차별화, 인접 고위험 지역의 확산 흐름 점검을 병행하는 편이 좋습니다."
            : "급격한 대응보다 분기별 추세 모니터링과 상권 변화 기록을 쌓는 접근이 더 적절합니다.";
      return `${intro} 점포 운영 관점에서는 ${drivers}가 먼저 보입니다. ${strategy} 질문한 내용 "${question}"도 같은 범위에서 보면 지역 특성에 맞춘 보수적 대응이 유효합니다.`;
    }

    if (topic === "policy_support") {
      const support =
        record.intensity_level === "상"
          ? "임대차 상담, 소상공인 컨설팅, 경영 안정 자금 같은 지원 연결 우선순위를 높게 보는 편이 자연스럽습니다."
          : "정책 지원은 즉시 실행형보다 정보 수집형, 상담형 프로그램부터 연결하는 흐름이 무난합니다.";
      return `${intro} 정책·지원 관점에서 가장 먼저 볼 포인트는 ${drivers}입니다. ${support} 지금 단계에서는 선택된 지역 데이터 기준 안내만 제공하고, 세부 제도명은 추후 검증 데이터와 연결하는 구성이 안전합니다.`;
    }

    const monitor =
      record.risk_level === "상"
        ? "회전율, 유동인구, 프랜차이즈비율, 팝업 흐름을 월 또는 분기 단위로 강하게 추적하는 편이 좋습니다."
        : "현재 등급에서는 핵심 기여 변수와 인접 동의 변화 방향을 함께 추적하면 충분합니다.";
    return `${intro} 추적 지표 제안 기준으로는 ${drivers}가 우선입니다. ${monitor} 사용자가 원하는 정보가 더 구체적이면 같은 지역과 분야 범위 안에서 질문을 이어갈 수 있습니다.`;
  }

  function getBounds(records) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    records.forEach((record) => {
      walkCoords(record.geometry.coordinates, (x, y) => {
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
      });
    });

    return { minX, minY, maxX, maxY };
  }

  function projectRecords(records, bounds) {
    const width = 1000;
    const height = 860;
    const pad = 54;
    const scaleX = (width - pad * 2) / (bounds.maxX - bounds.minX);
    const scaleY = (height - pad * 2) / (bounds.maxY - bounds.minY);
    const scale = Math.min(scaleX, scaleY);

    return records.map((record) => {
      const paths = geometryToPaths(record.geometry, bounds, scale, width, height, pad);
      const centroid = projectPoint(record.centroid[0], record.centroid[1], bounds, scale, width, height, pad);
      return { ...record, paths, screenCentroid: centroid };
    });
  }

  function geometryToPaths(geometry, bounds, scale, width, height, pad) {
    if (geometry.type === "Polygon") {
      return [ringToPath(geometry.coordinates[0], bounds, scale, width, height, pad)];
    }
    if (geometry.type === "MultiPolygon") {
      return geometry.coordinates.map((polygon) => ringToPath(polygon[0], bounds, scale, width, height, pad));
    }
    return [];
  }

  function ringToPath(ring, bounds, scale, width, height, pad) {
    return ring
      .map((point, index) => {
        const [x, y] = projectPoint(point[0], point[1], bounds, scale, width, height, pad);
        return `${index === 0 ? "M" : "L"}${x.toFixed(2)},${y.toFixed(2)}`;
      })
      .join(" ") + " Z";
  }

  function projectPoint(x, y, bounds, scale, width, height, pad) {
    const px = pad + (x - bounds.minX) * scale;
    const py = height - pad - (y - bounds.minY) * scale;
    return [px, py];
  }

  function walkCoords(coords, fn) {
    if (typeof coords[0] === "number") {
      fn(coords[0], coords[1]);
      return;
    }
    coords.forEach((item) => walkCoords(item, fn));
  }

  function colorForLevel(level) {
    if (level === "상") return "#bb3f2a";
    if (level === "중") return "#d88c1f";
    return "#2f7a54";
  }
})();
