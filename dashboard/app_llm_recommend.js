(function () {
  const data = window.SEONGDONG_DASHBOARD_DATA;
  const microMapData = window.SEONGDONG_MICRO_MAP_DATA;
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
    selectedMicroCell: null,
    agentDong: data.records[0].dong,
    agentTopic: "risk_summary",
    agentMode: "guided",
    agentHistory: {
      guided: [],
      free: [],
    },
  };

  const driverNameMap = {
    "인구(A)": "인구",
    "소비성향(B)": "소비성향 비율",
    "회전율(C)": "회전율",
    "영업기간 역지표(D)": "영업기간 역지표",
    "프랜차이즈(E)": "프랜차이즈비율",
    "유동인구(F)": "유동인구",
    "팝업비율(G1)": "팝업비율",
    "팝업강도(G2)": "팝업강도",
  };

  const INTENSITY_PROMINENCE_MIN = 0.65;
  const INTENSITY_GAP_MIN = 0.08;

  const elements = {
    mapSvg: document.getElementById("mapSvg"),
    macroMapContainer: document.getElementById("macroMapContainer"),
    microGridContainer: document.getElementById("microGridContainer"),
    microLeafletMap: document.getElementById("microLeafletMap"),
    mapTitle: document.getElementById("mapTitle"),
    mapDescription: document.getElementById("mapDescription"),
    dongSelect: document.getElementById("dongSelect"),
    detailDong: document.getElementById("detailDong"),
    riskScoreGrade: document.getElementById("riskScoreGrade"),
    riskScoreVal: document.getElementById("riskScoreVal"),
    intensityScoreGrade: document.getElementById("intensityScoreGrade"),
    intensityScoreVal: document.getElementById("intensityScoreVal"),
    whyRiskyList: document.getElementById("whyRiskyList"),
    microMetricGuide: document.getElementById("microMetricGuide"),
    microSelectedPanel: document.getElementById("microSelectedPanel"),
    microCellTitle: document.getElementById("microCellTitle"),
    microRiskBadge: document.getElementById("microRiskBadge"),
    microRiskSummary: document.getElementById("microRiskSummary"),
    microStationName: document.getElementById("microStationName"),
    microStationDistance: document.getElementById("microStationDistance"),
    microRoadDistance: document.getElementById("microRoadDistance"),
    microStoreCount: document.getElementById("microStoreCount"),
    microScoreChart: document.getElementById("microScoreChart"),
    
    // New spatial interpretation elements
    microSpatialBadge: document.getElementById("microSpatialBadge"),
    subwayTrackDot: document.getElementById("subwayTrackDot"),
    subwayLevelVal: document.getElementById("subwayLevelVal"),
    roadTrackDot: document.getElementById("roadTrackDot"),
    roadLevelVal: document.getElementById("roadLevelVal"),
    storeTrackDot: document.getElementById("storeTrackDot"),
    storeLevelVal: document.getElementById("storeLevelVal"),
    
    // Redesigned visual cards
    microCurrentFeatures: document.getElementById("microCurrentFeatures"),
    microExpectedChanges: document.getElementById("microExpectedChanges"),
    microUsageStrategy: document.getElementById("microUsageStrategy"),

    // New layout elements for Micro Mode UI Restructuring
    layout: document.querySelector(".layout"),
    agentPanel: document.getElementById("agentPanel"),
    sidebarAgentContainer: document.getElementById("sidebarAgentContainer"),
    microAgentContainer: document.getElementById("microAgentContainer"),
    microBottomLayout: document.getElementById("microBottomLayout"),
    agentDongSelectWrap: document.getElementById("agentDongSelectWrap"),
    microSelectionInfo: document.getElementById("microSelectionInfo"),
    microSelectionText: document.getElementById("microSelectionText"),
    microRiskScoreVal: document.getElementById("microRiskScoreVal"),
    microIntensityScoreVal: document.getElementById("microIntensityScoreVal"),
    mapFooter: document.querySelector(".map-footer"),
    mapSubtitle: document.getElementById("mapSubtitle"),
    agentTitle: document.getElementById("agentTitle"),
    agentIntro: document.getElementById("agentIntro"),

    // Ranking panel accordion elements
    rankingPanel: document.getElementById("rankingPanel"),
    rankingPanelHead: document.getElementById("rankingPanelHead"),
    rankingAccordionArrow: document.getElementById("rankingAccordionArrow"),

    metricTable: document.getElementById("metricTable"),
    rankingList: document.getElementById("rankingList"),
    agentStatusCard: document.getElementById("agentStatusCard"),
    agentStatusBadge: document.getElementById("agentStatusBadge"),
    agentStatusDetail: document.getElementById("agentStatusDetail"),
    agentDongSelect: document.getElementById("agentDongSelect"),
    agentTopicSelect: document.getElementById("agentTopicSelect"),
    agentInput: document.getElementById("agentInput"),
    agentSendButton: document.getElementById("agentSendButton"),
    agentMessages: document.getElementById("agentMessages"),
    recommendGrid: document.getElementById("recommendGrid"),
    topDong: document.getElementById("topDong"),
    topDongMeta: document.getElementById("topDongMeta"),
    selectedSummaryTitle: document.getElementById("selectedSummaryTitle"),
    selectedSummaryMeta: document.getElementById("selectedSummaryMeta"),
    gaugeFill: document.getElementById("gaugeFill"),
    gaugePercent: document.getElementById("gaugePercent"),
    whatItMeansText: document.getElementById("whatItMeansText"),
    policyImplicationsList: document.getElementById("policyImplicationsList"),
  };

  const bounds = getBounds(data.records);
  const projected = projectRecords(data.records, bounds);
  let microMap = null;
  let microMapReady = false;
  let activeMicroCell = null;
  let guidedRequestInFlight = false;

  function relLevel(val, mean, sd) {
    if (val > mean + sd * 0.5) return 'high';
    if (val < mean - sd * 0.5) return 'low';
    return 'avg';
  }

  function levelLabel(lvl) {
    if (lvl === 'high') return '상 (평균이상)';
    if (lvl === 'low') return '하 (평균이하)';
    return '중 (평균수준)';
  }

  function classifySpatialType(cell) {
    const stationLvl = relLevel(cell.R_sub, GRID_STATS.station_mean, GRID_STATS.station_sd);
    const roadLvl    = relLevel(cell.R_road, GRID_STATS.road_mean, GRID_STATS.road_sd);
    const storeLvl   = relLevel(cell.S, GRID_STATS.store_mean, GRID_STATS.store_sd);
    const popupLvl   = relLevel(cell.P, GRID_STATS.popup_mean, GRID_STATS.popup_sd);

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

  function updateRecommendationChips(cell) {
    elements.recommendGrid.innerHTML = "";
    
    let questions = [];
    if (cell && state.mode === "micro") {
      const topic = state.agentTopic || "location_analysis";
      if (topic === "location_analysis") {
        questions = [
          "이 격자의 위험도가 왜 높게 나타났을까?",
          "이 위치의 핵심 특징은?",
          "어떤 입지 요인이 가장 크게 작용했을까?"
        ];
      } else if (topic === "startup_potential") {
        questions = [
          "이 위치에서 창업한다면 어떤 업종이 적합할까?",
          "창업 시 가장 주의해야 할 점은?",
          "유동인구 대비 상권 잠재력은 어떨까?"
        ];
      } else if (topic === "market_trend") {
        questions = [
          "향후 상권 변화 가능성은?",
          "젠트리피케이션 전조가 나타나고 있는가?",
          "향후 임대료 상승 가능성은?"
        ];
      } else if (topic === "spatial_strategy") {
        questions = [
          "현재 공간 특성은 무엇인가?",
          "어떤 용도로 활용하는 것이 유리할까?",
          "개발 가능성은 어떻게 보이는가?"
        ];
      } else {
        questions = [
          `이 격자(ID ${cell.id})는 왜 위험도가 높지?`,
          `이 격자(ID ${cell.id}) 입지의 강점은?`,
          `이 격자에 창업하면 무엇이 유리할까?`,
          `이 격자에서 주의해야 할 점은?`,
          `이 지역이 위험으로 나온 이유는?`,
          `정책적으로 어떤 대응이 필요한가?`
        ];
      }
    } else {
      const topic = state.agentTopic || "risk_summary";
      if (topic === "risk_summary") {
        questions = [
          "이 지역의 핵심 위험 요인은?",
          "위험도 점수가 높게 나온 이유는?",
          "가장 영향력이 큰 변수는?"
        ];
      } else if (topic === "comparison") {
        questions = [
          "성수동과 어떤 차이가 있는가?",
          "인접 지역 대비 강점은?",
          "인접 지역 대비 약점은?"
        ];
      } else if (topic === "policy_support") {
        questions = [
          "우선 관리 대상인가?",
          "어떤 정책 개입이 필요한가?",
          "모니터링이 필요한 지표는?"
        ];
      } else if (topic === "small_business") {
        questions = [
          "소상공인은 무엇을 준비해야 하는가?",
          "창업 시 유의할 점은?",
          "상권 변화에 어떻게 대응해야 하는가?"
        ];
      } else {
        questions = [
          "이 지역이 위험으로 나온 이유는?",
          "성수동과 인접 지역의 차이는?",
          "이 동에서 가장 큰 위험 요인은?",
          "정책적으로 어떤 대응이 필요한가?",
          "소상공인 관점에서 어떤 지원이 필요한가?",
          "위험도 점수가 높지만 성수동이 아닌 이유는?"
        ];
      }
    }

    questions.forEach((q) => {
      const btn = document.createElement("button");
      btn.className = "recommend-chip";
      btn.dataset.question = q;
      btn.textContent = q;
      btn.addEventListener("click", () => handleRecommendedQuestion(q));
      elements.recommendGrid.appendChild(btn);
    });
  }

  initControls();
  renderMap();
  renderRanking();
  updateHeaderStats();
  updateSelection(state.selectedDong);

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
    elements.dongSelect.addEventListener("change", (event) => updateSelection(event.target.value));
    elements.agentDongSelect.addEventListener("change", (event) => {
      updateSelection(event.target.value);
    });
    elements.agentTopicSelect.addEventListener("change", (event) => {
      state.agentTopic = event.target.value;
      syncQuestionPlaceholders();
      seedAgentConversation();
      updateRecommendationChips(state.mode === "micro" ? state.selectedMicroCell : null);
    });

    document.querySelectorAll(".mode-button").forEach((button) => {
      button.addEventListener("click", () => {
        if (!button.hasAttribute("data-mode")) return;
        document.querySelectorAll(".mode-button[data-mode]").forEach((item) => item.classList.remove("active"));
        button.classList.add("active");
        state.mode = button.dataset.mode;
        renderMode();
      });
    });

    elements.agentSendButton.addEventListener("click", () => {
      handleAgentSend();
    });
    elements.agentInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        handleAgentSend();
      }
    });

    elements.recommendGrid.querySelectorAll(".recommend-chip").forEach((button) => {
      button.addEventListener("click", () => handleRecommendedQuestion(button.dataset.question));
    });

    // Accordion toggle handler for TOP10 ranking panel
    if (elements.rankingPanelHead) {
      elements.rankingPanelHead.addEventListener("click", () => {
        if (state.mode === "micro") {
          elements.rankingPanel.classList.toggle("collapsed");
        }
      });
    }

    syncQuestionPlaceholders();
    seedAgentConversation();
    loadAgentStatus();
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
      elements.mapSvg.appendChild(ring);

      const marker = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      marker.setAttribute("cx", record.screenCentroid[0]);
      marker.setAttribute("cy", record.screenCentroid[1]);
      marker.setAttribute("r", state.mode === "micro" ? "6" : "0");
      marker.setAttribute("class", "marker");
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

  function updateTopicSelectOptions() {
    if (!elements.agentTopicSelect) return;
    
    const prevTopic = state.agentTopic;
    elements.agentTopicSelect.innerHTML = "";
    
    if (state.mode === "micro") {
      const options = [
        { value: "location_analysis", label: "입지 해석" },
        { value: "startup_potential", label: "창업 가능성" },
        { value: "market_trend", label: "상권 변화 전망" },
        { value: "spatial_strategy", label: "공간 활용 전략" }
      ];
      options.forEach(opt => {
        const option = document.createElement("option");
        option.value = opt.value;
        option.textContent = opt.label;
        elements.agentTopicSelect.appendChild(option);
      });
      
      if (["risk_summary", "comparison", "policy_support", "small_business"].includes(prevTopic)) {
        state.agentTopic = "location_analysis";
      } else {
        state.agentTopic = prevTopic || "location_analysis";
      }
    } else {
      const options = [
        { value: "risk_summary", label: "위험도 해석" },
        { value: "comparison", label: "인접 지역 비교" },
        { value: "policy_support", label: "정책 대응" },
        { value: "small_business", label: "소상공인 지원" }
      ];
      options.forEach(opt => {
        const option = document.createElement("option");
        option.value = opt.value;
        option.textContent = opt.label;
        elements.agentTopicSelect.appendChild(option);
      });
      
      if (["location_analysis", "startup_potential", "market_trend", "spatial_strategy"].includes(prevTopic)) {
        state.agentTopic = "risk_summary";
      } else {
        state.agentTopic = prevTopic || "risk_summary";
      }
    }
    
    elements.agentTopicSelect.value = state.agentTopic;
  }

  function renderMode() {
    const micro = state.mode === "micro";
    elements.mapTitle.textContent = micro
      ? "입지 분석 모드: 성동구 100m 격자 위험 분포"
      : "지역 비교 모드: 성동구 전체 위험 분포";
    if (elements.mapSubtitle) {
      elements.mapSubtitle.textContent = micro
        ? "“이 위치에서 어떤 변화가 나타날 것인가?”"
        : "“어느 지역을 우선 관리해야 하는가?”";
    }
    elements.mapDescription.textContent = micro
      ? "입지 분석 모드는 100m 격자 단위에서 특정 위치의 입지 조건과 공간 특성을 분석하는 화면입니다. 동일한 행정동 안에서도 위험도가 다르게 나타나는 이유를 확인하고 창업·입지·상권 변화 가능성을 세밀하게 해석할 수 있습니다."
      : "지역 비교 모드는 행정동 단위에서 젠트리피케이션 전조 위험을 비교하고 정책 개입 우선순위를 판단하기 위한 화면입니다. 위험도가 높은 지역이 왜 높게 나타났는지 주요 요인을 분석하고 정책적 대응 방향을 탐색할 수 있습니다.";
    
    if (elements.agentTitle) {
      elements.agentTitle.textContent = micro
        ? "입지 해석 AI Agent"
        : "정책 대응 AI Agent";
    }
    if (elements.agentIntro) {
      elements.agentIntro.textContent = micro
        ? "선택한 100m 격자의 입지 조건과 공간 특성을 바탕으로 창업 가능성, 상권 변화, 공간 활용 방향을 해석합니다."
        : "선택한 행정동의 위험도 요인과 지역 특성을 바탕으로 정책적 대응 방향과 우선 관리 전략을 제안합니다.";
    }
        
    elements.microMetricGuide.classList.toggle("hidden", !micro);
    
    // Toggle layout modes
    if (elements.layout) {
      elements.layout.classList.toggle("mode-micro", micro);
      elements.layout.classList.toggle("mode-macro", !micro);
    }
    
    // Toggle micro bottom layout and map footer
    if (elements.microBottomLayout) {
      elements.microBottomLayout.classList.toggle("hidden", !micro);
    }
    if (elements.mapFooter) {
      elements.mapFooter.classList.toggle("hidden", micro);
    }
    
    // Reparent Agent Panel and adjust controls
    if (micro) {
      if (elements.microAgentContainer && elements.agentPanel) {
        elements.microAgentContainer.appendChild(elements.agentPanel);
      }
      if (elements.agentDongSelectWrap) {
        elements.agentDongSelectWrap.classList.add("hidden");
      }
      if (elements.microSelectionInfo) {
        elements.microSelectionInfo.classList.remove("hidden");
      }
    } else {
      if (elements.sidebarAgentContainer && elements.agentPanel) {
        elements.sidebarAgentContainer.appendChild(elements.agentPanel);
      }
      if (elements.agentDongSelectWrap) {
        elements.agentDongSelectWrap.classList.remove("hidden");
      }
      if (elements.microSelectionInfo) {
        elements.microSelectionInfo.classList.add("hidden");
      }
    }

    // Hide/show ranking panel based on mode
    if (elements.rankingPanel) {
      elements.rankingPanel.classList.toggle("hidden", micro);
    }
    
    if (!micro) {
      state.agentDong = state.selectedDong;
      if (elements.agentDongSelect) {
        elements.agentDongSelect.value = state.selectedDong;
      }
    }
    
    // Update dynamic help topic options in select
    updateTopicSelectOptions();
    syncQuestionPlaceholders();
    seedAgentConversation();
    
    // Update recommendation chips
    updateRecommendationChips(micro ? state.selectedMicroCell : null);

    if (micro) {
      renderMicroSelection(state.selectedMicroCell);
    }

    elements.mapSvg.querySelectorAll(".marker").forEach((node) => node.setAttribute("r", micro ? "6" : "0"));
    elements.mapSvg.querySelectorAll(".marker-ring").forEach((node) => node.setAttribute("r", micro ? "16" : "0"));

    if (micro) {
      elements.macroMapContainer.classList.add("hidden");
      elements.microGridContainer.classList.remove("hidden");
      initMicroMap();
      if (microMap) {
        window.setTimeout(() => microMap.invalidateSize(), 0);
      }
    } else {
      elements.macroMapContainer.classList.remove("hidden");
      elements.microGridContainer.classList.add("hidden");
    }
  }

  function updateSelection(dong) {
    state.selectedDong = dong;
    elements.dongSelect.value = dong;
    const record = projected.find((item) => item.dong === dong);
    if (!record) return;

    elements.mapSvg.querySelectorAll(".district").forEach((node) => {
      node.classList.toggle("active", node.dataset.dong === dong);
    });

    const getGradeText = (lvl) => {
      if (lvl === "상") return "높음";
      if (lvl === "중") return "보통";
      if (lvl === "하") return "낮음";
      return lvl || "-";
    };

    if (elements.detailDong) elements.detailDong.textContent = record.dong;
    
    // Emphasize grades over scores
    if (elements.riskScoreGrade) elements.riskScoreGrade.textContent = getGradeText(record.risk_level);
    if (elements.riskScoreVal) elements.riskScoreVal.textContent = `(점수: ${record.risk_score.toFixed(1)})`;
    
    if (elements.intensityScoreGrade) elements.intensityScoreGrade.textContent = getGradeText(record.intensity_level);
    if (elements.intensityScoreVal) elements.intensityScoreVal.textContent = `(점수: ${record.intensity_score.toFixed(1)})`;
    
    // Relative percentile gauge
    if (elements.gaugeFill) elements.gaugeFill.style.width = `${record.risk_score}%`;
    if (elements.gaugePercent) elements.gaugePercent.textContent = `${(record.risk_percentile * 100).toFixed(1)}%`;
    
    // Dynamic bullet lists and text content
    if (elements.whyRiskyList) {
      elements.whyRiskyList.innerHTML = "";
      getWhyRiskyBullets(record).forEach((text) => {
        const li = document.createElement("li");
        li.textContent = text;
        elements.whyRiskyList.appendChild(li);
      });
    }

    if (elements.whatItMeansText) {
      elements.whatItMeansText.textContent = buildWhatItMeans(record);
    }

    if (elements.policyImplicationsList) {
      elements.policyImplicationsList.innerHTML = "";
      getPolicyImplications(record).forEach((text) => {
        const li = document.createElement("li");
        li.textContent = text;
        elements.policyImplicationsList.appendChild(li);
      });
    }

    if (elements.selectedSummaryTitle) {
      elements.selectedSummaryTitle.textContent = `${record.dong} · ${record.risk_level}`;
    }
    if (elements.selectedSummaryMeta) {
      elements.selectedSummaryMeta.textContent = `${formatDrivers(record.top2_drivers)} 영향이 크게 반영됨`;
    }
    
    renderMetrics(record);
    if (state.agentDong !== dong) {
      state.agentDong = dong;
      if (elements.agentDongSelect) {
        elements.agentDongSelect.value = dong;
      }
      seedAgentConversation();
    }

    // Update recommendation chips when selection changes
    updateRecommendationChips(state.mode === "micro" ? state.selectedMicroCell : null);
  }

  function renderMicroSelection(cell) {
    if (!cell) {
      elements.microCellTitle.textContent = "격자를 선택하세요";
      elements.microRiskBadge.className = "micro-risk-badge";
      elements.microRiskBadge.textContent = "-";
      elements.microRiskSummary.textContent = "미시적 모드에서 지도 격자를 클릭하면 행정동 위험도를 격자 가중치 비율로 배분한 격자 위험도가 표시됩니다.";
      elements.microStationName.textContent = "-";
      elements.microStationDistance.textContent = "-";
      elements.microRoadDistance.textContent = "-";
      elements.microStoreCount.textContent = "-";
      elements.microScoreChart.innerHTML = "";
      
      if (elements.microRiskScoreVal) elements.microRiskScoreVal.textContent = "-";
      if (elements.microIntensityScoreVal) elements.microIntensityScoreVal.textContent = "-";
      if (elements.microSelectionText) elements.microSelectionText.textContent = "격자를 선택해주세요";

      // Reset spatial interpretation elements
      if (elements.microSpatialBadge) {
        elements.microSpatialBadge.className = "spatial-badge low";
        elements.microSpatialBadge.textContent = "-";
        elements.subwayTrackDot.className = "relative-bar-dot level-avg";
        elements.subwayLevelVal.className = "relative-bar-leveltext status-avg";
        elements.subwayLevelVal.textContent = "-";
        elements.roadTrackDot.className = "relative-bar-dot level-avg";
        elements.roadLevelVal.className = "relative-bar-leveltext status-avg";
        elements.roadLevelVal.textContent = "-";
        elements.storeTrackDot.className = "relative-bar-dot level-avg";
        elements.storeLevelVal.className = "relative-bar-leveltext status-avg";
        elements.storeLevelVal.textContent = "-";
      }

      if (elements.microCurrentFeatures) elements.microCurrentFeatures.textContent = "격자를 클릭하면 현재 공간 입지 특징이 표시됩니다.";
      if (elements.microExpectedChanges) elements.microExpectedChanges.textContent = "격자를 클릭하면 앞으로 발생할 수 있는 변화가 표시됩니다.";
      if (elements.microUsageStrategy) elements.microUsageStrategy.textContent = "격자를 클릭하면 이 위치에 적합한 공간 활용 방향이 표시됩니다.";
      
      updateRecommendationChips(null);
      return;
    }

    const riskClass = microRiskClass(cell.grid_risk_level || cell.risk_level);
    elements.microCellTitle.textContent = `ID ${cell.id} · 행 ${cell.row_index}, 열 ${cell.col_index}`;
    elements.microRiskBadge.className = `micro-risk-badge ${riskClass}`;
    elements.microRiskBadge.textContent = `격자위험도 ${cell.grid_risk_level || cell.risk_level} · ${formatGridRisk(cell.grid_risk_score)}`;
    elements.microRiskSummary.textContent = microRiskDescription(cell);
    elements.microStationName.textContent = cell.station_name || "-";
    elements.microStationDistance.textContent = formatDistance(cell.station_distance_m);
    elements.microRoadDistance.textContent = formatDistance(cell.road_distance_m);
    elements.microStoreCount.textContent = `${cell.store_count ?? 0}개`;
    renderMicroScoreChart(cell);

    if (elements.microRiskScoreVal) {
      elements.microRiskScoreVal.textContent = cell.grid_risk_score.toFixed(3);
    }
    if (elements.microIntensityScoreVal) {
      const dongRecord = projected.find((item) => item.dong === cell.dong);
      elements.microIntensityScoreVal.textContent = dongRecord ? dongRecord.intensity_score.toFixed(1) : "-";
    }
    if (elements.microSelectionText) {
      elements.microSelectionText.textContent = `${cell.dong || "행정동 미매핑"} Grid ${cell.id}`;
    }

    // Populate spatial interpretation
    const spatialType = classifySpatialType(cell);
    if (elements.microSpatialBadge) {
      elements.microSpatialBadge.className = `spatial-badge ${spatialType.type}`;
      elements.microSpatialBadge.textContent = spatialType.label;

      const stationLvl = relLevel(cell.R_sub, GRID_STATS.station_mean, GRID_STATS.station_sd);
      const roadLvl    = relLevel(cell.R_road, GRID_STATS.road_mean, GRID_STATS.road_sd);
      const storeLvl   = relLevel(cell.S, GRID_STATS.store_mean, GRID_STATS.store_sd);

      elements.subwayTrackDot.className = `relative-bar-dot level-${stationLvl}`;
      elements.subwayLevelVal.className = `relative-bar-leveltext status-${stationLvl}`;
      elements.subwayLevelVal.textContent = `${levelLabel(stationLvl)} (${cell.R_sub.toFixed(3)})`;

      elements.roadTrackDot.className = `relative-bar-dot level-${roadLvl}`;
      elements.roadLevelVal.className = `relative-bar-leveltext status-${roadLvl}`;
      elements.roadLevelVal.textContent = `${levelLabel(roadLvl)} (${cell.R_road.toFixed(3)})`;

      elements.storeTrackDot.className = `relative-bar-dot level-${storeLvl}`;
      elements.storeLevelVal.className = `relative-bar-leveltext status-${storeLvl}`;
      elements.storeLevelVal.textContent = `${levelLabel(storeLvl)} (${cell.S.toFixed(3)})`;
    }

    // Populate dynamic themed cards
    if (elements.microCurrentFeatures) {
      elements.microCurrentFeatures.innerHTML = buildCurrentFeaturesText(cell);
    }
    if (elements.microExpectedChanges) {
      elements.microExpectedChanges.innerHTML = buildExpectedChangesText(cell);
    }
    if (elements.microUsageStrategy) {
      elements.microUsageStrategy.innerHTML = buildUsageStrategyText(cell);
    }

    // Auto-sync AI Agent Dong context
    if (cell.dong) {
      if (state.agentDong !== cell.dong) {
        state.agentDong = cell.dong;
        elements.agentDongSelect.value = cell.dong;
        seedAgentConversation();
      }
    }

    // Update recommendation chips
    updateRecommendationChips(cell);

    // Append system selection message
    appendMessage(
      "assistant",
      `시스템: ${cell.dong || "해당 동"} ID ${cell.id} 격자가 선택되었습니다. 공간 유형: ${spatialType.label}. 이 격자의 점수와 입지 조건이 상담 맥락에 자동으로 반영됩니다.`,
      getActiveMessageContainer(),
      { trackHistory: false }
    );
  }

  function renderMicroScoreChart(cell) {
    const metrics = [
      ["S", "상가밀도", cell.S],
      ["P", "팝업", cell.P],
      ["Rsub", "역세권", cell.R_sub],
      ["Rroad", "대로변", cell.R_road],
    ];
    elements.microScoreChart.innerHTML = "";
    metrics.forEach(([code, label, value]) => {
      const numeric = Number(value) || 0;
      const row = document.createElement("div");
      row.className = "micro-chart-row";
      row.innerHTML = `
        <span class="micro-chart-label">${code}</span>
        <div class="micro-chart-track" title="${label}">
          <span class="micro-chart-fill" style="width:${Math.max(0, Math.min(1, numeric)) * 100}%"></span>
        </div>
        <span>${numeric.toFixed(2)}</span>
      `;
      elements.microScoreChart.appendChild(row);
    });
  }

  function microRiskClass(level) {
    if (level === "상" || level === "고위험") return "risk-high";
    if (level === "중" || level === "중위험") return "risk-mid";
    return "risk-low";
  }

  function microRiskDescription(cell) {
    const level = cell.grid_risk_level || cell.risk_level;
    if (level === "상" || level === "고위험") {
      return `이 격자는 ${cell.dong || "해당 동"} 내에서 상대적으로 젠트리피케이션 전조 위험도가 높은 수준으로 감지된 구역입니다.`;
    }
    if (level === "중" || level === "중위험") {
      return `이 격자는 ${cell.dong || "해당 동"} 내에서 상대적으로 젠트리피케이션 전조 위험도가 보통 수준으로 감지된 구역입니다.`;
    }
    return `이 격자는 ${cell.dong || "해당 동"} 내에서 상대적으로 젠트리피케이션 전조 위험도가 낮은 수준으로 감지된 구역입니다.`;
  }

  function buildCurrentFeaturesText(cell) {
    const stationLvl = relLevel(cell.R_sub, GRID_STATS.station_mean, GRID_STATS.station_sd);
    const roadLvl    = relLevel(cell.R_road, GRID_STATS.road_mean, GRID_STATS.road_sd);
    const storeLvl   = relLevel(cell.S, GRID_STATS.store_mean, GRID_STATS.store_sd);
    const popupLvl   = relLevel(cell.P, GRID_STATS.popup_mean, GRID_STATS.popup_sd);
    
    const getLvlName = (lvl) => {
      if (lvl === 'high') return '높은';
      if (lvl === 'low') return '낮은';
      return '평균 수준의';
    };

    const spatial = classifySpatialType(cell);
    
    let text = `지하철 접근성이 <strong>${getLvlName(stationLvl)}</strong> 편이고, 대로변 접근성은 <strong>${getLvlName(roadLvl)}</strong> 편입니다. `;
    text += `상가 밀도는 <strong>${getLvlName(storeLvl)}</strong> 상태이며, 팝업스토어 활동은 <strong>${getLvlName(popupLvl)}</strong> 수준입니다. `;
    text += `종합적으로 이 위치는 <strong>${spatial.label}</strong> 특성을 지니고 있습니다.`;
    
    return text;
  }

  function buildExpectedChangesText(cell) {
    const level = cell.grid_risk_level || cell.risk_level;
    if (level === "상" || level === "고위험") {
      return `현재 격자 위험도가 <strong>'상' (높음)</strong> 단계로 감지되어 젠트리피케이션 전조 신호가 뚜렷이 관찰됩니다. F&B 및 팝업 중심의 활발한 소비성향 유입으로 인해 향후 <strong>임대료 급상승 압력</strong>이 가속화되고, 점포 회전율이 동반 상승하며 기존 소상공인 점포의 교체 가능성이 매우 높게 전망됩니다.`;
    }
    if (level === "중" || level === "중위험") {
      return `현재 격자 위험도가 <strong>'중' (보통)</strong> 단계로, 상권 변화의 초기 과도기적 신호를 보이고 있습니다. 인근 핵심 상권(성수동 등)으로부터의 유동인구 유입 확산 및 완만한 소비 활동 증가가 예상되며, 주요 대로변 길목을 중심으로 점진적인 임대료 상승 징후가 관찰될 수 있습니다.`;
    }
    return `현재 격자 위험도가 <strong>'하' (낮음)</strong> 단계로, 비교적 안정적이고 변화 압력이 낮은 상태입니다. 단기적인 급격한 상권 과열이나 임대 가격 급등 우려는 낮으며, 기존 상권 고유의 고즈넉한 생활 밀착형 성격이 당분간 유지될 것으로 보입니다.`;
  }

  function buildUsageStrategyText(cell) {
    const spatial = classifySpatialType(cell);
    if (spatial.type === 'trend') {
      return `트렌디한 외부 유입과 브랜드 인지도가 매우 강력하게 집중되는 구역이므로 <strong>단기 팝업스토어 입점, 신규 F&B 브랜드의 안테나숍(테스트 매장), 또는 고객 경험 위주의 플래그십 쇼룸</strong>으로 기획·활용하는 것이 극도의 홍보 시너지를 낼 수 있습니다.`;
    }
    if (spatial.type === 'dense') {
      return `상업 밀도가 이미 높게 축적되고 지하철역 및 대로변 집객력이 매우 우수한 입지이므로 <strong>소규모 F&B 매장(카페, 브런치, 시그니처 베이커리 등), 라이프스타일 편집숍, 또는 트렌디한 프랜차이즈 점포</strong>의 안정적인 입점 전략이 유효합니다.`;
    }
    if (spatial.type === 'expand') {
      return `풍부한 교통 인프라 접근성에 비해 아직 상업 개발 여지가 풍부한 과도기적 위치이므로 <strong>로컬 크리에이터의 쇼룸 겸 작업실, 신진 디자인 인디 숍, 또는 전시·공연이 융합된 문화 복합 공간</strong> 등 선제적 브랜딩 공간 활용을 추천합니다.`;
    }
    if (spatial.type === 'local') {
      return `생활 거주 인구를 안정적인 배후 수요로 두는 상권이므로 <strong>로컬 밀착형 웰니스/생활 편의 서비스, 주민 커뮤니티형 근린 생활시설, 또는 단골 중심의 디저트/테마 전문점</strong> 용도로 실무적인 방향을 잡는 것이 적합합니다.`;
    }
    return `상업 활동 밀도와 유입력이 낮고 조용한 성격을 띤 입지이므로 <strong>예약제 프라이빗 파인다이닝, 프라이빗 공방/취미 스튜디오, 독립 서점, 또는 독립형 오피스/작업실 연계 공간</strong> 등 목적형 방문 수요를 타겟팅한 공간 활용이 안전합니다.`;
  }

  function formatMicroValue(value) {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? numeric.toFixed(3) : "-";
  }

  function formatGridRisk(value) {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? numeric.toFixed(3) : "-";
  }

  function formatDongRisk(value) {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? numeric.toFixed(1) : "-";
  }

  function formatDistance(value) {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? `${numeric.toFixed(1)}m` : "-";
  }

  function renderMetrics(record) {
    const metrics = [
      ["인구", record.metrics["인구"]],
      ["소비성향 비율", record.metrics["소비성향"]],
      ["회전율", record.metrics["회전율"]],
      ["영업기간 역지표", record.metrics["영업기간 역지표"]],
      ["프랜차이즈비율", record.metrics["프랜차이즈비율"]],
      ["유동인구", record.metrics["유동인구"]],
      ["팝업비율", record.metrics["팝업비율"]],
      ["팝업강도", record.metrics["팝업강도"]],
    ];

    elements.metricTable.innerHTML = "";
    metrics.forEach(([label, value]) => {
      const row = document.createElement("div");
      row.className = "metric-row";
      const safeValue = value == null ? null : Number(value);
      row.innerHTML = `
        <strong>${label}</strong>
        <div class="metric-bar"><span style="width:${safeValue == null ? 0 : safeValue * 100}%"></span></div>
        <span>${safeValue == null ? "-" : safeValue.toFixed(2)}</span>
      `;
      elements.metricTable.appendChild(row);
    });
  }

  function buildIntensityExplanation(record) {
    const drivers = getProminentIntensityDrivers(record);
    if (drivers.length === 0) {
      return "이 지역은 특정 변수 하나보다 여러 변수의 실제 규모가 함께 반영되는 특징을 보입니다.";
    }
    if (drivers.length === 1) {
      return `이 지역은 ${drivers[0].label} 규모가 다른 변수와 비교해 두드러지는 편입니다.`;
    }
    return `이 지역은 ${drivers[0].label}와 ${drivers[1].label} 규모가 다른 변수와 비교해 특히 두드러집니다.`;
  }

  function getWhyRiskyBullets(record) {
    if (!record.top2_drivers) return ["평가 데이터 없음"];
    const rawDrivers = record.top2_drivers.split(",").map(s => s.trim());
    const bullets = [];
    
    const explanationMap = {
      "유동인구(F)": "유동인구 수준 높음",
      "프랜차이즈(E)": "프랜차이즈 비율 높음",
      "회전율(C)": "점포 회전율 높음",
      "영업기간 역지표(D)": "신규 점포 증가 (평균 영업기간 감소)",
      "소비성향(B)": "외지인 소비성향 비율 높음",
      "인구(A)": "배후 거주 인구 밀집",
      "팝업비율(G1)": "팝업스토어 입점 비율 높음",
      "팝업강도(G2)": "팝업스토어 마케팅 강도 높음"
    };
    
    rawDrivers.forEach(d => {
      if (explanationMap[d]) {
        bullets.push(explanationMap[d]);
      } else {
        bullets.push(`${formatDrivers(d)} 지표 상승`);
      }
    });
    
    const hasFranchise = rawDrivers.includes("프랜차이즈(E)");
    const hasTurnover = rawDrivers.includes("회전율(C)");
    const hasFloating = rawDrivers.includes("유동인구(F)");
    const hasPeriod = rawDrivers.includes("영업기간 역지표(D)");
    const hasPopup = rawDrivers.includes("팝업비율(G1)") || rawDrivers.includes("팝업강도(G2)");
    
    if (hasFranchise && hasTurnover) {
      bullets.push("상권 교체 가능성 및 임대료 상승 압력 증가");
    } else if (hasFranchise && hasFloating) {
      bullets.push("대형 브랜드 유입에 따른 상권 상업화 진행");
    } else if (hasTurnover && hasPeriod) {
      bullets.push("점포의 생존율 저하 및 상권 변동성 확대");
    } else if (hasPopup && hasFloating) {
      bullets.push("팝업 활성화에 따른 외부인 유입 및 임차 압박");
    } else if (hasFloating && hasTurnover) {
      bullets.push("유동인구 집중 지역 내 빠른 상권 순환 양상");
    } else {
      bullets.push("공간 활성도 변화에 따른 지역 상권 불안정성 증가");
    }
    
    return bullets;
  }

  function buildWhatItMeans(record) {
    const baseInterpretation = formatInterpretation(record.interpretation);
    const intensityExplanation = buildIntensityExplanation(record);
    const cleanIntensity = intensityExplanation.replace("이 지역은 ", "");
    return `${baseInterpretation} 특히 실제 영향 강도 관점에서는 ${cleanIntensity.charAt(0).toLowerCase() + cleanIntensity.slice(1)}`;
  }

  function getPolicyImplications(record) {
    if (!record.top2_drivers) return ["지속적인 상권 변화 모니터링 필요"];
    const rawDrivers = record.top2_drivers.split(",").map(s => s.trim());
    const implications = [];
    
    const hasFranchise = rawDrivers.includes("프랜차이즈(E)");
    const hasTurnover = rawDrivers.includes("회전율(C)");
    const hasFloating = rawDrivers.includes("유동인구(F)");
    const hasPeriod = rawDrivers.includes("영업기간 역지표(D)");
    const hasPopup = rawDrivers.includes("팝업비율(G1)") || rawDrivers.includes("팝업강도(G2)");
    
    if (hasFranchise) {
      implications.push("프랜차이즈 과도 진입 방지를 위한 대기업·상생 유도 제도 검토");
    }
    if (hasTurnover) {
      implications.push("상가 임대차 분쟁 조정 지원 확대 및 권리금 보호 대책 강화");
    }
    if (hasFloating) {
      implications.push("유동인구 분석 기반 상권 과열 감지 및 선제적 행정 지원 구축");
    }
    if (hasPeriod) {
      implications.push("소상공인 안심상가 지원 등 생존 지원 및 장기 임대 유도");
    }
    if (hasPopup) {
      implications.push("단기 팝업스토어 과열 실태 조사 및 적정 수준 임대 가이드라인 마련");
    }
    
    if (implications.length < 3) {
      implications.push("상가 임대료 변화 상시 모니터링 및 불안정 지표 대응 체계 정비");
    }
    if (implications.length < 3) {
      implications.push("둥지내몰림(젠트리피케이션) 피해 방지를 위한 지역 소상공인 법률 지원");
    }
    if (implications.length < 3) {
      implications.push("임대인-임차인-지자체 간 지역 상생 협약 유도 및 인센티브 지급안 마련");
    }
    
    return implications.slice(0, 3);
  }

  function getProminentIntensityDrivers(record) {
    if (!record.intensity_metrics) return [];
    const sorted = Object.entries(record.intensity_metrics)
      .filter(([, value]) => value != null)
      .sort((a, b) => Number(b[1]) - Number(a[1]))
      .map(([label, value]) => ({ label, value: Number(value) }));

    if (sorted.length === 0) return [];

    const first = sorted[0];
    const second = sorted[1] || null;
    const third = sorted[2] || null;
    const prominent = [];

    if (first.value >= INTENSITY_PROMINENCE_MIN && (!second || first.value - second.value >= INTENSITY_GAP_MIN)) {
      prominent.push(first);
      return prominent;
    }

    if (
      first.value >= INTENSITY_PROMINENCE_MIN &&
      second &&
      second.value >= INTENSITY_PROMINENCE_MIN &&
      (!third || second.value - third.value >= INTENSITY_GAP_MIN)
    ) {
      prominent.push(first, second);
    }

    return prominent;
  }

  function renderRanking() {
    elements.rankingList.innerHTML = "";
    projected.slice(0, 10).forEach((record, index) => {
      const item = document.createElement("div");
      item.className = "ranking-item";
      item.innerHTML = `
        <div class="rank-badge">${index + 1}</div>
        <div>
          <strong>${record.dong}</strong>
          <div>${formatDrivers(record.top2_drivers)}</div>
        </div>
        <div>${record.risk_score.toFixed(1)}</div>
      `;
      item.addEventListener("click", () => updateSelection(record.dong));
      elements.rankingList.appendChild(item);
    });
  }

  function updateHeaderStats() {
    const top = projected[0];
    elements.topDong.textContent = top.dong;
    elements.topDongMeta.textContent = `${top.risk_score.toFixed(1)}점 · ${top.risk_level}`;
  }

  function seedAgentConversation() {
    const record = getAgentRecord();
    const topicLabel = getTopicLabel(state.agentTopic);
    const summary = buildScopedResponse(record, state.agentTopic, "현재 상태 요약");

    elements.agentMessages.innerHTML = "";
    state.agentHistory.guided = [];
    appendMessage(
      "assistant",
      `${record.dong} 지역의 ${topicLabel} 상담을 시작합니다. 아래 추천 질문을 클릭하거나 직접 질문을 입력하세요.`,
      elements.agentMessages,
      { mode: "guided" }
    );
    appendMessage("assistant", summary, elements.agentMessages, { mode: "guided" });
  }

  async function handleAgentSend() {
    const question = elements.agentInput.value.trim();
    if (!question) return;
    await askAgentQuestion(question, "free");
    elements.agentInput.value = "";
  }

  async function handleRecommendedQuestion(question) {
    if (!question) return;

    const nextDong = state.selectedDong;
    const inferredTopic = inferTopicFromQuestion(question) || state.agentTopic;
    const shouldReset = state.agentDong !== nextDong || state.agentTopic !== inferredTopic;

    state.agentDong = nextDong;
    elements.agentDongSelect.value = state.agentDong;
    state.agentTopic = inferredTopic;
    elements.agentTopicSelect.value = inferredTopic;
    syncQuestionPlaceholders();

    if (shouldReset) {
      seedAgentConversation();
    }

    await askAgentQuestion(question, "guided");
  }

  function getAgentRecord() {
    return projected.find((item) => item.dong === state.agentDong) || projected[0];
  }

  function getTopicLabel(topic) {
    return {
      risk_summary: "위험도 해석",
      comparison: "인접 지역 비교",
      policy_support: "정책 대응",
      small_business: "소상공인 지원",
      location_analysis: "입지 해석",
      startup_potential: "창업 가능성",
      market_trend: "상권 변화 전망",
      spatial_strategy: "공간 활용 전략",
    }[topic] || topic;
  }

  function inferTopicFromQuestion(question) {
    // Macro questions
    if (question.includes("성수동과 어떤 차이가")) return "comparison";
    if (question.includes("인접 지역 대비")) return "comparison";
    if (question.includes("우선 관리 대상인가")) return "policy_support";
    if (question.includes("어떤 정책 개입이")) return "policy_support";
    if (question.includes("모니터링이 필요한 지표")) return "policy_support";
    if (question.includes("소상공인은 무엇을 준비")) return "small_business";
    
    // Micro questions
    if (
      question.includes("격자의 위험도가 왜") || 
      question.includes("위치의 핵심 특징") || 
      question.includes("입지 요인이 가장 크게")
    ) return "location_analysis";
    
    if (
      question.includes("창업한다면 어떤 업종") || 
      question.includes("창업 시 가장 주의") || 
      question.includes("상권 잠재력은 어떨까")
    ) return "startup_potential";
    
    if (
      question.includes("향후 상권 변화 가능성") || 
      question.includes("젠트리피케이션 전조가") || 
      question.includes("임대료 상승 가능성은")
    ) return "market_trend";
    
    if (
      question.includes("현재 공간 특성은") || 
      question.includes("어떤 용도로 활용") || 
      question.includes("개발 가능성은 어떻게")
    ) return "spatial_strategy";
    
    // General keyword fallbacks
    if (question.includes("차이") || question.includes("강점") || question.includes("약점")) {
      return state.mode === "micro" ? "startup_potential" : "comparison";
    }
    if (question.includes("정책") || question.includes("우선 관리") || question.includes("모니터링") || question.includes("전조")) {
      return state.mode === "micro" ? "market_trend" : "policy_support";
    }
    if (question.includes("소상공인") || question.includes("창업") || question.includes("공간") || question.includes("활용") || question.includes("용도")) {
      return state.mode === "micro" ? "spatial_strategy" : "small_business";
    }
    
    return state.mode === "micro" ? "location_analysis" : "risk_summary";
  }

  function syncQuestionPlaceholders() {
    const placeholders = {
      risk_summary: "예: 이 동이 성수권보다 먼저 봐야 할 신호는 뭐야?",
      comparison: "예: 성수권과 비교하면 이 동은 어떤 차이가 있어?",
      policy_support: "예: 이 지역에 필요한 정책 대응 우선순위는 뭐야?",
      small_business: "예: 소상공인 입장에서 가장 먼저 준비해야 할 건 뭐야?",
      location_analysis: "예: 이 격자의 입지 조건과 강점 요인은 무엇인가요?",
      startup_potential: "예: 이 격자 주변 상권 분석과 추천 창업 업종은 무엇인가요?",
      market_trend: "예: 이 격자가 속한 동의 젠트리피케이션 전조 가능성은 어떤가요?",
      spatial_strategy: "예: 이 입지의 특성상 어떤 용도로 공간을 개발해야 할까요?",
    };
    elements.agentInput.placeholder = placeholders[state.agentTopic] || placeholders.risk_summary;
  }

  async function loadAgentStatus() {
    updateAgentStatus("확인 중", "서버와 LLM provider 상태를 확인하고 있습니다.", "pending");

    try {
      const response = await fetch("/api/guided-answer");
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.ok) {
        throw new Error(payload.detail || payload.error || "Agent status request failed");
      }

      const provider = providerLabel(payload.resolved_provider || payload.provider_mode);
      const model = payload.active_model || payload.gemini_model || payload.openai_model || "local-template";

      if (payload.ready) {
        updateAgentStatus(
          "AI 연결 준비됨",
          `${provider} · ${model} 기준으로 질문을 처리하며 최근 대화와 선택 지역 맥락도 함께 반영합니다.`,
          "online"
        );
        return;
      }

      updateAgentStatus(
        "제한형 응답 모드",
        "현재는 템플릿 기반 답변으로 동작합니다. .env.local에 provider와 API 키를 넣으면 실제 LLM 답변으로 전환됩니다.",
        "offline"
      );
    } catch (error) {
      updateAgentStatus(
        "상태 확인 실패",
        `서버 상태를 확인하지 못했습니다. 로컬 서버와 API 엔드포인트를 확인하세요. 오류: ${error.message}`,
        "offline"
      );
    }
  }

  function updateAgentStatus(title, detail, tone) {
    elements.agentStatusBadge.textContent = title;
    elements.agentStatusDetail.textContent = detail;
    elements.agentStatusCard.classList.toggle("is-online", tone === "online");
    elements.agentStatusCard.classList.toggle("is-offline", tone === "offline");
  }

  function providerLabel(provider) {
    return {
      openai: "OpenAI",
      gemini: "Gemini",
      kakao: "Kakao",
      generic: "Generic API",
      template: "Local Template",
      "scope-guard": "Scope Guard",
    }[provider] || "Auto";
  }

  function compactChatText(text) {
    return String(text || "").replace(/\s+/g, " ").trim();
  }

  function historyModeForTarget(target) {
    return "guided";
  }

  function pushConversationMessage(mode, role, text) {
    const normalizedText = compactChatText(text);
    if (!normalizedText) return;
    const history = state.agentHistory.guided || [];
    state.agentHistory.guided = [...history, { role, text: normalizedText }].slice(-12);
  }

  function getConversationHistory(mode) {
    return state.agentHistory.guided || [];
  }

  function buildHistoryPayload(mode) {
    return getConversationHistory(mode)
      .slice(-6)
      .map((item) => ({
        role: item.role,
        text: compactChatText(item.text).slice(0, 260),
      }));
  }

  function buildAgentPayloadRecord(record) {
    return {
      dong: record.dong,
      risk_score: record.risk_score,
      risk_level: record.risk_level,
      intensity_score: record.intensity_score,
      intensity_level: record.intensity_level,
      top2_drivers: record.top2_drivers,
      interpretation: record.interpretation,
      metrics: { ...(record.metrics || {}) },
      intensity_metrics: record.intensity_metrics ? { ...record.intensity_metrics } : null,
    };
  }

  function buildAgentPayloadMicroCell(cell) {
    if (!cell) return null;
    const spatial = classifySpatialType(cell);
    return {
      id: cell.id,
      row_index: cell.row_index,
      col_index: cell.col_index,
      grid_risk_score: cell.grid_risk_score,
      grid_risk_level: cell.grid_risk_level,
      dong_risk_score: cell.dong_risk_score,
      W: cell.W,
      dong_weight_sum: cell.dong_weight_sum,
      grid_weight_share: cell.grid_weight_share,
      S: cell.S,
      P: cell.P,
      R_sub: cell.R_sub,
      R_road: cell.R_road,
      station_name: cell.station_name,
      station_distance_m: cell.station_distance_m,
      road_distance_m: cell.road_distance_m,
      store_count: cell.store_count,
      spatial_type: spatial.type,
      spatial_label: spatial.label,
    };
  }

  function appendMessage(role, text, target = getActiveMessageContainer(), options = {}) {
    const bubble = document.createElement("div");
    const isSystem = text.startsWith("시스템:") || role === "system";
    bubble.className = `chat-bubble ${isSystem ? "system" : role}`;
    const label = document.createElement("small");
    label.textContent = role === "user" ? "사용자" : (isSystem ? "시스템 안내" : "상담 에이전트");

    const body = document.createElement("div");
    body.className = "chat-bubble-body";
    body.textContent = text;

    bubble.appendChild(label);
    bubble.appendChild(body);
    target.appendChild(bubble);
    target.scrollTop = target.scrollHeight;

    if (options.trackHistory !== false) {
      pushConversationMessage(options.mode || historyModeForTarget(target), role, text);
    }
  }

  function getActiveMessageContainer() {
    return elements.agentMessages;
  }

  function cleanLlmAnswer(text) {
    if (!text) return "";
    let candidate = String(text).trim();
    
    if (candidate.startsWith("```")) {
      candidate = candidate.replace(/^```(?:json)?\s*|\s*```$/gi, "").trim();
    }
    
    if (candidate.startsWith("{") && candidate.endsWith("}")) {
      try {
        const parsed = JSON.parse(candidate);
        if (parsed && typeof parsed === "object") {
          if (parsed.answer) {
            return cleanLlmAnswer(parsed.answer);
          }
          if (parsed.direct_answer) {
            let parts = [parsed.direct_answer];
            if (Array.isArray(parsed.evidence)) {
              parts.push(...parsed.evidence);
            } else if (typeof parsed.evidence === "string" && parsed.evidence) {
              parts.push(parsed.evidence);
            }
            if (parsed.practical_hint) {
              parts.push(parsed.practical_hint);
            }
            if (parsed.caveat) {
              parts.push(parsed.caveat);
            }
            return parts.filter(Boolean).join(" ");
          }
        }
      } catch (e) {
        const matchAns = candidate.match(/"answer"\s*:\s*"([^"\\]*(?:\\.[^"\\]*)*)"/);
        if (matchAns) {
          try {
            return cleanLlmAnswer(JSON.parse('"' + matchAns[1] + '"'));
          } catch (err) {
            return matchAns[1];
          }
        }
        const match = candidate.match(/"direct_answer"\s*:\s*"([^"\\]*(?:\\.[^"\\]*)*)"/);
        if (match) {
          try {
            return JSON.parse('"' + match[1] + '"');
          } catch (err) {
            return match[1];
          }
        }
      }
    }
    return text;
  }

  async function askAgentQuestion(question, responseMode) {
    if (guidedRequestInFlight) return;
    guidedRequestInFlight = true;
    const record = getAgentRecord();
    const target = responseMode === "free" ? elements.freeAgentMessages : elements.agentMessages;
    const history = buildHistoryPayload(responseMode);
    appendMessage("user", question, target, { mode: responseMode });
    setAgentLoading(true, responseMode);

    try {
      const answer = await requestGuidedAnswer(record, question, responseMode, history);
      appendMessage("assistant", cleanLlmAnswer(answer), target, { mode: responseMode });
    } catch (error) {
      appendMessage(
        "assistant",
        `${cleanLlmAnswer(buildScopedResponse(record, state.agentTopic, question))}\n\n현재는 LLM 연결이 되지 않아 제한형 응답으로 대체했습니다.\n오류: ${error.message}`,
        target,
        { mode: responseMode }
      );
    } finally {
      setAgentLoading(false, responseMode);
      guidedRequestInFlight = false;
    }
  }

  function setAgentLoading(isLoading, responseMode) {
    elements.agentSendButton.disabled = isLoading;
    elements.agentSendButton.textContent = isLoading ? "응답 생성 중..." : "질문하기";
    elements.agentInput.disabled = isLoading;
    elements.freeAgentSendButton.disabled = isLoading;
    elements.freeAgentSendButton.textContent = isLoading && responseMode === "free" ? "응답 생성 중..." : "질문하기";
    elements.freeAgentInput.disabled = isLoading;
    elements.recommendGrid.querySelectorAll(".recommend-chip").forEach((button) => {
      button.disabled = isLoading;
    });
  }

  async function requestGuidedAnswer(record, question, responseMode, history) {
    const response = await fetch("/api/guided-answer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        question,
        topic: state.agentTopic,
        response_mode: responseMode,
        topic_label: getTopicLabel(state.agentTopic),
        history,
        record: buildAgentPayloadRecord(record),
        micro_cell: state.mode === "micro" ? buildAgentPayloadMicroCell(state.selectedMicroCell) : null,
        benchmark: buildBenchmarkContext(record),
        ranking: projected.slice(0, 5).map((item) => ({
          dong: item.dong,
          risk_score: item.risk_score,
          risk_level: item.risk_level,
          top2_drivers: formatDrivers(item.top2_drivers),
        })),
      }),
    });

    const payload = await response.json().catch(() => ({}));
    if (!response.ok || !payload.ok || !payload.answer) {
      throw new Error(payload.detail || payload.error || "Guided answer request failed");
    }
    return payload.answer;
  }

  function buildBenchmarkContext(record) {
    const seongsu = projected.filter((item) => item.dong.startsWith("성수"));
    const average =
      seongsu.length > 0 ? seongsu.reduce((sum, item) => sum + item.risk_score, 0) / seongsu.length : null;
    const top = projected[0] || null;
    const selectedRank = projected.findIndex((item) => item.dong === record.dong);
    const nearestSeongsu =
      seongsu.length > 0
        ? seongsu
            .slice()
            .sort((a, b) => Math.abs(a.risk_score - record.risk_score) - Math.abs(b.risk_score - record.risk_score))[0]
        : null;
    return {
      seongsu_average: average,
      seongsu_dongs: seongsu.map((item) => item.dong),
      selected_rank: selectedRank >= 0 ? selectedRank + 1 : null,
      top_dong: top ? top.dong : null,
      top_risk_score: top ? top.risk_score : null,
      gap_from_top: top ? top.risk_score - record.risk_score : null,
      nearest_seongsu_dong: nearestSeongsu ? nearestSeongsu.dong : null,
      nearest_seongsu_score: nearestSeongsu ? nearestSeongsu.risk_score : null,
    };
  }

