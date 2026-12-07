// 한국어 일정 메모 → 일정 목록. 오프라인 규칙 기반 파서.
// parseSchedule(text, today) → [{title, date, endDate, allDay, start, end, location}]
// 시간이 분명하지 않으면 하루 종일(allDay) 일정.
(function (root) {
  const WD = { 일: 0, 월: 1, 화: 2, 수: 3, 목: 4, 금: 5, 토: 6 };
  const pad = n => String(n).padStart(2, "0");
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const KNUM = { 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10, 열한: 11, 열두: 12 };

  // 날짜 패턴: 각 항목은 [정규식, (match, today) => Date]
  function datePatterns(today) {
    const T = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const upcoming = (m, d) => { // 연도 없는 월/일 → 오늘 이후 가장 가까운 날
      let x = new Date(T.getFullYear(), m - 1, d);
      if (x < T) x = new Date(T.getFullYear() + 1, m - 1, d);
      return x;
    };
    const weekday = (prefix, wd) => {
      const cur = T.getDay();
      // 주는 한국 달력처럼 일요일 시작으로 계산
      const target = (w) => addDays(addDays(T, -cur), w * 7 + wd);
      if (/다다음\s*주/.test(prefix)) return target(2);
      if (/다음\s*주|담주|차주/.test(prefix)) return target(1);
      if (/이번\s*주|금주|이번/.test(prefix)) return target(0);
      if (/지난\s*주/.test(prefix)) return target(-1);
      let diff = (wd - cur + 7) % 7; if (diff === 0) diff = 7; // 오늘 다음의 그 요일
      return addDays(T, diff);
    };
    return [
      [/(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})\s*일?/, m => new Date(+m[1], +m[2] - 1, +m[3])],
      [/(\d{1,2})\s*월\s*(\d{1,2})\s*일/, m => upcoming(+m[1], +m[2])],
      [/(?<![\d:])(\d{1,2})\s*[/.]\s*(\d{1,2})(?![\d:])(?:\s*\([월화수목금토일]\))?/, m => upcoming(+m[1], +m[2])],
      [/오늘|금일/, () => T],
      [/내일|명일/, () => addDays(T, 1)],
      [/모레/, () => addDays(T, 2)],
      [/글피/, () => addDays(T, 3)],
      [/(\d+|한|두|세)\s*일\s*(?:후|뒤)/, m => addDays(T, +m[1] || KNUM[m[1]])],
      [/((?:다다음|다음|이번|지난)\s*주|담주|차주|금주|이번)?\s*([월화수목금토일])\s*요일/, m => weekday(m[1] || "", WD[m[2]])],
      [/((?:다다음|다음|이번|지난)\s*주|담주|차주|금주)\s*([월화수목금토일])(?![가-힣])/, m => weekday(m[1], WD[m[2]])],
      [/(?<![\d가-힣])(\d{1,2})\s*일(?![가-힣\d])/, m => { // "15일" → 이번 달(지났으면 다음 달)
        let x = new Date(T.getFullYear(), T.getMonth(), +m[1]);
        if (x < T) x = new Date(T.getFullYear(), T.getMonth() + 1, +m[1]);
        return x;
      }],
    ];
  }

  function findDate(s, today) {
    let best = null;
    for (const [re, fn] of datePatterns(today)) {
      const m = re.exec(s);
      if (m && (!best || m.index < best.index)) best = { index: m.index, text: m[0], date: fn(m) };
    }
    return best;
  }

  // 시간: "오후 3시 반", "15:30", "아침 9시", "3시~5시", "10:30-12:00"
  const PERIOD = "(오전|오후|아침|점심|낮|저녁|밤|새벽)?";
  const HOUR = "(\\d{1,2}|열두|열한|열|한|두|세|네|다섯|여섯|일곱|여덟|아홉)";
  const ONE_TIME = `${PERIOD}\\s*(?:${HOUR}\\s*시\\s*(?:(\\d{1,2})\\s*분|(반))?|(\\d{1,2}):(\\d{2}))`;
  const TIME_RE = new RegExp(ONE_TIME);
  const RANGE_RE = new RegExp(`${ONE_TIME}\\s*(?:~|-|–|부터|에서)\\s*${ONE_TIME}(?:\\s*까지)?`);

  function toHM(g, inheritPeriod) {
    // g: [period, hourWord, min, half, hh, mm]
    let period = g[0] || inheritPeriod || "";
    let h, mi;
    if (g[4] != null) { h = +g[4]; mi = +g[5]; }
    else { h = /^\d+$/.test(g[1]) ? +g[1] : KNUM[g[1]]; mi = g[2] ? +g[2] : (g[3] ? 30 : 0); }
    if (h == null || h > 24 || mi > 59) return null;
    if (/오후|저녁|밤/.test(period) && h < 12) h += 12;
    else if (/점심|낮/.test(period) && h < 6) h += 12;
    else if (/오전|아침|새벽/.test(period) && h === 12) h = 0;
    else if (!period && g[4] == null && h >= 1 && h <= 6) h += 12; // "3시" → 오후 3시
    if (h === 24) h = 0;
    return { hm: `${pad(h)}:${pad(mi)}`, period };
  }

  function findTime(s) {
    const r = RANGE_RE.exec(s);
    if (r) {
      const a = toHM(r.slice(1, 7));
      const b = a && toHM(r.slice(7, 13), r[7] ? null : a.period);
      if (a && b) {
        let end = b.hm;
        if (end <= a.hm && !r[7] && +end.slice(0, 2) < 12) end = `${pad(+end.slice(0, 2) + 12)}:${end.slice(3)}`;
        return { index: r.index, text: r[0], start: a.hm, end };
      }
    }
    const m = TIME_RE.exec(s);
    if (m && (m[2] || m[6])) {
      const a = toHM(m.slice(1, 7));
      if (a) {
        const [h, mi] = a.hm.split(":").map(Number);
        return { index: m.index, text: m[0], start: a.hm, end: `${pad((h + 1) % 24)}:${pad(mi)}` };
      }
    }
    return null;
  }

  function cleanTitle(s) {
    return s
      .replace(/^[\s\-–•·*>\d.)]+(?=\S)/, m => /\d[.)]/.test(m) ? "" : m.replace(/[\-–•·*>]/g, ""))
      .replace(/\b(에|에서|부터|까지)\s*$/g, "")
      .replace(/^\s*(에|에서|은|는|엔)\s+/, "")
      .replace(/\s*[,;:]\s*$/g, "")
      .replace(/\(\s*\)/g, "")
      .replace(/\s{2,}/g, " ")
      .trim();
  }

  // 메모를 일정 후보 조각으로 나눈다: 줄, 쉼표/세미콜론, " / ", "그리고"
  function segments(text) {
    return text
      .split(/\n|;|\s\/\s|·|•|그리고|, (?=\S)|,(?=\S)|\. (?=\S)/)
      .map(s => s.trim())
      .filter(Boolean);
  }

  function parseSchedule(text, today) {
    today = today || new Date();
    const out = [];
    let lastDate = null;
    for (let seg of segments(text)) {
      let work = seg;
      // 기간: "12/20~12/22", "20일~22일", "12월 20일부터 22일까지"
      let date = null, endDate = null;
      const d1 = findDate(work, today);
      if (d1) {
        date = d1.date;
        work = work.slice(0, d1.index) + " " + work.slice(d1.index + d1.text.length);
        const rest = work.slice(d1.index);
        const rangeHead = /^\s*(?:~|-|–|부터)\s*/.exec(rest);
        if (rangeHead) {
          const after = rest.slice(rangeHead[0].length);
          let d2 = findDate(after, date);
          let len = d2 && d2.index === 0 ? d2.text.length : 0;
          if (!len) { const dd = /^(\d{1,2})\s*일?/.exec(after); if (dd) { d2 = { date: new Date(date.getFullYear(), date.getMonth(), +dd[1]) }; if (d2.date < date) d2.date.setMonth(d2.date.getMonth() + 1); len = dd[0].length; } }
          if (len) {
            endDate = d2.date;
            const cut = d1.index + rangeHead[0].length + len;
            work = work.slice(0, d1.index) + " " + work.slice(cut).replace(/^\s*까지/, "");
          }
        }
      }
      const t = findTime(work);
      if (t) work = work.slice(0, t.index) + " " + work.slice(t.index + t.text.length);
      if (!date && !t) {
        // 날짜도 시간도 없는 조각은 앞 일정의 메모로 붙인다
        if (out.length) { const p = out[out.length - 1]; p.notes = [p.notes, seg].filter(Boolean).join(" "); }
        continue;
      }
      if (!date) date = lastDate || new Date(today.getFullYear(), today.getMonth(), today.getDate());
      lastDate = date;
      // 장소: "@성수", "(장소: …)", "…에서"
      let location = null;
      const at = /@\s*([^\s,]+(?:\s[^\s,@]+)?)/.exec(work) || /장소\s*[:：]\s*([^,)]+)/.exec(work);
      if (at) { location = at[1].trim(); work = work.replace(at[0], " "); }
      else {
        const eseo = /(\S+)\s*에서(?=\s|$)/.exec(work);
        if (eseo) { location = eseo[1]; work = work.replace(eseo[0], " "); }
      }
      let title = cleanTitle(work.replace(/(오전|오후|아침|점심|낮|저녁|밤|새벽)?\s*(쯤|경)(?=\s|$)/g, " "));
      title = title.replace(/^(에|에서|에는)(\s+|$)/, "").replace(/(^|\s+)(에|은|는|쯤)$/, "").trim();
      const untitled = !/[가-힣A-Za-z0-9]/.test(title);
      const ev = { title: untitled ? "" : title, untitled, date: ymd(date), endDate: endDate ? ymd(endDate) : null,
        allDay: !t || !!endDate, start: t && !endDate ? t.start : null, end: t && !endDate ? t.end : null, location, notes: null };
      out.push(ev);
    }
    return out;
  }

  const api = { parseSchedule, ymd };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SchedParser = api;
})(typeof window !== "undefined" ? window : globalThis);
