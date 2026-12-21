/*
 * 생기부 점검 도우미 — PDF 읽기 (PC 안에서만, pdf.js 사용)
 *
 * 나이스에서 PDF로 저장한 출력물을 글자 위치로 줄·칸을 다시 만들어,
 * 엑셀 출력 양식과 같은 방식(parser.parseSheet)으로 읽습니다.
 * 표 제목(번호·성명·특기사항 등)을 찾지 못하면, 영역 제목(창의적 체험활동상황,
 * 세부능력 및 특기사항, 행동특성 및 종합의견 등)으로 나누어 읽습니다.
 */
(function (root) {
  'use strict';
  var P = root.SGB_PARSER || (typeof require !== 'undefined' ? require('./parser.js') : null);

  var HEAD = /^(번호|성명|이름|학년|반|학기|과목|영역|시간|이수시간|특기사항|세부능력및특기사항|행동특성및종합의견|독서활동상황|활동내용|봉사활동실적|수상명|희망분야|학년도|학생개인번호|반\/번호|일자또는기간|장소또는주관기관명)$/;

  // 한 쪽의 글자 조각을 줄(y)로 묶고, 줄 안에서 칸(큰 간격)으로 나눔
  function pageLines(items) {
    var arr = items.filter(function (it) { return it.str && it.str.trim(); }).map(function (it) {
      var t = it.transform, h = Math.abs(t[3]) || Math.abs(t[0]) || 10;
      return { x: t[4], y: t[5], w: it.width || h * it.str.length * 0.9, h: h, s: it.str };
    });
    arr.sort(function (a, b) { return b.y - a.y || a.x - b.x; });
    var lines = [];
    arr.forEach(function (it) {
      var ln = lines.length ? lines[lines.length - 1] : null;
      if (ln && Math.abs(ln.y - it.y) <= Math.max(2, Math.min(ln.h, it.h) * 0.45)) ln.items.push(it);
      else lines.push({ y: it.y, h: it.h, items: [it] });
    });
    lines.forEach(function (ln) {
      ln.items.sort(function (a, b) { return a.x - b.x; });
      var cells = [], cur = null;
      ln.items.forEach(function (it) {
        var gap = cur ? it.x - cur.right : 0;
        if (cur && gap < it.h * 0.8) {
          cur.s += (gap > it.h * 0.2 && !/\s$/.test(cur.s) ? ' ' : '') + it.s;
          cur.right = Math.max(cur.right, it.x + it.w);
        } else {
          cur = { x: it.x, right: it.x + it.w, s: it.s, h: it.h };
          cells.push(cur);
        }
      });
      ln.cells = cells;
      ln.text = cells.map(function (c) { return c.s; }).join(' ');
      ln.right = cells.length ? cells[cells.length - 1].right : 0;
    });
    // 쪽 오른쪽 끝까지 차지 않고 끝난 줄 → 다음 줄은 실제 줄바꿈
    var maxR = lines.reduce(function (m, l) { return Math.max(m, l.right); }, 0);
    lines.forEach(function (l, i) { l._hard = i > 0 && lines[i - 1].right < maxR - lines[i - 1].h * 2.5; });
    return lines;
  }

  function key(s) { return String(s || '').replace(/\s+/g, ''); }

  // 표 제목 줄을 찾아 칸의 왼쪽 위치(기준선) 만들기
  function findAnchors(pages) {
    for (var p = 0; p < pages.length; p++) {
      var lines = pages[p];
      for (var i = 0; i < lines.length; i++) {
        var hits = lines[i].cells.filter(function (c) { return HEAD.test(key(c.s)); });
        if (hits.length >= 2) {
          var hc = lines[i].cells.slice();
          // 두 줄 제목: 바로 아래 줄도 제목 단어면 그 칸 위치도 더함
          var nx = lines[i + 1];
          if (nx && nx.cells.filter(function (c) { return HEAD.test(key(c.s)); }).length >= 2) {
            nx.cells.forEach(function (c) { if (hc.every(function (x) { return Math.abs(x.x - c.x) > c.h; })) hc.push(c); });
          }
          return { page: p, line: i, xs: columnStarts(pages, hc) };
        }
      }
    }
    return null;
  }

  // 칸의 왼쪽 끝: 내용 조각들이 자주 시작하는 x 위치를 모아 정함
  // (제목은 가운데 정렬이라 제목 위치만으로는 칸 경계를 알 수 없음)
  function columnStarts(pages, headCells) {
    var xs = [];
    pages.forEach(function (lines) { lines.forEach(function (ln) { ln.cells.forEach(function (c) { xs.push(c.x); }); }); });
    xs.sort(function (a, b) { return a - b; });
    var clusters = [];
    xs.forEach(function (x) {
      var c = clusters[clusters.length - 1];
      if (c && x - c.max <= 4) { c.max = x; c.n++; c.min = Math.min(c.min, x); } else clusters.push({ min: x, max: x, n: 1 });
    });
    var starts = clusters.filter(function (c) { return c.n >= 3; }).map(function (c) { return c.min; });
    // 제목 칸마다 시작점을 하나씩 갖도록: 앞 제목과 같은 시작점에 걸리면 두 제목 사이 가운데를 경계로 더함
    var hs = headCells.slice().sort(function (a, b) { return a.x - b.x; });
    hs.forEach(function (h, i) {
      var c = -1; starts.forEach(function (x) { if (x <= h.x + 2) c = x; });
      if (c < 0) starts.push(i ? (hs[i - 1].right + h.x) / 2 : h.x - 2);
      else if (i && hs[i - 1].x >= c - 2) starts.push((hs[i - 1].right + h.x) / 2);
      starts.sort(function (a, b) { return a - b; });
    });
    starts.sort(function (a, b) { return a - b; });
    // 너무 가까운 시작점(8pt 이내)은 하나로
    return starts.filter(function (x, i) { return i === 0 || x - starts[i - 1] > 8; });
  }

  function colOf(xs, x) {
    var k = 0;
    for (var i = 0; i < xs.length; i++) if (xs[i] <= x + 2) k = i;
    return k;
  }

  // 줄·칸을 엑셀 시트처럼 2차원 배열로
  // 한 줄의 글자 조각을 칸별로 묶기
  function lineCols(ln, xs) {
    var cols = {};
    ln.items.forEach(function (it) {
      var k = colOf(xs, it.x), c = cols[k];
      if (c) { c.s += (it.x - c.right > it.h * 0.2 && !/\s$/.test(c.s) ? ' ' : '') + it.s; c.right = Math.max(c.right, it.x + it.w); }
      else cols[k] = { x: it.x, right: it.x + it.w, s: it.s, h: it.h };
    });
    return cols;
  }

  function toRows(pages, anchors) {
    var rows = [], xs = anchors.xs;
    var colRight = {}, colChars = {};
    pages.forEach(function (lines) {
      lines.forEach(function (ln) {
        ln.cols = lineCols(ln, xs);
        Object.keys(ln.cols).forEach(function (k) { var c = ln.cols[k]; colRight[k] = Math.max(colRight[k] || 0, c.right); colChars[k] = (colChars[k] || 0) + c.s.length; });
      });
    });
    // 서술 칸(글자가 가장 많은 칸)
    var textK = Object.keys(colChars).sort(function (a, b) { return colChars[b] - colChars[a]; })[0];
    pages.forEach(function (lines, pi) {
      if (pi > 0) rows.push(['/']); // 쪽 넘김 표시 (parser가 쪽 넘김으로 처리)
      var prev = null;
      lines.forEach(function (ln, li) {
        var t = key(ln.text);
        if (/^\d+\/\d+/.test(t) || /^-?\d+-?$/.test(t)) return; // 쪽 번호
        // 표 위쪽 제목·출력일·학급 표시 줄은 한 칸으로
        var isHead = ln.cells.filter(function (c) { return HEAD.test(key(c.s)); }).length >= 2;
        if ((pi === anchors.page && li < anchors.line) || /\d+\s*학년\s*\d+\s*반|^\d{4}\.\d{1,2}\.\d{1,2}|학교생활기록부|사용자명/.test(ln.text) && !isHead) {
          var one = [ln.text]; one._hard = true; one._page = pi + 1; rows.push(one); prev = null; return;
        }
        var row = [], cols = ln.cols;
        var keyCols = Object.keys(cols).filter(function (k) { return k !== textK; });
        Object.keys(cols).forEach(function (k) {
          var c = cols[k];
          // 좁은 칸(영역명 등)이 칸 끝까지 차서 다음 줄로 넘어간 조각이면 윗줄 칸에 이어 붙임
          if (k !== textK && prev && !prev.head && prev.cols[k] && prev.cols[k].right >= (colRight[k] || 0) - c.h * 1.5 && c.s.length <= 6 && keyCols.length === 1) {
            prev.row[+k] = (prev.row[+k] || '') + c.s; return;
          }
          row[+k] = c.s;
        });
        for (var j = 0; j < row.length; j++) if (row[j] === undefined) row[j] = '';
        // 앞 줄 서술 칸이 칸 끝까지 차지 않고 끝났으면 실제 줄바꿈
        var pc = prev && prev.cols[textK];
        row._page = pi + 1;
        row._hard = !!(pc && cols[textK] && pc.right < (colRight[textK] || 0) - pc.h * 2.5);
        rows.push(row);
        prev = { cols: cols, row: row, head: isHead };
      });
    });
    return rows;
  }

  // 표가 아닌 PDF: 영역 제목으로 나누어 읽기
  var SECTION_RE = [
    ['chang', /창의적\s*체험\s*활동\s*상황/],
    ['seteuk', /세부\s*능력\s*및\s*특기\s*사항/],
    ['dokseo', /독서\s*활동\s*상황/],
    ['haengteuk', /행동\s*특성\s*및\s*종합\s*의견/],
    ['bongsa', /봉사\s*활동\s*실적/],
    ['chulgyeol', /출결\s*상황/],
    ['susang', /수상\s*경력/]
  ];
  var CHANG_SUB = [['jayul', /^(?:\d\s*)?자율\s*[·ㆍ.]?\s*자치\s*활동|^(?:\d\s*)?자율\s*활동/], ['dongari', /^(?:\d\s*)?동아리\s*활동/], ['jinro', /^(?:\d\s*)?진로\s*활동/]];
  function sectionMode(pages, fileName) {
    var recs = [], cur = null, area = '', sub = '', grade = '';
    var name = '', cls = '', num = '', curPage = 1;
    function push(a) {
      cur = { page: curPage, year: '', grade: grade, semester: '', cls: cls, num: num, name: name, sid: '', subject: '', area: a, text: '', file: fileName, sheet: 'PDF', row: 0 };
      recs.push(cur);
    }
    pages.forEach(function (lines, pi) {
      curPage = pi + 1;
      lines.forEach(function (ln, li) {
        var t = ln.text.trim();
        if (!t || /^\d+\s*\/\s*\d+/.test(t)) return;
        var nm = t.match(/성\s*명\s*[:：]?\s*([가-힣]{2,5})(?:\s|$)/);
        if (nm) name = nm[1];
        var cn = t.match(/(\d)\s*학년\s*(\d{1,2})\s*반\s*(\d{1,2})\s*번/);
        if (cn) { cls = cn[2]; num = cn[3]; }
        var gm = t.match(/^(?:\[)?\s*(\d)\s*학년\s*(?:\])?$/);
        if (gm) { grade = gm[1]; return; }
        if (/^\d{1,2}\.\s*[가-힣]/.test(t) && t.length < 40 && !SECTION_RE.some(function (x) { return x[1].test(t); })) { area = ''; cur = null; return; }
        for (var i = 0; i < SECTION_RE.length; i++) {
          if (SECTION_RE[i][1].test(t) && t.length < 40) { area = SECTION_RE[i][0]; sub = ''; cur = null; if (area !== 'chang') push(area); return; }
        }
        if (!area) return;
        if (area === 'chang') {
          for (var j = 0; j < CHANG_SUB.length; j++) {
            if (CHANG_SUB[j][1].test(t)) { sub = CHANG_SUB[j][0]; push(sub); t = t.replace(CHANG_SUB[j][1], '').replace(/^\s*\d+(?:\s+|$)/, '').trim(); break; }
          }
          if (!cur) return;
        }
        if (/^희망\s*분야/.test(t) && cur && cur.area === 'jinro') { cur.hopeRow = true; cur.hope = t.replace(/^희망\s*분야\s*[:：]?/, '').trim(); return; }
        if (HEAD.test(key(t))) return;
        cur.pageEnd = curPage;
        cur.text += (cur.text ? (ln._hard ? '\n' : (/[.,)]$/.test(cur.text) ? ' ' : '')) : '') + t;
        cur.joined = true;
      });
    });
    var out = [];
    recs.forEach(function (r) {
      r.text = r.text.trim();
      if (r.area === 'seteuk') {
        var parts = P.splitSubjects ? P.splitSubjects(r.text) : null;
        if (parts) { parts.forEach(function (pt) { var c = Object.assign({}, r); c.subject = pt.subject; c.text = pt.text; out.push(c); }); return; }
      }
      if (r.text || r.area !== 'chang') out.push(r);
    });
    return out;
  }

  function readPages(data, pdfjsLib, opts) {
    var params = { data: data, isEvalSupported: false, disableFontFace: true, useSystemFonts: false, verbosity: 0 };
    if (opts && opts.CMapReaderFactory) params.CMapReaderFactory = opts.CMapReaderFactory;
    if (opts && opts.cMapUrl) { params.cMapUrl = opts.cMapUrl; params.cMapPacked = true; }
    if (opts && opts.standardFontDataUrl) params.standardFontDataUrl = opts.standardFontDataUrl;
    return pdfjsLib.getDocument(params).promise.then(function (doc) {
      var ps = [];
      for (var i = 1; i <= doc.numPages; i++) {
        ps.push(doc.getPage(i).then(function (pg) { return pg.getTextContent(); }).then(function (tc) { return pageLines(tc.items); }));
      }
      return Promise.all(ps).then(function (pages) { doc.destroy(); return pages; });
    });
  }

  function parsePdf(data, fileName, pdfjsLib, opts) {
    return readPages(data, pdfjsLib, opts).then(function (pages) {
      var res = { file: fileName, sheets: [] };
      var total = pages.reduce(function (a, l) { return a + l.length; }, 0);
      if (!total) {
        res.sheets.push({ file: fileName, sheet: 'PDF', records: [], area: '', note: 'PDF에서 글자를 찾지 못했습니다. 스캔한 이미지 PDF는 읽을 수 없습니다. 나이스에서 엑셀로 저장해 주세요.' });
        return res;
      }
      var anchors = findAnchors(pages);
      if (anchors) {
        var rows = toRows(pages, anchors);
        var s = P.parseSheet(rows, 'PDF', fileName, { softWrap: true });
        if (s.records.length) { s.sheet = 'PDF (' + pages.length + '쪽)'; res.sheets.push(s); return res; }
      }
      var recs = sectionMode(pages, fileName);
      res.sheets.push({
        file: fileName, sheet: 'PDF (' + pages.length + '쪽)', records: recs, area: recs.length ? 'chang' : '', areaSource: recs.length ? '영역 제목' : '', roles: { area: 0 },
        note: recs.length ? '' : 'PDF에서 생기부 영역(창의적 체험활동, 세부능력 및 특기사항 등)을 찾지 못했습니다.'
      });
      return res;
    });
  }

  var api = { parsePdf: parsePdf, readPages: readPages, pageLines: pageLines, toRows: toRows, findAnchors: findAnchors, sectionMode: sectionMode };
  root.SGB_PDF = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