// renderAgentMode deleted

  function initMicroMap() {
    if (microMapReady) return;
    microMapReady = true;

    if (!window.L || !microMapData || !Array.isArray(microMapData.gridCells)) {
      elements.microLeafletMap.innerHTML =
        "<p style='padding:20px;color:#395147'>외부 지도를 불러오지 못했습니다. 인터넷 연결 또는 격자 데이터 파일을 확인해주세요.</p>";
      return;
    }

    microMap = L.map(elements.microLeafletMap, {
      preferCanvas: true,
      zoomControl: true,
      scrollWheelZoom: false,
    });

    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(microMap);

    const nearbyStyle = {
      color: "#7f7a6f",
      weight: 1.2,
      fillColor: "#f4efe6",
      fillOpacity: 0.18,
    };
    const seongdongStyle = {
      color: "#163129",
      weight: 2.2,
      fillOpacity: 0,
    };
    const rectStyle = {
      weight: 0.35,
      color: "rgba(255,255,255,0.34)",
      fillOpacity: 0.58,
    };

    microMapData.nearbyBoundaries.forEach((district) => {
      district.rings.forEach((ring) => {
        L.polygon(ring, nearbyStyle).addTo(microMap);
      });
    });

    if (microMapData.seongdongBoundary) {
      microMapData.seongdongBoundary.rings.forEach((ring) => {
        L.polygon(ring, seongdongStyle).addTo(microMap);
      });
    }

    microMapData.gridCells.forEach((cell) => {
      const layer = L.rectangle(cell.bounds, {
        ...rectStyle,
        fillColor: colorForMicroRisk(cell.grid_risk_level || cell.risk_level),
      }).addTo(microMap);
      layer.bindTooltip(
        `<div class="micro-grid-tooltip"><strong>${cell.dong || "행정동 매핑 없음"} · 격자위험도 ${cell.grid_risk_level || cell.risk_level}</strong>격자위험도 ${formatGridRisk(cell.grid_risk_score)}<br>계산식 ${formatDongRisk(cell.dong_risk_score)} × (${formatMicroValue(cell.W)} / ${formatMicroValue(cell.dong_weight_sum)})<br>S ${cell.S.toFixed(3)} · P ${cell.P.toFixed(3)}<br>R_sub ${cell.R_sub.toFixed(3)} · R_road ${cell.R_road.toFixed(3)}</div>`,
        { sticky: true }
      );
      layer.on("click", () => {
        if (activeMicroCell) {
          activeMicroCell.setStyle({
            weight: rectStyle.weight,
            color: rectStyle.color,
          });
        }
        layer.setStyle({
          weight: 1.5,
          color: "#163129",
        });
        activeMicroCell = layer;
        state.selectedMicroCell = cell;
        renderMicroSelection(cell);
        if (cell.dong) {
          updateSelection(cell.dong);
        }
      });
    });

    microMap.fitBounds(microMapData.bounds, { padding: [18, 18] });
  }

  function colorForMicroRisk(level) {
    if (level === "상" || level === "고위험") return "#bb3f2a";
    if (level === "중" || level === "중위험") return "#d88c1f";
    return "#2f7a54";
  }

  function buildScopedResponse(record, topic, question) {
    const isMicro = state.mode === "micro" && state.selectedMicroCell;
    const cell = state.selectedMicroCell;
    let microPrefix = "";
    if (isMicro) {
      const spatialType = classifySpatialType(cell);
      microPrefix = `[격자 ID ${cell.id} 분석 컨텍스트]\n이 격자는 ${cell.dong} 내의 '${spatialType.label}' 입지 유형에 속하며, 격자 위험도는 ${cell.grid_risk_score.toFixed(3)}입니다. 상가 수 ${cell.store_count}개, 인접 역(${cell.station_name || "-"})까지 ${cell.station_distance_m.toFixed(0)}m 거리에 위치해 있습니다.\n\n`;

      if (question.includes("왜 위험도가") || question.includes("위험 요인") || question.includes("위험도가 왜")) {
        return `${microPrefix}이 격자의 가장 큰 젠트리피케이션 위험 요인은 상가밀도(S: ${cell.S.toFixed(3)})와 팝업 활동(P: ${cell.P.toFixed(3)})입니다. 격자 가중치 W가 ${cell.W.toFixed(3)}로 산출되어 주변으로의 전조 확산 압력이 높게 작용하고 있습니다.`;
      }
      if (question.includes("입지의 강점") || question.includes("핵심 특징") || question.includes("입지 요인") || (question.includes("공간 특성") && question.includes("대응"))) {
        return `${microPrefix}이 격자의 공간 입지 유형은 '${spatialType.label}'입니다. 강점은 인접역(${cell.station_name || "-"})과의 거리(${cell.station_distance_m.toFixed(0)}m) 및 대로변과의 거리(${cell.road_distance_m.toFixed(0)}m)가 우수하여 유동인구 접근성이 뛰어난 점입니다.`;
      }
      if (question.includes("창업") || question.includes("입지 전략") || question.includes("업종")) {
        return `${microPrefix}이 격자 부문에서 창업 시 유리한 분야는 우수한 대중교통 접근성과 상가밀도(S: ${cell.S.toFixed(3)})를 활용한 F&B 또는 쇼룸 업종입니다. 다만 상권 과밀화가 진행 중이므로 차별화된 아이템 선정이 필수적입니다.`;
      }
      if (question.includes("주의해야") || question.includes("주의") || question.includes("임대료 상승") || question.includes("상권 변화") || question.includes("전망") || question.includes("젠트리피케이션")) {
        return `${microPrefix}이 격자는 전조 위험도가 높게 감지되는 만큼 임대료 상승 속도가 빠를 수 있습니다. 초기 창업 시 장기 임차 계약 확보 및 젠트리피케이션 확산 추이를 면밀히 모니터링해야 합니다.`;
      }
      if (topic === "location_analysis") {
        return `${microPrefix}현재 선택한 격자의 입지 해석 결과: 상가밀도 S(${cell.S.toFixed(3)}), 팝업 P(${cell.P.toFixed(3)}), 역세권 Rsub(${cell.R_sub.toFixed(3)}), 대로변 Rroad(${cell.R_road.toFixed(3)})를 기반으로 우수한 접근성과 인근 상권 연계성을 갖추고 있습니다.`;
      }
      if (topic === "startup_potential") {
        return `${microPrefix}현재 선택한 격자의 창업 가능성 진단 결과: 대중교통 접근성 및 상업 활동 밀도가 평균 이상으로, F&B/쇼룸 등 트렌디 업종에 적합하지만 고정 임차 비용의 변동 가능성에 주의하시기 바랍니다.`;
      }
      if (topic === "market_trend") {
        return `${microPrefix}현재 선택한 격자의 상권 변화 전망: 행정동 위험도(${cell.dong_risk_score.toFixed(1)})와 연동되어 상권 확장 압력이 커지고 있으며, 젠트리피케이션 및 임대료 상승 전조가 점차 가시화되는 단계입니다.`;
      }
      if (topic === "spatial_strategy") {
        return `${microPrefix}현재 선택한 격자의 공간 활용 전략: 우수한 지하철 접근성 및 유동인구를 살려 문화 복합 공간, 단기 팝업 스토어, 또는 젊은 층 타겟 식음료 매장으로 활용하는 것이 매우 유리합니다.`;
      }
    }

    const drivers = formatDrivers(record.top2_drivers);
    const summary = `${record.dong}은 위험도 점수 ${record.risk_score.toFixed(1)}점, 위험등급 ${record.risk_level}, 보조 강도 점수 ${record.intensity_score.toFixed(1)}점입니다. 이 점수는 절대적 위험이 아니라 성동구 내부 상대 비교 기반 전조 탐지 점수입니다.`;
    const modelLine = "이 모델은 성수동만 높게 만드는 방식이 아니라, 성수동에서 주변 지역으로 확산되는 전조를 함께 탐지하도록 설계됐습니다.";

    let answer = "";
    if (question.includes("현재 상태 요약")) {
      answer = `${summary} 주요 기여 변수는 ${drivers}이고, 해석은 ${formatInterpretation(record.interpretation)}`;
    } else if (question.includes("위험으로 나온 이유")) {
      answer = `이 지역이 높게 나온 가장 직접적인 이유는 ${drivers}의 영향이 크게 반영됐기 때문입니다. ${formatInterpretation(record.interpretation)} ${modelLine}`;
    } else if (question.includes("성수동과 인접 지역의 차이")) {
      const seongsu = projected.filter((item) => item.dong.startsWith("성수"));
      const avg = seongsu.reduce((sum, item) => sum + item.risk_score, 0) / seongsu.length;
      answer = `성수권 평균 위험도는 ${avg.toFixed(1)}점입니다. ${record.dong}은 성수권과 비교했을 때 ${record.risk_score >= avg ? "비슷하거나 더 높은 전조 신호" : "다소 낮은 전조 신호"}를 보이며, 차이는 주로 ${drivers}에서 나타납니다. ${modelLine}`;
    } else if (question.includes("가장 큰 위험 요인")) {
      answer = `이 동에서 가장 크게 반영된 위험 요인은 ${drivers}입니다. 특히 소비성향 비율, 유동인구, 회전율, 프랜차이즈비율 같은 항목 중 어떤 값이 상대적으로 높은지가 점수에 직접 영향을 줍니다.`;
    } else if (question.includes("정책적으로 어떤 대응")) {
      answer = `정책 대응은 임대료 안정 장치 검토, 소상공인 보호 장치 강화, 공실률 모니터링, 문화상권 관리, 팝업스토어 관리 체계 정비 순으로 보는 접근이 적절합니다. ${record.dong}은 ${drivers} 영향이 커서 해당 지표와 연결된 정책 우선순위를 먼저 점검하는 편이 좋습니다.`;
    } else if (question.includes("소상공인 관점")) {
      answer = `소상공인 관점에서는 임대차 안정 정보 제공, 상권 변화 상담, 업종 전환 컨설팅, 매출 방어형 지원, 인접 고위험 지역 확산 모니터링이 우선입니다. ${record.dong}은 ${drivers}가 핵심이므로 그 흐름에 맞춘 지원 설계가 필요합니다.`;
    } else if (question.includes("높지만 성수동이 아닌 이유")) {
      answer = `이 모델은 특정 지명을 우대하지 않고, 각 행정동의 상대적 전조 신호를 비교합니다. 따라서 성수동이 아니더라도 ${drivers}가 높게 나타나면 위험도 점수가 높게 산출될 수 있습니다. ${modelLine}`;
    } else if (topic === "comparison") {
      const seongsu = projected.filter((item) => item.dong.startsWith("성수"));
      const nearest = seongsu.slice().sort((a, b) => Math.abs(a.risk_score - record.risk_score) - Math.abs(b.risk_score - record.risk_score))[0];
      answer = `비교 기준으로 보면 성수권에서 가장 비슷한 점수대는 ${nearest.dong}(${nearest.risk_score.toFixed(1)}점)입니다. ${record.dong}의 차이는 ${drivers}에서 설명되는 편입니다. ${modelLine}`;
    } else if (topic === "policy_support") {
      answer = `정책 대응은 임대료 안정, 소상공인 보호, 공실률 모니터링, 문화상권 관리, 팝업스토어 관리 관점에서 묶어 보는 편이 적절합니다. 이 지역은 ${drivers}의 신호가 커서 해당 축과 연계된 대응이 우선입니다.`;
    } else if (topic === "small_business") {
      answer = `소상공인 지원 관점에서는 상권 변화 알림, 임대차 상담, 경영 안정 컨설팅, 소비성향 비율 변화 추적, 인접 고위험 지역 영향 점검이 필요합니다.`;
    } else {
      answer = `주요 기여 변수는 ${drivers}이고, 해석은 ${formatInterpretation(record.interpretation)} 질문 "${question}"도 선택된 지역과 분야 범위 안에서 보면 ${modelLine}`;
    }

    return microPrefix ? microPrefix + answer : answer;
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
      .replaceAll("소비성향(B)", "소비성향 비율")
      .replaceAll("회전율(C)", "회전율")
      .replaceAll("영업기간 역지표(D)", "영업기간 역지표")
      .replaceAll("팝업비율(G1)", "팝업비율")
      .replaceAll("팝업강도(G2)", "팝업강도");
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
    if (geometry.type === "Polygon") return [ringToPath(geometry.coordinates[0], bounds, scale, width, height, pad)];
    if (geometry.type === "MultiPolygon") return geometry.coordinates.map((polygon) => ringToPath(polygon[0], bounds, scale, width, height, pad));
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
