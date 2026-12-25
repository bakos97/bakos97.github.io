/* WebGL2 view of a hole: terrain, water, sky, trees and flag. Also renders the overhead map base. */
(function (root) {
  'use strict';
  var Golf = root.Golf, DEG = Math.PI / 180;

  var NOISE = [
    'float hash(vec2 p){p=fract(p*vec2(.1031,.1130));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*37.7);}',
    'float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}',
    'float fbm(vec2 p){return vn(p)*.5+vn(p*2.1+7.)*.28+vn(p*4.3+3.)*.15+vn(p*8.7)*.07;}'
  ].join('\n');

  var SKY = [
    'uniform vec3 uSun;',
    'vec3 skyColor(vec3 d,float t){',
    '  float h=max(d.z,0.);',
    '  vec3 c=mix(vec3(.80,.86,.90),vec3(.29,.52,.80),pow(clamp(h*1.7,0.,1.),.6));',
    '  float s=max(dot(d,uSun),0.);',
    '  c+=vec3(1.,.82,.55)*(pow(s,350.)*1.6+pow(s,10.)*.16);',
    '  if(d.z>.02){vec2 p=d.xy/(d.z+.12)*1.3+t*.006;float k=smoothstep(.50,.78,fbm(p));c=mix(c,vec3(1.,.985,.96)*(.86+.14*vn(p*3.)),k*.8*smoothstep(.02,.2,d.z));}',
    '  return c;}'
  ].join('\n');

  var TERRAIN_V = [
    '#version 300 es', 'precision highp float;',
    'layout(location=0) in vec3 aPos;layout(location=1) in vec3 aNor;',
    'uniform mat4 uVP;uniform vec4 uMap;uniform vec4 uMapS;uniform float uOrtho;',
    'out vec3 vP;out vec3 vN;',
    'void main(){vP=aPos;vN=aNor;',
    '  if(uOrtho>.5){vec2 d=aPos.xy-uMap.xy;vec2 r=vec2(d.x*uMap.z-d.y*uMap.w,d.x*uMap.w+d.y*uMap.z);gl_Position=vec4(r*uMapS.xy+uMapS.zw,-aPos.z*.002,1.);}',
    '  else gl_Position=uVP*vec4(aPos,1.);}'
  ].join('\n');

  var TERRAIN_F = [
    '#version 300 es', 'precision highp float;',
    'in vec3 vP;in vec3 vN;out vec4 o;',
    'uniform sampler2D uF0,uF1;uniform vec4 uRect;uniform vec3 uEye;uniform vec2 uPin;uniform float uOrtho,uTime,uAngle;',
    NOISE, SKY,
    'float mask(float d,float w){return 1.-smoothstep(-w,w,d);}',
    'void main(){',
    '  vec2 p=vP.xy,uv=(p-uRect.xy+.5)/uRect.zw;',
    '  vec2 e=max(uRect.xy-p,p-(uRect.xy+uRect.zw-1.));float out_=max(e.x,e.y);',
    '  vec4 a=(texture(uF0,uv)-.50196)*32.;vec4 b=texture(uF1,uv);',
    '  float far=smoothstep(-4.,0.,out_);a=mix(a,vec4(16.),far);float shade=b.g*(1.-far);float tee=mix((b.r-.50196)*32.,16.,far);',
    '  float dist=uOrtho>.5?0.:length(vP-uEye);float near=1.-smoothstep(6.,45.,dist);',
    '  float w=max(.06,max(fwidth(p.x),fwidth(p.y))*.7);',
    '  float n=fbm(p*.11),m=fbm(p*.9+4.),fine=vn(p*9.),blade=vn(p*vec2(46.,38.));',
    // Rough
    '  vec3 c=mix(vec3(.135,.225,.065),vec3(.235,.315,.105),n*.75+m*.35);',
    '  c=mix(c,vec3(.36,.36,.16),smoothstep(.60,.85,fbm(p*.045+9.))*.45);',
    '  c*=.80+.28*fine;c*=mix(1.,.62+.72*blade,near);',
    // First cut and fairway with mowing stripes
    '  float ca=cos(uAngle),sa=sin(uAngle);vec2 q=vec2(p.x*ca-p.y*sa,p.x*sa+p.y*ca);',
    '  float st=smoothstep(-.12,.12,sin(q.x*.5236))*.5+smoothstep(-.12,.12,sin(q.y*.5236))*.5;',
    '  vec3 fw=mix(vec3(.205,.375,.105),vec3(.285,.460,.140),st)*(.90+.18*m)*(.95+.09*fine)*mix(1.,.86+.28*blade,near);',
    '  float edge=vn(p*1.3)*.5-.25;',
    '  c=mix(c,mix(c,fw,.45),mask(a.r-1.8+edge,w+.2));',
    '  c=mix(c,fw,mask(a.r+edge*.4,w+.05));',
    '  c=mix(c,fw*1.06,mask(tee,w));',
    // Fringe and green
    '  c=mix(c,fw*vec3(.96,1.0,.95),mask(a.g-1.6,w));',
    '  float gs=smoothstep(-.1,.1,sin(q.x*3.4));',
    '  vec3 gr=mix(vec3(.325,.525,.185),vec3(.375,.575,.215),gs)*(.95+.09*m)*mix(1.,.95+.10*blade,near);',
    '  c=mix(c,gr,mask(a.g,w));',
    // Sand
    '  vec3 sd=vec3(.80,.72,.55)*(.90+.12*m)*(.95+.09*sin((p.x*.6+p.y+n*4.)*9.)*near);',
    '  float sm=mask(a.b,w);c=mix(c,vec3(.13,.17,.06),mask(abs(a.b-.12)-.22,w+.05)*.75);c=mix(c,sd*mix(.70,1.,smoothstep(0.,-1.1,a.b)),sm);',
    // Light
    '  vec3 N=normalize(vN);float l=max(dot(N,uSun),0.);',
    '  c*=(vec3(.44,.50,.60)+vec3(1.12,1.0,.80)*l*(1.-shade*.85));',
    // Water
    '  float wm=mask(a.a,w);',
    '  if(wm>0.){',
    '    c=mix(c,c*.55,mask(a.a-.7,.5)*.6);',
    '    vec2 r=p*.55+vec2(uTime*.22,uTime*.13);',
    '    vec3 wn=normalize(vec3((vn(r*2.)-.5)*.14+(vn(r*5.1+3.)-.5)*.10,(vn(r*2.+9.)-.5)*.14+(vn(r*5.1+17.)-.5)*.10,1.));',
    '    vec3 v=uOrtho>.5?vec3(0.,0.,-1.):normalize(vP-uEye);vec3 rf=reflect(v,wn);rf.z=abs(rf.z);',
    '    float fr=.04+.96*pow(1.-max(dot(-v,wn),0.),5.);',
    '    vec3 deep=mix(vec3(.07,.17,.17),vec3(.04,.115,.15),smoothstep(0.,-7.,a.a));if(uOrtho>.5)deep=mix(vec3(.13,.29,.33),vec3(.075,.20,.27),smoothstep(0.,-8.,a.a))*(.93+.14*vn(p*.5));',
    '    vec3 wc=mix(deep,skyColor(rf,uTime)*.88,clamp(fr,0.,1.));',
    '    c=mix(c,wc,wm);}',
    // Cup
    '  float cd=length(p-uPin);if(uOrtho<.5)c=mix(c,vec3(.03),1.-smoothstep(.050,.050+w*.5+.006,cd));',
    '  if(uOrtho<.5)c=mix(c,vec3(.70,.79,.85),1.-exp(-pow(dist/900.,1.5)));',
    '  o=vec4(pow(clamp(c,0.,1.),vec3(.84)),1.);}'
  ].join('\n');

  var SKY_V = '#version 300 es\nprecision highp float;out vec2 v;void main(){v=vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.;gl_Position=vec4(v,.99999,1.);}';
  var SKY_F = ['#version 300 es', 'precision highp float;in vec2 v;out vec4 o;uniform vec3 uFwd,uRight,uUp;uniform vec2 uTan;uniform float uTime;', NOISE, SKY,
    'void main(){vec3 d=normalize(uFwd+uRight*v.x*uTan.x+uUp*v.y*uTan.y);vec3 c=skyColor(d,uTime);',
    '  float az=atan(d.x,d.y);float hill=.018+.022*vn(vec2(az*5.+20.,1.))+.010*vn(vec2(az*19.,4.));',
    '  c=mix(c,mix(vec3(.43,.53,.55),vec3(.60,.70,.76),smoothstep(0.,.04,d.z)),(1.-smoothstep(hill-.002,hill+.002,d.z)));',
    '  o=vec4(pow(c,vec3(.84)),1.);}'].join('\n');

  var TREE_V = [
    '#version 300 es', 'precision highp float;',
    'layout(location=0) in vec2 aC;layout(location=1) in vec4 iP;layout(location=2) in vec4 iS;',
    'uniform mat4 uVP;uniform vec3 uEye;uniform vec3 uFocus;out vec2 vT;out float vL;out float vD;',
    'void main(){vec2 d=iP.xy-uEye.xy;float l=length(d);vec2 r=vec2(d.y,-d.x)/max(l,.01);',
    // Hide trees that would stand between the camera and the ball.
    '  vec2 f=uFocus.xy-uEye.xy;float fl=max(length(f),.01);float al=dot(d,f)/fl;float sd=abs(d.x*f.y-d.y*f.x)/fl;',
    '  float hide=(l<7.||(al>-2.&&al<fl&&sd<iS.x*.6+1.))?0.:1.;',
    '  vec3 p=vec3(iP.xy+r*aC.x*iS.x*hide,iP.z-.25+aC.y*iS.y*hide);',
    '  vT=vec2((aC.x+.5+iS.z)*.25,1.-aC.y);vL=iS.w;vD=length(p-uEye);gl_Position=uVP*vec4(p,1.);}'
  ].join('\n');
  var TREE_F = [
    '#version 300 es', 'precision highp float;in vec2 vT;in float vL;in float vD;out vec4 o;uniform sampler2D uT;',
    'void main(){vec4 t=texture(uT,vT);if(t.a<.42)discard;vec3 c=t.rgb/max(t.a,.01)*vL;',
    '  c=mix(c,vec3(.70,.79,.85),1.-exp(-pow(vD/900.,1.5)));o=vec4(pow(c,vec3(.84)),1.);}'
  ].join('\n');

  var FLAT_V = '#version 300 es\nprecision highp float;layout(location=0) in vec3 aPos;layout(location=1) in vec3 aCol;uniform mat4 uVP;out vec3 vC;void main(){vC=aCol;gl_Position=uVP*vec4(aPos,1.);}';
  var FLAT_F = '#version 300 es\nprecision highp float;in vec3 vC;out vec4 o;void main(){o=vec4(vC,1.);}';

  function program(gl, vs, fs) {
    var p = gl.createProgram();
    [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(function (a) {
      var s = gl.createShader(a[0]); gl.shaderSource(s, a[1]); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    });
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    var u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (var i = 0; i < n; i++) { var name = gl.getActiveUniform(p, i).name; u[name] = gl.getUniformLocation(p, name); }
    return { p: p, u: u };
  }

  // Paints four tree species into one atlas.
  function treeAtlas() {
    var c = document.createElement('canvas'), W = 256, H = 512, r = Golf.physics.rng(5);
    c.width = W * 4; c.height = H;
    var g = c.getContext('2d');
    function leaf(x, y, s, base, light) {
      var k = 0.62 + light * 0.75 + (r() - 0.5) * 0.22;
      g.fillStyle = 'rgb(' + base.map(function (v) { return Math.round(Math.min(255, v * k)); }).join(',') + ')';
      g.beginPath(); g.ellipse(x, y, s, s * 0.62, r() * 3, 0, 7); g.fill();
    }
    function trunk(cx, w, top, col) {
      var gr = g.createLinearGradient(cx - w, 0, cx + w, 0);
      gr.addColorStop(0, col[0]); gr.addColorStop(1, col[1]); g.fillStyle = gr;
      g.beginPath(); g.moveTo(cx - w, H); g.lineTo(cx - w * 0.4, top); g.lineTo(cx + w * 0.4, top); g.lineTo(cx + w, H); g.fill();
    }
    var i, a, b, y, x;
    // Spruce
    trunk(128, 8, 200, ['#5b4735', '#2f241b']);
    for (i = 0; i < 5200; i++) {
      var t = Math.pow(r(), 0.62), tier = (t * 11) % 1, hw = 8 + t * 88 * (0.66 + 0.40 * tier);
      a = r() * 2 - 1; x = 128 + a * hw; y = 12 + t * 452 + Math.abs(a) * 14;
      leaf(x, y, 3 + r() * 4, [58, 88, 48], 0.55 - a * 0.42 - tier * 0.28);
    }
    // Pine
    trunk(W + 128, 9, 90, ['#a8714a', '#5f3b26']);
    for (i = 0; i < 46; i++) {
      var ph = r() * 6.28, rr = Math.sqrt(r()), px = W + 128 + Math.cos(ph) * rr * 82, py = 128 + Math.sin(ph) * rr * 108;
      for (var j = 0; j < 90; j++) { a = r() * 6.28; b = Math.sqrt(r()) * 27; leaf(px + Math.cos(a) * b, py + Math.sin(a) * b * 0.55, 2.5 + r() * 3.4, [82, 108, 58], 0.45 - (px - W - 128) / 260 - Math.sin(a) * b / 60); }
    }
    // Birch
    trunk(2 * W + 128, 6, 60, ['#ece8df', '#a5a097']);
    g.fillStyle = '#38332d'; for (i = 0; i < 16; i++) g.fillRect(2 * W + 123 + r() * 6, 300 + r() * 200, 3 + r() * 4, 2);
    for (i = 0; i < 4600; i++) {
      a = r() * 6.28; b = Math.sqrt(r()); var lump = 0.80 + 0.20 * Math.sin(a * 5 + 1) * Math.cos(a * 3);
      x = 2 * W + 128 + Math.cos(a) * b * 92 * lump; y = 206 + Math.sin(a) * b * 194 * lump;
      if (vnoise(x * 0.045, y * 0.045) < 0.30) continue;
      leaf(x, y, 2.4 + r() * 3.2, [118, 142, 62], 0.5 - Math.cos(a) * b * 0.32 - Math.sin(a) * b * 0.25);
    }
    // Oak
    trunk(3 * W + 128, 13, 260, ['#6d5a48', '#3a2f26']);
    for (i = 0; i < 40; i++) {
      ph = r() * 6.28; rr = Math.sqrt(r()); px = 3 * W + 128 + Math.cos(ph) * rr * 86; py = 200 + Math.sin(ph) * rr * 158;
      for (j = 0; j < 130; j++) { a = r() * 6.28; b = Math.sqrt(r()) * 33; leaf(px + Math.cos(a) * b, py + Math.sin(a) * b * 0.85, 2.8 + r() * 4, [84, 116, 48], 0.48 - (px - 3 * W - 128) / 300 - Math.sin(a) * b / 62); }
    }
    return c;
    function vnoise(u, v) { return 0.5 + 0.5 * Math.sin(u * 2.1 + Math.sin(v * 1.7) * 2) * Math.cos(v * 2.3 + u); }
  }

  function create(canvas) {
    var gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
    if (!gl) return null;
    var terrain = program(gl, TERRAIN_V, TERRAIN_F), sky = program(gl, SKY_V, SKY_F), tree = program(gl, TREE_V, TREE_F), flat = program(gl, FLAT_V, FLAT_F);
    var sun = [-0.62, 0.36, 0.70], sl = Math.sqrt(sun[0] * sun[0] + sun[1] * sun[1] + sun[2] * sun[2]);
    sun = sun.map(function (v) { return v / sl; });
    var tv = gl.createVertexArray(), tvb = gl.createBuffer(), tib = gl.createBuffer(), count = 0;
    var trv = gl.createVertexArray(), quad = gl.createBuffer(), inst = gl.createBuffer(), treeCount = 0;
    var fv = gl.createVertexArray(), fvb = gl.createBuffer(), empty = gl.createVertexArray();
    var tex = [gl.createTexture(), gl.createTexture(), gl.createTexture()], hole = null, last = null;
    var aniso = gl.getExtension('EXT_texture_filter_anisotropic');

    gl.bindTexture(gl.TEXTURE_2D, tex[2]);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, treeAtlas());
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LOD, 4);
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);

    gl.bindVertexArray(trv);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.5, 0, 0.5, 0, -0.5, 1, 0.5, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, inst);
    [1, 2].forEach(function (l) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 32, (l - 1) * 16); gl.vertexAttribDivisor(l, 1); });
    gl.bindVertexArray(fv);
    gl.bindBuffer(gl.ARRAY_BUFFER, fvb);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    gl.bindVertexArray(null);

    function lines(a, b, step) {
      var out = [], v;
      [900, 500, 280, 160, 90, 50, 26, 12].forEach(function (d) { out.push(a - d); });
      for (v = a; v < b; v += step) out.push(v);
      out.push(b);
      [12, 26, 50, 90, 160, 280, 500, 900].forEach(function (d) { out.push(b + d); });
      return out;
    }

    function setHole(h) {
      hole = h;
      var xs = lines(h.x0, h.x1, 2), ys = lines(h.y0, h.y1, 2), nx = xs.length, ny = ys.length, v = new Float32Array(nx * ny * 6), i, j, k = 0, gr = [0, 0];
      for (j = 0; j < ny; j++) for (i = 0; i < nx; i++) {
        var x = xs[i], y = ys[j], out = Math.max(h.x0 - x, x - h.x1, h.y0 - y, y - h.y1, 0);
        h.land.grad(x, y, gr);
        var l = Math.sqrt(gr[0] * gr[0] + gr[1] * gr[1] + 1);
        v[k++] = x; v[k++] = y; v[k++] = h.land.height(x, y) + Math.min(1, out / 200) * 5 * Math.sin(x * 0.01 + y * 0.013);
        v[k++] = -gr[0] / l; v[k++] = -gr[1] / l; v[k++] = 1 / l;
      }
      var idx = new Uint32Array((nx - 1) * (ny - 1) * 6);
      for (j = 0, k = 0; j < ny - 1; j++) for (i = 0; i < nx - 1; i++) {
        var a = j * nx + i; idx[k++] = a; idx[k++] = a + 1; idx[k++] = a + nx; idx[k++] = a + 1; idx[k++] = a + nx + 1; idx[k++] = a + nx;
      }
      count = idx.length;
      gl.bindVertexArray(tv);
      gl.bindBuffer(gl.ARRAY_BUFFER, tvb); gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, tib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
      gl.bindVertexArray(null);

      var N = h.W * h.H, d0 = new Uint8Array(N * 4), d1 = new Uint8Array(N * 4), f = h.fields;
      function enc(s) { return Math.max(0, Math.min(255, Math.round(s * 8 + 128))); }
      for (i = 0; i < N; i++) {
        d0[i * 4] = enc(f.fairway[i]); d0[i * 4 + 1] = enc(f.green[i]); d0[i * 4 + 2] = enc(f.sand[i]); d0[i * 4 + 3] = enc(f.water[i]);
        d1[i * 4] = enc(f.tee[i]); d1[i * 4 + 1] = Math.round(h.shade[i] * 255);
      }
      [d0, d1].forEach(function (d, n) {
        gl.bindTexture(gl.TEXTURE_2D, tex[n]);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, h.W, h.H, 0, gl.RGBA, gl.UNSIGNED_BYTE, d);
        [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(function (w) { gl.texParameteri(gl.TEXTURE_2D, w, gl.CLAMP_TO_EDGE); });
        [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach(function (w) { gl.texParameteri(gl.TEXTURE_2D, w, gl.LINEAR); });
      });

      // Instances: the hole's own trees, then a backdrop wood outside the playable area.
      var r = Golf.physics.rng(31 + h.index), data = [];
      function add(x, y, z, tall, s) { data.push(x, y, z, 0, tall * [0.42, 0.52, 0.54, 0.80][s], tall, s, 0.80 + r() * 0.36); }
      h.trees.forEach(function (t) { add(t.x, t.y, t.z, t.h, t.s); });
      for (i = 0; i < 900; i++) {
        var bx = h.x0 - 130 + r() * (h.W + 260), by = h.y0 - 60 + r() * (h.H + 210);
        if (bx > h.x0 - 3 && bx < h.x1 + 3 && by > h.y0 - 3 && by < h.y1 + 3) continue;
        if (h.ob && bx > h.x1 && bx < h.x1 + 14) continue;
        add(bx, by, h.land.height(bx, by), 11 + r() * 9, (r() * 3.4) | 0);
      }
      treeCount = data.length / 8;
      gl.bindBuffer(gl.ARRAY_BUFFER, inst); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    }

    function size(w, h) { if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } gl.viewport(0, 0, w, h); }

    function drawTerrain(ortho, t) {
      var u = terrain.u;
      gl.uniform1f(u.uOrtho, ortho); gl.uniform1f(u.uTime, t);
      gl.uniform1i(u.uF0, 0); gl.uniform1i(u.uF1, 1);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex[0]);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tex[1]);
      gl.uniform4f(u.uRect, hole.x0, hole.y0, hole.W, hole.H);
      gl.uniform2f(u.uPin, hole.pin.x, hole.pin.y);
      gl.uniform3fv(u.uSun, sun); gl.uniform1f(u.uAngle, 0.5 + hole.index * 0.2);
      gl.bindVertexArray(tv); gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, 0);
    }

    // view: { cx, cy, angle (radians, direction that points up), scale (px per metre), px, py (screen position of cx,cy) }
    function renderMap(view, w, h, target) {
      var ow = canvas.width, oh = canvas.height;
      size(w, h);
      gl.enable(gl.DEPTH_TEST); gl.clearColor(0.1, 0.15, 0.06, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(terrain.p);
      gl.uniform4f(terrain.u.uMap, view.cx, view.cy, Math.cos(view.angle), Math.sin(view.angle));
      gl.uniform4f(terrain.u.uMapS, 2 * view.scale / w, 2 * view.scale / h, 2 * view.px / w - 1, 1 - 2 * view.py / h);
      drawTerrain(1, 0);
      target.drawImage(canvas, 0, 0);
      size(ow, oh);
      if (last) render(last);
    }

    // cam: { x, y, z, yaw, pitch (radians), fov (vertical, radians), w, h, time, focus, wind }
    function render(cam) {
      last = cam;
      size(cam.w, cam.h);
      var cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch), cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
      var F = [sy * cp, cy * cp, sp], R = [cy, -sy, 0], U = [-sy * sp, -cy * sp, cp];
      var ty = Math.tan(cam.fov / 2), tx = ty * cam.w / cam.h, n = 0.15, f = 2500;
      var e = [cam.x, cam.y, cam.z], dot = function (a) { return a[0] * e[0] + a[1] * e[1] + a[2] * e[2]; };
      var A = (f + n) / (f - n), B = -2 * f * n / (f - n);
      cam.F = F; cam.R = R; cam.U = U; cam.tx = tx; cam.ty = ty;
      var vp = new Float32Array([
        R[0] / tx, U[0] / ty, F[0] * A, F[0], R[1] / tx, U[1] / ty, F[1] * A, F[1], R[2] / tx, U[2] / ty, F[2] * A, F[2],
        -dot(R) / tx, -dot(U) / ty, -dot(F) * A + B, -dot(F)
      ]);
      gl.enable(gl.DEPTH_TEST); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      gl.useProgram(terrain.p); gl.uniformMatrix4fv(terrain.u.uVP, false, vp); gl.uniform3fv(terrain.u.uEye, e);
      drawTerrain(0, cam.time);

      gl.useProgram(tree.p); gl.uniformMatrix4fv(tree.u.uVP, false, vp); gl.uniform3fv(tree.u.uEye, e);
      gl.uniform3f(tree.u.uFocus, cam.focus.x, cam.focus.y, 0); gl.uniform1i(tree.u.uT, 0);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex[2]);
      gl.bindVertexArray(trv); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, treeCount);

      drawFlag(vp, e, R, ty * 2 / cam.h, cam);

      gl.depthFunc(gl.LEQUAL);
      gl.useProgram(sky.p);
      gl.uniform3fv(sky.u.uFwd, F); gl.uniform3fv(sky.u.uRight, R); gl.uniform3fv(sky.u.uUp, U);
      gl.uniform2f(sky.u.uTan, tx, ty); gl.uniform1f(sky.u.uTime, cam.time); gl.uniform3fv(sky.u.uSun, sun);
      gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.depthFunc(gl.LESS); gl.bindVertexArray(null);
    }

    function drawFlag(vp, e, R, px, cam) {
      var v = [], p = hole.pin, z = hole.land.height(p.x, p.y), d = Math.sqrt(Math.pow(p.x - e[0], 2) + Math.pow(p.y - e[1], 2)), w = Math.max(0.012, d * px * 0.9);
      function quad(x, y, z0, z1, hw, c) {
        var a = [x - R[0] * hw, y - R[1] * hw], b = [x + R[0] * hw, y + R[1] * hw];
        [[a, z0], [b, z0], [a, z1], [b, z0], [b, z1], [a, z1]].forEach(function (q) { v.push(q[0][0], q[0][1], q[1], c[0], c[1], c[2]); });
      }
      if (d > 2.5) {
        quad(p.x, p.y, z, z + 2.3, w, [0.96, 0.94, 0.86]);
        var wx = cam.wind.x, wy = cam.wind.y, ws = Math.sqrt(wx * wx + wy * wy) || 1, across = (wx * R[0] + wy * R[1]) / ws, dir = across < 0 ? -1 : 1;
        var len = Math.max(0.35, Math.abs(across)) * 0.75 * Math.max(1, d * px * 14 / 0.75) * dir, tall = Math.max(0.5, d * px * 9);
        var sag = 0.25 * Math.max(0, 1 - ws / 5) * tall, wave = Math.sin(cam.time * 7) * 0.04 * tall;
        var tip = [p.x + R[0] * len, p.y + R[1] * len, z + 2.3 - tall / 2 - sag + wave];
        [[p.x, p.y, z + 2.3], [p.x, p.y, z + 2.3 - tall], tip].forEach(function (q) { v.push(q[0], q[1], q[2], 0.93, 0.20, 0.30); });
      }
      if (hole.ob) for (var y = hole.y0 + 10; y < hole.y1; y += 18) {
        var ds = Math.sqrt(Math.pow(hole.x1 - e[0], 2) + Math.pow(y - e[1], 2)), sz = hole.land.height(hole.x1, y);
        quad(hole.x1, y, sz, sz + 1.1, Math.max(0.05, ds * px * 0.8), [0.97, 0.97, 0.97]);
      }
      if (!v.length) return;
      gl.useProgram(flat.p); gl.uniformMatrix4fv(flat.u.uVP, false, vp);
      gl.bindVertexArray(fv); gl.bindBuffer(gl.ARRAY_BUFFER, fvb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.DYNAMIC_DRAW);
      gl.drawArrays(gl.TRIANGLES, 0, v.length / 6);
    }

    // World point to pixels in the last rendered view, or null when behind the camera.
    function project(x, y, z) {
      var c = last; if (!c || !c.F) return null;
      var dx = x - c.x, dy = y - c.y, dz = z - c.z, f = dx * c.F[0] + dy * c.F[1] + dz * c.F[2];
      if (f < 0.2) return null;
      return { x: c.w / 2 * (1 + (dx * c.R[0] + dy * c.R[1] + dz * c.R[2]) / f / c.tx), y: c.h / 2 * (1 - (dx * c.U[0] + dy * c.U[1] + dz * c.U[2]) / f / c.ty), d: f, k: c.h / 2 / c.ty / f };
    }
    return { setHole: setHole, render: render, renderMap: renderMap, project: project, gl: gl };
  }

  Golf.scene = { create: create, DEG: DEG };
})(window);
