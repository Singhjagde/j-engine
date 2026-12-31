// J Engine web renderer (WebGL2). Draws the numbers written by engine/frame.blood.
// Slots are explained in docs/FRAME.md. This file knows nothing about game rules.
(function () {
'use strict'

const HEADER = 96, LAMPS = 96, BATCHES = 160, INST = 2080, STRIDE = 24
const SHADOW = 2048

const COMMON = `
uniform vec3 uTop, uHorizon, uGround, uSunDir, uSunColor, uCam;
uniform float uTime, uSunPower;
uniform int uLook;
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*noise(p); p=p*2.03+17.1; a*=.5; } return s; }
vec3 skyBase(vec3 d){
  vec3 c = mix(uHorizon, uTop, pow(max(d.y,0.),.55));
  return mix(c, uGround, smoothstep(0.,-.22,d.y));
}
`

const MESH_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec2 aUv;
layout(location=3) in vec4 aCol; layout(location=4) in float aCap;
layout(location=5) in vec4 iR0; layout(location=6) in vec4 iR1; layout(location=7) in vec4 iR2;
layout(location=8) in vec4 iCol; layout(location=9) in vec4 iMat; layout(location=10) in vec4 iSize;
uniform mat4 uView, uProj; uniform vec2 uSnap;
out vec3 vPos, vNor, vLocal, vLocalNor; out vec2 vUv; out vec4 vCol; flat out vec4 vMat; flat out vec4 vSize; out float vDepth;
void main(){
  vec3 p=aPos, n=aNor;
  if(aCap!=0.){ p.y=(p.y*iSize.x+aCap*max(iSize.y-iSize.x,0.)*.5)/iSize.y; n*=iSize.xyz; }
  vec4 q=vec4(p,1.);
  vPos=vec3(dot(iR0,q),dot(iR1,q),dot(iR2,q));
  vec3 m=n/(iSize.xyz*iSize.xyz);
  vNor=normalize(vec3(dot(iR0.xyz,m),dot(iR1.xyz,m),dot(iR2.xyz,m)));
  vLocal=p*iSize.xyz; vLocalNor=aNor; vUv=aUv;
  int bits=int(iSize.w+.5), frames=max((bits/1024)&1023,1); if((bits&1)==1) vUv.x=1.-vUv.x; if(frames>1) vUv.x=(clamp(vUv.x,.002,.998)+float((bits/2)&511))/float(frames); vCol=iCol*aCol; vMat=iMat; vSize=iSize;
  vec4 v=uView*vec4(vPos,1.); vDepth=-v.z; gl_Position=uProj*v;
  if(uSnap.x>0.){ vec2 s=gl_Position.xy/gl_Position.w; s=floor(s*uSnap+.5)/uSnap; gl_Position.xy=s*gl_Position.w; }
}`

const MESH_FS = `#version 300 es
precision highp float; precision highp sampler2DShadow;
in vec3 vPos, vNor, vLocal, vLocalNor; in vec2 vUv; in vec4 vCol; flat in vec4 vMat; flat in vec4 vSize; in float vDepth;
uniform sampler2DShadow uShadow; uniform sampler2D uImage; uniform float uHasImage; uniform int uRound;
uniform mat4 uLight; uniform float uShadowOn, uFog, uFlat; uniform int uLampCount; uniform vec4 uLampPos[8]; uniform vec4 uLampCol[8];
out vec4 oCol;
${COMMON}
// Smooth 0/1 line of half-width w around multiples of 1, filtered by pixel size.
float lineAt(vec2 p, float w){ vec2 f=abs(fract(p-.5)-.5), d=max(fwidth(p),vec2(1e-5)); vec2 l=1.-smoothstep(vec2(w)-d*.7,vec2(w)+d*.7,f); return max(l.x,l.y)*clamp(1.2-max(d.x,d.y)*1.6,0.,1.); }
// Returns tint in rgb and height in a; rough is changed in place.
vec4 pattern(int s, vec2 p, inout float rough, inout float metal){
  if(s==1){ vec2 w=max(fwidth(p),vec2(1e-5)); vec2 i=2.*(abs(fract((p-.5*w)*.5)-.5)-abs(fract((p+.5*w)*.5)-.5))/w; float c=.5-.5*i.x*i.y; return vec4(vec3(mix(.62,1.,c)),.5); }
  if(s==2){ float a=lineAt(p,.018), b=lineAt(p*4.,.03)*.35; return vec4(vec3(1.-.55*max(a,b)),1.-a*.5); }
  if(s==3){ vec2 q=p*vec2(2.,4.); float row=floor(q.y); q.x+=mod(row,2.)*.5; vec2 id=vec2(floor(q.x),row); float m=lineAt(q,.05);
    float t=.78+.34*hash(id)+.1*(noise(p*22.)-.5); rough=mix(rough,.95,m); return vec4(mix(vec3(t,t*.97,t*.94),vec3(.72,.70,.68),m),mix(.8+.2*noise(p*16.),.15,m)); }
  if(s==4){ vec2 q=p*vec2(4.,.5); float col=floor(q.x); q.y+=hash(vec2(col,3.))*7.; vec2 id=vec2(col,floor(q.y)); float g=fbm(vec2(p.x*26.+hash(id)*40.,p.y*2.2)); float m=lineAt(q*vec2(1.,1.),.025);
    float t=.72+.3*hash(id+9.)+.32*(g-.5); return vec4(vec3(t,t*.96,t*.9)*(1.-.55*m),mix(.6+.35*g,.1,m)); }
  if(s==5){ vec2 q=p*1.3; float a=fbm(q), b=fbm(q*3.7+5.); float crack=smoothstep(.02,.07,abs(fbm(q*.9+20.)-.47)); float t=.62+.5*a+.22*(b-.5); rough=min(1.,rough+.12*b); return vec4(vec3(t,t,t*1.01)*mix(.72,1.,crack),a*.7+b*.3*crack); }
  if(s==6){ float seam=lineAt(p,.012); vec2 c=abs(fract(p)-.5); float rivet=1.-smoothstep(.018,.026,length(c-.44)); float br=noise(vec2(p.x*3.,p.y*110.)); float scratch=fbm(p*5.);
    rough=clamp(rough+.16*(br-.5)+.2*(scratch-.5),.05,1.); metal=max(metal,.75); return vec4(vec3(.9+.1*br)*(1.-.6*seam)*(.86+.24*scratch),mix(.6,.0,seam)+rivet*.35); }
  if(s==7){ float a=fbm(p*1.1), b=noise(p*14.), c=noise(p*46.); float t=.55+.5*a+.3*(b-.5)+.28*(c-.5); return vec4(t*mix(.85,1.18,a),t,t*.8,b*.5+c*.5); }
  if(s==8){ vec2 q=p*2.; float m=lineAt(q,.025); float t=.9+.12*hash(floor(q)); rough=mix(rough,.95,m); return vec4(mix(vec3(t),vec3(.55),m),mix(.8,.2,m)); }
  if(s==9){ float d=p.x+p.y; float w=max(fwidth(d),1e-5); float t=smoothstep(.25-w,.25+w,abs(fract(d)-.5)); return vec4(vec3(mix(.12,1.,t)),.5); }
  return vec4(1.,1.,1.,.5);
}
float shadowAt(vec3 p, vec3 n){
  if(uShadowOn<.5) return 1.;
  float slope=1.-max(dot(n,uSunDir),0.);
  vec4 s=uLight*vec4(p+n*(.03+.07*slope),1.); vec3 c=s.xyz/s.w*.5+.5;
  float edge=max(abs(c.x-.5),abs(c.y-.5))*2.; if(edge>=1.||c.z>=1.) return 1.;
  c.z-=.00035; float r=0.; float px=1./${SHADOW}.;
  if(uLook==2){ r=texture(uShadow,c); }
  else { float wide=uLook==1?1.5:1.1; for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++) r+=texture(uShadow,vec3(c.xy+vec2(x,y)*px*wide,c.z)); r/=9.; }
  return mix(r,1.,smoothstep(.85,1.,edge));
}
float ggx(float nh,float r){ float a=r*r; a*=a; float d=nh*nh*(a-1.)+1.; return a/(3.14159*d*d+1e-6); }
vec3 lit(vec3 n,vec3 v,vec3 l,vec3 light,vec3 base,vec3 f0,float rough,float metal){
  float nl=max(dot(n,l),0.); if(nl<=0.) return vec3(0.);
  vec3 h=normalize(l+v); float nh=max(dot(n,h),0.), nv=max(dot(n,v),1e-3), vh=max(dot(v,h),0.);
  float k=(rough+1.)*(rough+1.)/8.; float g=1./((nl*(1.-k)+k)*(nv*(1.-k)+k)*4.);
  vec3 f=f0+(1.-f0)*pow(1.-vh,5.);
  return ((1.-f)*(1.-metal)*base/3.14159+min(ggx(nh,rough)*g,60.)*f)*light*nl;
}
void main(){
  vec4 col=vCol; float metal=vMat.x, rough=max(vMat.y,.04), glow=vMat.z; int surf=int(vMat.w+.5);
  if(uHasImage>.5){
    vec4 t;
    if(vSize.w>=1048576.){ vec3 a=abs(vLocalNor); bool up=a.y>=a.x&&a.y>=a.z, side=a.x>=a.z; vec2 z=up?vSize.xz:side?vSize.zy:vSize.xy; vec2 q=(up?vLocal.xz:side?vec2(vLocal.z,-vLocal.y):vec2(vLocal.x,-vLocal.y))+z*.5;
      q=clamp(q,vec2(.002),z-.002); t=textureGrad(uImage,fract(q),dFdx(q),dFdy(q)); }
    else t=texture(uImage,clamp(vUv,.001,.999));
    col*=t; if(col.a<.02) discard;
  }
  vec3 n=normalize(vNor); if(!gl_FrontFacing) n=-n;
  vec3 v=normalize(uCam-vPos);
  if(surf>0){
    vec3 a=abs(vLocalNor); vec2 p; vec4 t;
    bool up=uRound==0?a.y>=a.x&&a.y>=a.z:uRound==1&&a.y>.9;
    if(uRound>0&&!up&&(surf==5||surf==7)){
      // Natural surfaces on round shapes blend three flat projections, so no seam shows.
      vec3 w=pow(a,vec3(4.)); w/=w.x+w.y+w.z; float r=rough; p=vLocal.xy;
      t=pattern(surf,vLocal.zy+7.,r,metal)*w.x+pattern(surf,vLocal.xz+3.,r,metal)*w.y+pattern(surf,p,rough,metal)*w.z;
    } else {
      if(up){ p=vLocal.xz+.5*vec2(mod(floor(vSize.x+.5),2.),mod(floor(vSize.z+.5),2.)); }
      else if(uRound>0){ p=vec2(vUv.x*max(1.,floor(3.14159*vSize.x+.5)),uRound==2?-vUv.y*1.5708*vSize.y:vLocal.y); }
      else if(a.x>=a.z){ p=vLocal.zy; } else { p=vLocal.xy; }
      t=pattern(surf,p,rough,metal);
    }
    col.rgb*=t.rgb;
    if(uLook!=2&&uFlat<.5&&surf>2&&surf!=9){
      float fade=clamp(1.-max(fwidth(p.x),fwidth(p.y))*14.,0.,1.);
      if(fade>0.){
        vec3 dp1=dFdx(vPos), dp2=dFdy(vPos); float h1=dFdx(t.a), h2=dFdy(t.a);
        vec3 r1=cross(dp2,n), r2=cross(n,dp1); float det=dot(dp1,r1);
        vec3 g=sign(det)*(h1*r1+h2*r2); float amt=uLook==1?.012:.006;
        n=normalize(mix(n,normalize(abs(det)*n-g*amt),fade));
      }
    }
  }
  vec3 base=col.rgb;
  if(uFlat>.5){
    float s=.82+.3*dot(n,normalize(vec3(-.35,.7,.62)));
    oCol=vec4(base*(s+glow),col.a); return;
  }
  float ndv=max(dot(n,v),0.);
  float sh=shadowAt(vPos,normalize(vNor));
  vec3 sun=uSunColor*uSunPower*(uLook==1?1.55:1.);
  vec3 amb=mix(uGround,mix(uHorizon,uTop,.45),n.y*.5+.5);
  vec3 c;
  if(uLook==1){
    vec3 f0=mix(vec3(.04),base,metal);
    c=lit(n,v,uSunDir,sun*sh,base,f0,rough,metal);
    vec3 r=reflect(-v,n); vec3 env=mix(skyBase(r),amb,rough*rough);
    env+=uSunColor*uSunPower*.12*pow(max(dot(r,uSunDir),0.),mix(400.,6.,rough))*sh*(1.-rough);
    vec3 f=f0+(max(vec3(1.-rough),f0)-f0)*pow(1.-ndv,5.);
    c+=base*(1.-metal)*(1.-f)*amb*.5+env*f*mix(1.,.45,rough);
    for(int i=0;i<uLampCount;i++){ vec3 d=uLampPos[i].xyz-vPos; float l=length(d); float at=clamp(1.-pow(l/uLampPos[i].w,4.),0.,1.); at=at*at/(l*l+.6); c+=lit(n,v,d/max(l,1e-3),uLampCol[i].rgb*at*4.,base,f0,rough,metal); }
  } else {
    float nl=dot(n,uSunDir); float d;
    if(uLook==0) d=(smoothstep(-.02,.10,nl)*.62+smoothstep(.40,.52,nl)*.38)*sh;
    else d=floor(clamp(nl,0.,1.)*sh*5.+.5)/5.;
    vec3 tint=mix(vec3(1.),vec3(.86,.9,1.12),uLook==0?1.:0.);
    c=base*(sun*d*.30+amb*tint*.72);
    vec3 h=normalize(uSunDir+v); float sp=pow(max(dot(n,h),0.),mix(220.,10.,rough));
    if(uLook==0){ sp=smoothstep(.45,.55,sp)*(1.-rough)*.9; c+=sun*sp*sh*mix(vec3(.35),base,metal);
      vec3 r=reflect(-v,n); c=mix(c,skyBase(r)*mix(vec3(1.),base,.85),metal*(1.-rough)*.65);
      c+=mix(uHorizon,uSunColor,.4)*pow(1.-ndv,3.5)*.32*(.35+.65*sh)*(n.y*.35+.65); }
    else { c+=sun*floor(sp*3.)/3.*(1.-rough)*.3*sh; }
    for(int i=0;i<uLampCount;i++){ vec3 q=uLampPos[i].xyz-vPos; float l=length(q); float at=clamp(1.-l/uLampPos[i].w,0.,1.); at*=at; float w=max(dot(n,q/max(l,1e-3))*.75+.25,0.); if(uLook==0) w=smoothstep(.05,.35,w)*.55+w*.45; c+=base*uLampCol[i].rgb*at*w*.55; }
  }
  c+=base*glow;
  float fog=1.-exp(-pow(vDepth*uFog,1.4)); vec3 dir=-v; vec3 fc=skyBase(vec3(dir.x,max(dir.y,.02),dir.z));
  fc+=uSunColor*.25*pow(max(dot(dir,uSunDir),0.),6.)*min(uSunPower,3.)*.33;
  c=mix(c,fc,clamp(fog,0.,1.));
  oCol=vec4(c,col.a);
}`

const DEPTH_FS = `#version 300 es
precision mediump float; void main(){}`

const FULL_VS = `#version 300 es
out vec2 vUv; void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); vUv=p; gl_Position=vec4(p*2.-1.,.99999,1.); }`

const SKY_FS = `#version 300 es
precision highp float; in vec2 vUv; out vec4 oCol; uniform vec3 uRight, uUp, uFwd; uniform vec2 uTan; uniform float uFlat;
${COMMON}
void main(){
  if(uFlat>.5){ oCol=vec4(mix(uHorizon,uTop,smoothstep(0.,1.,vUv.y)),1.); return; }
  vec2 q=vUv*2.-1.; vec3 d=normalize(uFwd+uRight*q.x*uTan.x+uUp*q.y*uTan.y);
  vec3 c=skyBase(d); float s=max(dot(d,uSunDir),0.);
  float power=min(uSunPower,4.)*.33;
  c+=uSunColor*power*(pow(s,8.)*.18+pow(s,90.)*.35);
  if(uSunPower>0.) c+=uSunColor*uSunPower*smoothstep(uLook==1?.99955:.9988,uLook==1?.9998:.9991,s)*(uLook==1?6.:2.2);
  if(d.y>.02&&uLook!=2){
    vec2 p=d.xz/(d.y+.18)*1.15+uTime*.006; float f=fbm(p*1.6);
    float w=uLook==0?smoothstep(.54,.60,f)*.85:smoothstep(.46,.86,f)*.7;
    vec3 cl=mix(uHorizon*1.05,vec3(1.)*(.55+.45*min(uSunPower,2.))*mix(vec3(1.),uSunColor,.5),smoothstep(.45,.8,fbm(p*1.6+uSunDir.xz*.25)*.6+.4*f));
    c=mix(c,cl,w*smoothstep(.02,.22,d.y));
  }
  oCol=vec4(c,1.);
}`

const AO_FS = `#version 300 es
precision highp float; in vec2 vUv; out vec4 oCol; uniform sampler2D uDepth; uniform vec2 uTan, uPix; uniform mat4 uProj;
float lin(float z){ float n=(z-.051)/.949*2.-1.; return uProj[3][2]/(n+uProj[2][2]); }
vec3 at(vec2 uv){ float z=lin(texture(uDepth,uv).r); return vec3((uv*2.-1.)*uTan*z,-z); }
void main(){
  float raw=texture(uDepth,vUv).r; if(raw>=.9999||raw<.051){ oCol=vec4(1.); return; }
  vec3 p=at(vUv); vec2 e=uPix;
  vec3 a=at(vUv+vec2(e.x,0.))-p, b=p-at(vUv-vec2(e.x,0.)), c=at(vUv+vec2(0.,e.y))-p, d=p-at(vUv-vec2(0.,e.y));
  vec3 n=normalize(cross(abs(a.z)<abs(b.z)?a:b,abs(c.z)<abs(d.z)?c:d));
  float rot=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.2832, occ=0.; float R=.55; vec2 sc=R/(uTan*max(-p.z,.2))*.5;
  for(int i=0;i<12;i++){ float f=(float(i)+.5)/12.; float t=rot+float(i)*2.39996; vec2 o=vec2(cos(t),sin(t))*f*sc; vec3 s=at(vUv+o)-p; float l=length(s); occ+=max(dot(n,s)/max(l,1e-3)-.12,0.)*smoothstep(R*1.6,R*.3,l); }
  oCol=vec4(vec3(clamp(1.-occ/12.*2.1,0.,1.)),1.);
}`

const DOWN_FS = `#version 300 es
precision highp float; in vec2 vUv; out vec4 oCol; uniform sampler2D uTex; uniform vec2 uPix; uniform float uFirst;
vec3 s(vec2 o){ vec3 c=min(texture(uTex,vUv+o*uPix).rgb,vec3(24.)); if(uFirst>.5){ float l=max(c.r,max(c.g,c.b)); c*=uFirst>1.5?smoothstep(1.1,2.2,l):smoothstep(.95,1.9,l); c/=1.+l*.12; } return c; }
void main(){ oCol=vec4((s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)))*.2+s(vec2(0))*.2,1.); }`

const UP_FS = `#version 300 es
precision highp float; in vec2 vUv; out vec4 oCol; uniform sampler2D uTex; uniform vec2 uPix;
void main(){ vec3 c=vec3(0.); for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++) c+=texture(uTex,vUv+vec2(x,y)*uPix).rgb*float((2-abs(x))*(2-abs(y))); oCol=vec4(c/16.,1.); }`

const FINAL_FS = `#version 300 es
precision highp float; in vec2 vUv; out vec4 oCol;
uniform sampler2D uTex, uBloom, uAo, uDepth; uniform vec2 uPix; uniform mat4 uProj; uniform float uExposure, uFlat, uTime, uUseAo; uniform int uLook;
float lin(float z){ float n=(z-.051)/.949*2.-1.; return uProj[3][2]/(n+uProj[2][2]); }
vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
vec3 toScreen(vec3 c){ return mix(c*12.92,1.055*pow(max(c,vec3(0.)),vec3(1./2.4))-.055,step(.0031308,c)); }
void main(){
  vec3 c=texture(uTex,vUv).rgb;
  if(uUseAo>.5){ vec2 e=uPix*2.; float a=(texture(uAo,vUv+vec2(-e.x,-e.y)).r+texture(uAo,vUv+vec2(e.x,-e.y)).r+texture(uAo,vUv+vec2(-e.x,e.y)).r+texture(uAo,vUv+e).r)*.25; c*=mix(1.,a,uLook==1?.9:.7); }
  if(uLook==0&&uFlat<.5){
    float d=texture(uDepth,vUv).r;
    if(d>.051){ float z=lin(d); vec2 e=uPix*1.1; float l=lin(texture(uDepth,vUv-vec2(e.x,0.)).r), r=lin(texture(uDepth,vUv+vec2(e.x,0.)).r), u=lin(texture(uDepth,vUv+vec2(0.,e.y)).r), b=lin(texture(uDepth,vUv-vec2(0.,e.y)).r);
      float k=max(abs(l+r-2.*z),abs(u+b-2.*z))/z; c*=1.-.55*smoothstep(.02,.07,k)*smoothstep(70.,20.,z); }
  }
  c+=texture(uBloom,vUv).rgb*(uLook==1?.55:uLook==0?.6:.4);
  c*=uExposure;
  if(uFlat>.5) c=min(c,vec3(1.));
  else if(uLook==1) c=aces(c*.84);
  else { vec3 t=c/(c*.62+.55); float g=dot(t,vec3(.3,.59,.11)); c=mix(vec3(g),t,uLook==0?1.16:1.05); }
  c=toScreen(clamp(c,0.,1.));
  vec2 q=vUv-.5; if(uFlat<.5) c*=1.-dot(q,q)*(uLook==1?.55:.28);
  if(uLook==1) c+=(fract(sin(dot(gl_FragCoord.xy+uTime*60.,vec2(12.9898,78.233)))*43758.5453)-.5)*.022;
  if(uLook==2){ ivec2 i=ivec2(gl_FragCoord.xy)&3; int m[16]=int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5); float b=(float(m[i.y*4+i.x])+.5)/16.-.5; vec3 lv=vec3(31.,31.,31.); c=floor(c*lv+b+.5)/lv; }
  oCol=vec4(c,1.);
}`

const COPY_FS = `#version 300 es
precision mediump float; in vec2 vUv; out vec4 oCol; uniform sampler2D uTex; void main(){ oCol=texture(uTex,vUv); }`

// ---- shapes: each vertex is pos3 nor3 uv2 col4 cap1 -------------------------------------------
function builder () {
  const v = [], ix = []
  return {
    v, ix,
    add (p, n, u, cap = 0) { v.push(p[0], p[1], p[2], n[0], n[1], n[2], u[0], u[1], 1, 1, 1, 1, cap); return v.length / 13 - 1 },
    tri (a, b, c) { ix.push(a, b, c) },
  }
}
function boxMesh () {
  const b = builder()
  const faces = [[[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]], [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]]]
  for (const [n, r, u] of faces) {
    const k = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => b.add([0, 1, 2].map(i => (n[i] + r[i] * x + u[i] * y) / 2), n, [(x + 1) / 2, (1 - y) / 2]))
    b.tri(k[0], k[1], k[2]); b.tri(k[0], k[2], k[3])
  }
  return b
}
function roundMesh (capsule) {
  const b = builder(), S = 32, R = capsule ? 17 : 20, at = []
  for (let j = 0; j <= R; j++) {
    // A capsule repeats its middle ring so the two halves can move apart.
    const half = (R + 1) / 2
    const lat = capsule ? (j < half ? j / (half - 1) * Math.PI / 2 : Math.PI / 2 + (j - half) / (half - 1) * Math.PI / 2) : j / R * Math.PI
    const cap = capsule ? (j < half ? 1 : -1) : 0
    at.push([])
    for (let i = 0; i <= S; i++) {
      const a = i / S * Math.PI * 2, n = [Math.sin(lat) * Math.sin(a), Math.cos(lat), Math.sin(lat) * Math.cos(a)]
      at[j].push(b.add(n.map(x => x / 2), n, [i / S, j / R], cap))
    }
  }
  for (let j = 0; j < R; j++) for (let i = 0; i < S; i++) { const p = at[j][i], q = at[j + 1][i], r = at[j + 1][i + 1], s = at[j][i + 1]; b.tri(p, q, r); b.tri(p, r, s) }
  return b
}
function tubeMesh (cone) {
  const b = builder(), S = 40, ny = cone ? Math.SQRT1_2 * Math.SQRT1_2 : 0
  for (let i = 0; i < S; i++) {
    const a = i / S * Math.PI * 2, c = (i + 1) / S * Math.PI * 2, m = (a + c) / 2
    const dir = t => [Math.sin(t), 0, Math.cos(t)], nor = t => { const d = dir(t), l = Math.hypot(1, ny); return [d[0] / l, ny / l, d[2] / l] }
    const lo = t => { const d = dir(t); return [d[0] / 2, -0.5, d[2] / 2] }, hi = t => { const d = dir(t); return cone ? [0, 0.5, 0] : [d[0] / 2, 0.5, d[2] / 2] }
    const p = b.add(lo(a), nor(a), [i / S, 1]), q = b.add(lo(c), nor(c), [(i + 1) / S, 1]), r = b.add(hi(c), nor(cone ? m : c), [(i + 1) / S, 0]), s = b.add(hi(a), nor(cone ? m : a), [i / S, 0])
    b.tri(p, q, r); if (!cone) b.tri(p, r, s)
    const cap = (y, n, flip) => { const o = b.add([0, y, 0], n, [0.5, 0.5]), x = b.add([dir(a)[0] / 2, y, dir(a)[2] / 2], n, [0, 0]), z = b.add([dir(c)[0] / 2, y, dir(c)[2] / 2], n, [1, 0]); flip ? b.tri(o, z, x) : b.tri(o, x, z) }
    cap(-0.5, [0, -1, 0], true); if (!cone) cap(0.5, [0, 1, 0], false)
  }
  return b
}
function quadMesh () {
  const b = builder(), k = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => b.add([x / 2, y / 2, 0], [0, 0, 1], [(x + 1) / 2, (1 - y) / 2]))
  b.tri(k[0], k[1], k[2]); b.tri(k[0], k[2], k[3]); return b
}

// ---- .glb models -------------------------------------------------------------------------------
function mul4 (a, b) { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o }
function nodeMatrix (n) {
  if (n.matrix) return n.matrix
  const [x, y, z, w] = n.rotation || [0, 0, 0, 1], s = n.scale || [1, 1, 1], t = n.translation || [0, 0, 0]
  return [(1 - 2 * (y * y + z * z)) * s[0], 2 * (x * y + z * w) * s[0], 2 * (x * z - y * w) * s[0], 0, 2 * (x * y - z * w) * s[1], (1 - 2 * (x * x + z * z)) * s[1], 2 * (y * z + x * w) * s[1], 0, 2 * (x * z + y * w) * s[2], 2 * (y * z - x * w) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0, t[0], t[1], t[2], 1]
}
async function readGlb (buf) {
  const dv = new DataView(buf)
  if (buf.byteLength < 20 || dv.getUint32(0, true) !== 0x46546C67) throw Error('not a .glb file')
  const jl = dv.getUint32(12, true), g = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jl))), bin = 20 + jl + 8
  const read = i => {
    const a = g.accessors[i], n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type], T = { 5120: [Int8Array, 'getInt8', 127], 5121: [Uint8Array, 'getUint8', 255], 5122: [Int16Array, 'getInt16', 32767], 5123: [Uint16Array, 'getUint16', 65535], 5125: [Uint32Array, 'getUint32', 1], 5126: [Float32Array, 'getFloat32', 1] }[a.componentType]
    const out = new Float64Array(a.count * n); if (a.bufferView === undefined) return out
    if (a.sparse) throw Error('sparse data is not supported')
    const bv = g.bufferViews[a.bufferView], size = T[0].BYTES_PER_ELEMENT, step = bv.byteStride || size * n, base = bin + (bv.byteOffset || 0) + (a.byteOffset || 0)
    for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) out[k * n + c] = dv[T[1]](base + k * step + c * size, true) / (a.normalized ? T[2] : 1)
    return out
  }
  const parts = [], lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
  const visit = (i, m) => {
    const n = g.nodes[i], w = mul4(m, nodeMatrix(n))
    if (n.mesh !== undefined) for (const pr of g.meshes[n.mesh].primitives) {
      if (pr.mode !== undefined && pr.mode !== 4) continue
      if (pr.extensions && pr.extensions.KHR_draco_mesh_compression) throw Error('Draco compression is not supported; export without it')
      const pos = read(pr.attributes.POSITION), cnt = pos.length / 3, nor = pr.attributes.NORMAL !== undefined ? read(pr.attributes.NORMAL) : null, uv = pr.attributes.TEXCOORD_0 !== undefined ? read(pr.attributes.TEXCOORD_0) : null
      let ix = pr.indices !== undefined ? Array.from(read(pr.indices)) : [...Array(cnt).keys()]
      const mat = (g.materials || [])[pr.material] || {}, pbr = mat.pbrMetallicRoughness || {}, col = pbr.baseColorFactor || [1, 1, 1, 1]
      const P = [], N = []
      for (let k = 0; k < cnt; k++) {
        const [x, y, z] = [pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]]
        const q = [0, 1, 2].map(r => w[r] * x + w[4 + r] * y + w[8 + r] * z + w[12 + r]); P.push(q)
        for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], q[c]); hi[c] = Math.max(hi[c], q[c]) }
        if (nor) { const t = [0, 1, 2].map(r => w[r] * nor[k * 3] + w[4 + r] * nor[k * 3 + 1] + w[8 + r] * nor[k * 3 + 2]), l = Math.hypot(...t) || 1; N.push(t.map(e => e / l)) } else N.push([0, 0, 0])
      }
      if (!nor) {
        for (let k = 0; k < ix.length; k += 3) { const [a, b, c] = [P[ix[k]], P[ix[k + 1]], P[ix[k + 2]]], u = b.map((e, j) => e - a[j]), v = c.map((e, j) => e - a[j]), f = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; for (const t of [ix[k], ix[k + 1], ix[k + 2]]) for (let j = 0; j < 3; j++) N[t][j] += f[j] }
        for (const e of N) { const l = Math.hypot(...e) || 1; e[0] /= l; e[1] /= l; e[2] /= l }
      }
      let image = null; const ti = pbr.baseColorTexture
      if (ti) { const im = g.images[g.textures[ti.index].source]; if (im.bufferView !== undefined) { const bv = g.bufferViews[im.bufferView]; image = await0(new Blob([new Uint8Array(buf, bin + (bv.byteOffset || 0), bv.byteLength)], { type: im.mimeType })) } }
      parts.push({ P, N, uv, ix, col, image })
    }
    for (const c of n.children || []) visit(c, w)
  }
  const await0 = blob => createImageBitmap(blob)
  const scene = g.scenes[g.scene || 0]
  for (const i of scene.nodes) visit(i, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])
  if (!parts.length) throw Error('no triangles found')
  // Centre the model and scale its longest side to 1, so `size` is that side's length.
  const mid = lo.map((e, i) => (e + hi[i]) / 2), long = Math.max(...hi.map((e, i) => e - lo[i])) || 1
  const out = []
  for (const p of parts) {
    const v = []
    p.P.forEach((q, k) => v.push(...q.map((e, i) => (e - mid[i]) / long), ...p.N[k], p.uv ? p.uv[k * 2] : 0, p.uv ? p.uv[k * 2 + 1] : 0, ...p.col, 0))
    out.push({ v, ix: p.ix, image: p.image ? await p.image : null })
  }
  return out
}

// ---- renderer ----------------------------------------------------------------------------------
class Renderer {
  constructor (canvas, keep) {
    const gl = this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, powerPreference: 'high-performance', preserveDrawingBuffer: !!keep })
    if (!gl) throw Error('This browser cannot use WebGL2, which the game needs.')
    this.canvas = canvas
    this.packed = !!gl.getExtension('EXT_color_buffer_float') // needed to draw into the small HDR format
    this.hdr = this.packed || !!gl.getExtension('EXT_color_buffer_half_float')
    gl.getExtension('OES_texture_float_linear')
    this.progs = { mesh: this.program(MESH_VS, MESH_FS), depth: this.program(MESH_VS, DEPTH_FS), sky: this.program(FULL_VS, SKY_FS), ao: this.program(FULL_VS, AO_FS), down: this.program(FULL_VS, DOWN_FS), up: this.program(FULL_VS, UP_FS), final: this.program(FULL_VS, FINAL_FS), copy: this.program(FULL_VS, COPY_FS) }
    this.inst = gl.createBuffer(); this.instSize = 0
    this.empty = gl.createVertexArray()
    this.meshes = [boxMesh(), roundMesh(false), tubeMesh(false), tubeMesh(true), roundMesh(true), quadMesh()].map(m => [this.upload(m)])
    this.images = []
    this.white = this.texture(1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]))
    this.shadow = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.shadow)
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW, SHADOW)
    this.params(gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL)
    this.shadowFb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFb)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadow, 0); gl.drawBuffers([gl.NONE])
    this.targets = null; this.stats = { draws: 0, instances: 0 }
  }

  program (vs, fs) {
    const gl = this.gl, p = gl.createProgram()
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h)
      if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost()) throw Error('shader: ' + gl.getShaderInfoLog(h))
      gl.attachShader(p, h)
    }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw Error('shader link: ' + gl.getProgramInfoLog(p))
    const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n.replace('[0]', '')] = gl.getUniformLocation(p, n) }
    return { p, u }
  }

  params (filter) { const gl = this.gl; for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v) }
  texture (w, h, internal, format, type, data, filter) { const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, data || null); this.params(filter || gl.LINEAR); return t }

  upload (m) {
    const gl = this.gl, vao = gl.createVertexArray(); gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(m.v), gl.STATIC_DRAW)
    let o = 0; [3, 3, 2, 4, 1].forEach((n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 52, o); o += n * 4 })
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(m.ix), gl.STATIC_DRAW)
    for (let i = 5; i <= 10; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribDivisor(i, 1) }
    gl.bindVertexArray(null)
    return { vao, count: m.ix.length, tex: m.image ? this.picture(m.image) : null }
  }

  picture (img, crisp) {
    const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, img); gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, crisp ? gl.NEAREST_MIPMAP_LINEAR : gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, crisp ? gl.NEAREST : gl.LINEAR)
    return t
  }
  // Small pictures are treated as pixel art and stay sharp.
  addImage (img) { this.images.push(this.picture(img, Math.max(img.width, img.height) <= 128)) }
  async addModel (buf) { this.meshes.push((await readGlb(buf)).map(p => this.upload(p))) }
  clearAssets () { const gl = this.gl; for (const t of this.images) gl.deleteTexture(t); this.images = []; this.meshes.length = 6 }

  resize (w, h, look) {
    const samples = look === 2 ? 0 : Math.min(4, this.gl.getParameter(this.gl.MAX_SAMPLES)), key = w + 'x' + h + '/' + look
    if (this.targets && this.targets.key === key) return this.targets
    const gl = this.gl, HF = this.packed ? [gl.R11F_G11F_B10F, gl.RGB, gl.HALF_FLOAT] : this.hdr ? [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT] : [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE]
    if (this.targets) for (const [f, x] of this.targets.free) gl[f](x)
    const free = []
    const fb = (color, depth) => { const f = gl.createFramebuffer(); free.push(['deleteFramebuffer', f]); gl.bindFramebuffer(gl.FRAMEBUFFER, f); if (color) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, color, 0); if (depth) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0); return f }
    const tex = (W, H, fmt, filter) => { const t = this.texture(W, H, ...fmt, null, filter); free.push(['deleteTexture', t]); return t }
    const T = { key, w, h, samples, free, color: tex(w, h, HF), depth: tex(w, h, [gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT], gl.NEAREST) }
    T.fb = fb(T.color, T.depth)
    T.msaa = null
    if (samples) {
      T.msaa = gl.createFramebuffer(); free.push(['deleteFramebuffer', T.msaa])
      for (const [att, fmt] of [[gl.COLOR_ATTACHMENT0, HF[0]], [gl.DEPTH_ATTACHMENT, gl.DEPTH_COMPONENT24]]) {
        const r = gl.createRenderbuffer(); free.push(['deleteRenderbuffer', r]); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, fmt, w, h)
        gl.bindFramebuffer(gl.FRAMEBUFFER, T.msaa); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, att, gl.RENDERBUFFER, r)
      }
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) T.msaa = null
    }
    const aw = Math.max(1, w >> 1), ah = Math.max(1, h >> 1)
    T.ao = tex(aw, ah, [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE]); T.aoFb = fb(T.ao); T.aw = aw; T.ah = ah
    T.bloom = []; let bw = aw, bh = ah
    for (let i = 0; i < 5 && bw > 3 && bh > 3; i++) { const t = tex(bw, bh, HF); T.bloom.push({ t, fb: fb(t), w: bw, h: bh }); bw >>= 1; bh >>= 1 }
    if (look === 2) { T.out = tex(w, h, [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE], gl.NEAREST); T.outFb = fb(T.out) }
    return (this.targets = T)
  }

  full (prog, fb, w, h, set) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, w, h); gl.useProgram(prog.p); set(prog.u); gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLES, 0, 3) }
  bind (unit, tex) { const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex) }

  drawBatches (f, want, prog, pass) {
    const gl = this.gl, n = f[86]
    for (let i = 0; i < n; i++) {
      const at = BATCHES + i * 4, mesh = f[at], first = f[at + 1], count = f[at + 2], flags = f[at + 3], group = Math.floor(flags / 256), image = flags % 256
      if (!want(group)) continue
      for (const part of this.meshes[mesh] || this.meshes[0]) {
        gl.bindVertexArray(part.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.inst)
        for (let k = 0; k < 6; k++) gl.vertexAttribPointer(5 + k, 4, gl.FLOAT, false, STRIDE * 4, first * STRIDE * 4 + k * 16)
        if (pass === 'mesh') { const t = image ? this.images[image - 1] : part.tex; this.bind(1, t || this.white); gl.uniform1f(prog.u.uHasImage, t ? 1 : 0); gl.uniform1i(prog.u.uRound, mesh === 1 ? 2 : mesh >= 2 && mesh <= 4 ? 1 : 0) }
        gl.drawElementsInstanced(gl.TRIANGLES, part.count, gl.UNSIGNED_INT, 0, count); this.stats.draws++
      }
    }
  }

  // `f` is the frame written by World.write_frame, viewed as a Float32Array.
  draw (f, pixelW, pixelH) {
    const gl = this.gl; if (gl.isContextLost()) return
    const look = f[67], flat = f[71] > 0.5, retro = look === 2
    // The retro look renders at 270 lines and is enlarged with hard pixels.
    const k = retro ? Math.max(1, Math.round(pixelH / 270)) : 1, w = Math.max(1, Math.ceil(pixelW / k)), h = Math.max(1, Math.ceil(pixelH / k))
    const T = this.resize(w, h, look)
    this.stats.draws = 0; this.stats.instances = f[85]
    gl.bindBuffer(gl.ARRAY_BUFFER, this.inst); gl.bufferData(gl.ARRAY_BUFFER, f.subarray(INST, INST + f[85] * STRIDE), gl.DYNAMIC_DRAW)
    const m = (loc, at) => loc && gl.uniformMatrix4fv(loc, false, f.subarray(at, at + 16)), v3 = (loc, at) => loc && gl.uniform3f(loc, f[at], f[at + 1], f[at + 2])
    const common = u => { v3(u.uTop, 60); v3(u.uHorizon, 64); v3(u.uGround, 68); v3(u.uSunDir, 52); v3(u.uSunColor, 56); v3(u.uCam, 48); gl.uniform1f(u.uTime, f[51]); gl.uniform1f(u.uSunPower, f[55]); gl.uniform1i(u.uLook, look); gl.uniform1f(u.uFlat, flat ? 1 : 0) }

    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK)
    if (f[59] > 0.5) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFb); gl.viewport(0, 0, SHADOW, SHADOW); gl.clear(gl.DEPTH_BUFFER_BIT)
      const p = this.progs.depth; gl.useProgram(p.p); m(p.u.uProj, 32); gl.uniformMatrix4fv(p.u.uView, false, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); gl.uniform2f(p.u.uSnap, 0, 0)
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2); this.drawBatches(f, g => g === 0, p, 'depth'); gl.disable(gl.POLYGON_OFFSET_FILL)
    }

    const main = T.msaa || T.fb
    gl.bindFramebuffer(gl.FRAMEBUFFER, main); gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    const P = this.progs.mesh; gl.useProgram(P.p); common(P.u); m(P.u.uView, 0); m(P.u.uProj, 16); m(P.u.uLight, 32)
    gl.uniform2f(P.u.uSnap, retro && !flat ? w / 2 : 0, retro && !flat ? h / 2 : 0); gl.uniform1f(P.u.uShadowOn, f[59]); gl.uniform1f(P.u.uFog, f[63]); gl.uniform1i(P.u.uLampCount, f[84])
    const lp = new Float32Array(32), lc = new Float32Array(32); for (let i = 0; i < f[84]; i++) { lp.set(f.subarray(LAMPS + i * 8, LAMPS + i * 8 + 4), i * 4); lc.set(f.subarray(LAMPS + i * 8 + 4, LAMPS + i * 8 + 7), i * 4) }
    gl.uniform4fv(P.u.uLampPos, lp); gl.uniform4fv(P.u.uLampCol, lc); gl.uniform1i(P.u.uShadow, 0); gl.uniform1i(P.u.uImage, 1); this.bind(0, this.shadow)
    gl.depthRange(0.051, 1); this.drawBatches(f, g => g === 0, P, 'mesh')

    const S = this.progs.sky; gl.useProgram(S.p); common(S.u); v3(S.u.uRight, 72); v3(S.u.uUp, 76); v3(S.u.uFwd, 80); gl.uniform2f(S.u.uTan, f[75], f[79])
    gl.depthMask(false); gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLES, 0, 3)

    gl.useProgram(P.p); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE)
    if (flat) gl.disable(gl.DEPTH_TEST)
    this.drawBatches(f, g => g === 1, P, 'mesh')
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthMask(true)
    gl.depthRange(0, 0.05); this.drawBatches(f, g => g === 2, P, 'mesh'); gl.depthRange(0, 1)
    gl.disable(gl.CULL_FACE); gl.disable(gl.DEPTH_TEST)

    if (T.msaa) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.msaa); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, T.fb)
      gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.DEPTH_BUFFER_BIT, gl.NEAREST)
    }
    const useAo = !flat && !retro
    if (useAo) this.full(this.progs.ao, T.aoFb, T.aw, T.ah, u => { this.bind(0, T.depth); gl.uniform1i(u.uDepth, 0); gl.uniform2f(u.uTan, f[75], f[79]); gl.uniform2f(u.uPix, 1 / w, 1 / h); m(u.uProj, 16) })
    T.bloom.forEach((b, i) => { const s = i ? T.bloom[i - 1] : { t: T.color, w, h }; this.full(this.progs.down, b.fb, b.w, b.h, u => { this.bind(0, s.t); gl.uniform1i(u.uTex, 0); gl.uniform2f(u.uPix, 1 / s.w, 1 / s.h); gl.uniform1f(u.uFirst, i ? 0 : flat ? 2 : 1) }) })
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE)
    for (let i = T.bloom.length - 1; i > 0; i--) { const s = T.bloom[i], d = T.bloom[i - 1]; this.full(this.progs.up, d.fb, d.w, d.h, u => { this.bind(0, s.t); gl.uniform1i(u.uTex, 0); gl.uniform2f(u.uPix, 1 / s.w, 1 / s.h) }) }
    gl.disable(gl.BLEND)
    // The retro look is drawn small first and enlarged with hard pixels; the others go straight to the screen.
    this.full(this.progs.final, k > 1 ? T.outFb : null, w, h, u => {
      this.bind(0, T.color); this.bind(1, T.bloom.length ? T.bloom[0].t : this.white); this.bind(2, T.ao); this.bind(3, T.depth)
      gl.uniform1i(u.uTex, 0); gl.uniform1i(u.uBloom, 1); gl.uniform1i(u.uAo, 2); gl.uniform1i(u.uDepth, 3)
      gl.uniform2f(u.uPix, 1 / w, 1 / h); m(u.uProj, 16); gl.uniform1f(u.uExposure, f[83]); gl.uniform1f(u.uFlat, flat ? 1 : 0); gl.uniform1f(u.uTime, f[51]); gl.uniform1f(u.uUseAo, useAo ? 1 : 0); gl.uniform1i(u.uLook, look)
    })
    if (k > 1) this.full(this.progs.copy, null, w * k, h * k, u => { this.bind(0, T.out); gl.uniform1i(u.uTex, 0) })
    gl.bindVertexArray(null)
  }
}

window.BloodRenderer = Renderer
})()
