/* =====================================================================
   unsigned 中转站 · klein-bottle.js
   自包含 raw WebGL 克莱因瓶(figure-8 immersion)。
   - 程序化银色 chrome matcap 着色(无外部纹理,CSP 安全)
   - 自动缓慢自旋 + 鼠标/触摸拖拽惯性
   - WebGL 不可用 / prefers-reduced-motion → 优雅回退(静止一帧或隐藏)
   用法: window.UnKlein.mount(canvasEl, { spin: 0.28 })
   无任何网络请求、无依赖。整体包在 try/catch。
   ===================================================================== */
(function () {
  'use strict';
  var W = window, D = document;
  if (W.UnKlein) return;

  function compile(gl, type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      throw new Error('shader: ' + gl.getShaderInfoLog(s));
    }
    return s;
  }

  var VERT = [
    'attribute vec3 aPos;',
    'attribute vec3 aNormal;',
    'uniform mat4 uProj;',
    'uniform mat4 uModel;',
    'uniform mat3 uNormalMat;',
    'varying vec3 vN;',      // view-space normal
    'varying vec3 vViewPos;',
    'void main(){',
    '  vec4 p = uModel * vec4(aPos, 1.0);',
    '  vViewPos = p.xyz;',
    '  vN = normalize(uNormalMat * aNormal);',
    '  gl_Position = uProj * p;',
    '}'
  ].join('\n');

  /* Fragment: 程序化 chrome —— 基于 view-space 法线的 matcap 近似。
     银黑纪律: 冷白高光 + 深黑腹地 + 边缘 fresnel 亮环,无任何色相。 */
  var FRAG = [
    'precision highp float;',
    'varying vec3 vN;',
    'varying vec3 vViewPos;',
    'uniform float uTime;',
    'float spec(vec3 n, vec3 l, float p){ return pow(max(dot(n, normalize(l)), 0.0), p); }',
    'void main(){',
    '  vec3 n = normalize(vN);',
    '  vec3 V = normalize(-vViewPos);',
    '  if (dot(n, V) < 0.0) n = -n;',              // 双面法线朝向相机
    '  float fres = pow(1.0 - max(dot(n, V), 0.0), 2.4);', // 边缘亮环
    '  float base = 0.06 + 0.20 * (n.y * 0.5 + 0.5);',     // 上亮下暗的金属渐层
    '  float key  = spec(n, vec3(0.55, 0.8, 0.6), 42.0) * 0.9;',  // 主高光
    '  float key2 = spec(n, vec3(-0.6, 0.35, 0.7), 90.0) * 0.7;', // 冷侧高光
    '  float rim  = spec(n, vec3(0.0, -0.7, 0.4), 8.0) * 0.10;',  // 底部微反弹',
    '  float band = 0.05 * sin(n.y * 14.0 + uTime * 0.6);',       // 细微流光带',
    '  float lum = base + key + key2 + rim + fres * 0.55 + band;',
    '  lum = clamp(lum, 0.0, 1.0);',
    '  vec3 col = vec3(lum);',
    '  col += fres * vec3(0.12);',                 // 边缘极淡中性亮环,守灰阶无色相纪律
    '  float a = clamp(0.32 + lum * 1.5 + fres * 0.6, 0.0, 1.0);', // 暗腹半透,融入黑场
    '  gl_FragColor = vec4(col, a);',
    '}'
  ].join('\n');

  // figure-8 Klein bottle 参数曲面
  function kleinPoint(u, v, out) {
    var a = 2.2;
    var cu = Math.cos(u), su = Math.sin(u);
    var cu2 = Math.cos(u / 2), su2 = Math.sin(u / 2);
    var sv = Math.sin(v), s2v = Math.sin(2 * v);
    var r = a + cu2 * sv - su2 * s2v;
    out[0] = r * cu;
    out[1] = r * su;
    out[2] = su2 * sv + cu2 * s2v;
  }

  function buildMesh(NU, NV) {
    var positions = [], normals = [], indices = [];
    var p = [0, 0, 0], pu = [0, 0, 0], pv = [0, 0, 0];
    var eps = 0.004;
    var TAU = Math.PI * 2;
    for (var i = 0; i <= NU; i++) {
      var u = (i / NU) * TAU;
      for (var j = 0; j <= NV; j++) {
        var v = (j / NV) * TAU;
        kleinPoint(u, v, p);
        kleinPoint(u + eps, v, pu);
        kleinPoint(u, v + eps, pv);
        var du = [pu[0] - p[0], pu[1] - p[1], pu[2] - p[2]];
        var dv = [pv[0] - p[0], pv[1] - p[1], pv[2] - p[2]];
        // n = du × dv
        var nx = du[1] * dv[2] - du[2] * dv[1];
        var ny = du[2] * dv[0] - du[0] * dv[2];
        var nz = du[0] * dv[1] - du[1] * dv[0];
        var ln = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        positions.push(p[0], p[1], p[2]);
        normals.push(nx / ln, ny / ln, nz / ln);
      }
    }
    var row = NV + 1;
    for (i = 0; i < NU; i++) {
      for (var jj = 0; jj < NV; jj++) {
        var a0 = i * row + jj;
        var b0 = a0 + 1;
        var c0 = a0 + row;
        var d0 = c0 + 1;
        indices.push(a0, c0, b0, b0, c0, d0);
      }
    }
    return { positions: positions, normals: normals, indices: indices };
  }

  // 极简 4x4 / 3x3 矩阵工具
  function perspective(fovy, aspect, near, far) {
    var f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
    return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0];
  }
  function mul(a, b) {
    var o = new Array(16);
    for (var r = 0; r < 4; r++) for (var c = 0; c < 4; c++) {
      o[r * 4 + c] = a[c] * b[r * 4] + a[4 + c] * b[r * 4 + 1] + a[8 + c] * b[r * 4 + 2] + a[12 + c] * b[r * 4 + 3];
    }
    return o;
  }
  function rotX(a) { var c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]; }
  function rotY(a) { var c = Math.cos(a), s = Math.sin(a); return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]; }
  function trans(x, y, z) { return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]; }
  function normalMat3(m) {
    // 对本项目(纯旋转+平移,无非等比缩放)取左上 3x3 即可
    return [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]];
  }

  function mount(canvas, opts) {
    opts = opts || {};
    if (canvas.__unKleinMounted) return null;   // 幂等: 同一 canvas 不重复挂载监听/rAF
    canvas.__unKleinMounted = true;
    var spinSpeed = opts.spin != null ? opts.spin : 0.28;
    var reduced = false;
    try { reduced = W.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}

    var gl = null;
    try {
      gl = canvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: false }) ||
           canvas.getContext('experimental-webgl', { alpha: true, antialias: true, premultipliedAlpha: false });
    } catch (e) {}
    if (!gl) { canvas.setAttribute('data-un-klein', 'fallback'); return null; }

    var prog;
    try {
      prog = gl.createProgram();
      gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERT));
      gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('link');
    } catch (e) { canvas.setAttribute('data-un-klein', 'fallback'); return null; }

    var mesh = buildMesh(160, 44);
    var posBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.positions), gl.STATIC_DRAW);
    var normBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.normals), gl.STATIC_DRAW);
    var idxBuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
    var Index = mesh.positions.length / 3 > 65535 ? Uint32Array : Uint16Array;
    var use32 = Index === Uint32Array;
    var ext32 = use32 ? gl.getExtension('OES_element_index_uint') : true;
    if (use32 && !ext32) { mesh = buildMesh(120, 40); Index = Uint16Array; use32 = false;
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.positions), gl.STATIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, normBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.normals), gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
    }
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Index(mesh.indices), gl.STATIC_DRAW);
    var idxCount = mesh.indices.length;

    var aPos = gl.getAttribLocation(prog, 'aPos');
    var aNormal = gl.getAttribLocation(prog, 'aNormal');
    var uProj = gl.getUniformLocation(prog, 'uProj');
    var uModel = gl.getUniformLocation(prog, 'uModel');
    var uNormalMat = gl.getUniformLocation(prog, 'uNormalMat');
    var uTime = gl.getUniformLocation(prog, 'uTime');

    var dpr = Math.min(W.devicePixelRatio || 1, 2);
    var proj;
    function resize() {
      var w = canvas.clientWidth || 320, h = canvas.clientHeight || 320;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);
      proj = perspective(0.72, w / h, 0.1, 100);
    }
    resize();
    var ro;
    try { ro = new ResizeObserver(resize); ro.observe(canvas); } catch (e) { W.addEventListener('resize', resize); }

    // 交互: 拖拽旋转 + 惯性
    var rotXv = -0.35, rotYv = 0.4, velY = 0, velX = 0, dragging = false, lastX = 0, lastY = 0;
    function down(x, y) { dragging = true; lastX = x; lastY = y; velX = velY = 0; }
    function move(x, y) {
      if (!dragging) return;
      var dx = x - lastX, dy = y - lastY; lastX = x; lastY = y;
      rotYv += dx * 0.008; rotXv += dy * 0.008; velY = dx * 0.008; velX = dy * 0.008;
    }
    function up() { dragging = false; }
    canvas.addEventListener('mousedown', function (e) { down(e.clientX, e.clientY); });
    W.addEventListener('mousemove', function (e) { move(e.clientX, e.clientY); });
    W.addEventListener('mouseup', up);
    canvas.addEventListener('touchstart', function (e) { if (e.touches[0]) down(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
    canvas.addEventListener('touchmove', function (e) { if (e.touches[0]) move(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
    canvas.addEventListener('touchend', up);

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);

    var raf = 0, t0 = null, running = false, firstDrawn = false;
    var docVisible = !D.hidden, inView = true, lost = false;
    function maybeStart() { if (docVisible && inView && !lost) start(); else stop(); }
    function frame(ts) {
      raf = 0;
      if (!running) return;
      if (t0 == null) t0 = ts;
      var t = (ts - t0) / 1000;
      if (!dragging) {
        rotYv += (reduced ? 0 : spinSpeed) * 0.016 + velY;
        rotXv += velX;
        velY *= 0.94; velX *= 0.94;
      }
      rotXv = Math.max(-1.2, Math.min(1.2, rotXv));
      var model = mul(trans(0, 0, -7.2), mul(rotY(rotYv), rotX(rotXv)));
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(prog);
      gl.uniformMatrix4fv(uProj, false, new Float32Array(proj));
      gl.uniformMatrix4fv(uModel, false, new Float32Array(model));
      gl.uniformMatrix3fv(uNormalMat, false, new Float32Array(normalMat3(model)));
      gl.uniform1f(uTime, t);
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
      gl.enableVertexAttribArray(aPos); gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
      gl.enableVertexAttribArray(aNormal); gl.vertexAttribPointer(aNormal, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
      gl.drawElements(gl.TRIANGLES, idxCount, use32 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, 0);
      // 只有首帧真正绘制成功后才置 ready(此时才隐藏旋转 logo 回退、露出画布)
      if (!firstDrawn) { firstDrawn = true; try { canvas.setAttribute('data-un-klein', 'ready'); } catch (e) {} }
      if (reduced && !dragging && Math.abs(velY) < 0.0001 && Math.abs(velX) < 0.0001) { running = false; return; }
      raf = W.requestAnimationFrame(frame);
    }
    function start() { if (running || lost) return; running = true; t0 = null; raf = W.requestAnimationFrame(frame); }
    function stop() { running = false; if (raf) { W.cancelAnimationFrame(raf); raf = 0; } }

    // 合并「标签页可见」与「在视口内」: 二者同真才跑,杜绝切回标签页后在视口外空转 rAF
    D.addEventListener('visibilitychange', function () { docVisible = !D.hidden; maybeStart(); });
    // WebGL context 丢失 → 停并回退到旋转 logo(CSS 默认可见,attr 移除 ready 即自动重现)
    canvas.addEventListener('webglcontextlost', function (e) {
      try { e.preventDefault(); } catch (_e) {}
      lost = true; stop();
      try { canvas.setAttribute('data-un-klein', 'fallback'); } catch (_e2) {}
    }, false);
    // 视口外 → 停(IntersectionObserver 省电)
    try {
      var io = new IntersectionObserver(function (es) {
        for (var k = 0; k < es.length; k++) { inView = es[k].isIntersecting; }
        maybeStart();
      }, { threshold: 0.01 });
      io.observe(canvas);
    } catch (e) { inView = true; maybeStart(); }
    if (reduced) { maybeStart(); } // 画一帧后自停
    return { start: start, stop: stop };
  }

  W.UnKlein = { mount: function (c, o) { try { return mount(c, o); } catch (e) { if (c) c.setAttribute('data-un-klein', 'fallback'); return null; } } };
})();
